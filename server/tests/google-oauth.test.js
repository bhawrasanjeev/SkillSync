import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  USERS_COLLECTION,
  createUserRepository,
  ensureUsersCollection,
} from '../src/models/userModel.js';
import { createFirebaseAuthService } from '../src/services/firebaseAuthService.js';
import { hashPassword } from '../src/utils/password.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27039;
const TEST_PROJECT_ID = 'skillsync-test-project';

function createSignedJwt({ privateKey, kid = 'key-1', alg = 'RS256', payload }) {
  const headerB64 = Buffer.from(JSON.stringify({ alg, typ: 'JWT', kid })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), privateKey);
  return `${signingInput}.${signature.toString('base64url')}`;
}

async function waitForPort(port, host = '127.0.0.1', retries = 40) {
  for (let i = 0; i < retries; i += 1) {
    const ready = await new Promise((resolve) => {
      const socket = net.createConnection({ port, host });
      socket.once('connect', () => {
        socket.end();
        resolve(true);
      });
      socket.once('error', () => resolve(false));
    });
    if (ready) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Temporary test mongod did not listen on port ${port}`);
}

describe('Firebase ID Token cryptographic verification unit checks', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'key-1', use: 'sig', alg: 'RS256' };

  it('verifies RS256 signatures, caches JWKs, and rejects invalid/expired/unverified claims', async () => {
    let fetchCount = 0;
    const now = new Date('2026-12-11T12:00:00.000Z');
    const nowSec = Math.floor(now.getTime() / 1000);

    const verifier = createFirebaseAuthService({
      projectId: TEST_PROJECT_ID,
      getNow: () => now,
      fetchImpl: async () => {
        fetchCount += 1;
        return new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'cache-control': 'public, max-age=3600',
          },
        });
      },
    });

    const validToken = createSignedJwt({
      privateKey,
      payload: {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: 'google-uid-123',
        email: '  Priya.Learner@Example.COM ',
        email_verified: true,
        name: 'Priya Learner',
        iat: nowSec - 30,
        auth_time: nowSec - 30,
        exp: nowSec + 3600,
      },
    });

    const verified = await verifier.verifyIdToken(validToken);
    assert.deepEqual(verified, {
      uid: 'google-uid-123',
      normalizedEmail: 'priya.learner@example.com',
      name: 'Priya Learner',
    });

    // Cached JWKs mean a second verification avoids extra network fetches
    await verifier.verifyIdToken(validToken);
    assert.equal(fetchCount, 1);

    // Reject expired tokens
    const expiredToken = createSignedJwt({
      privateKey,
      payload: {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: 'google-uid-123',
        email: 'priya@example.com',
        email_verified: true,
        iat: nowSec - 4000,
        auth_time: nowSec - 4000,
        exp: nowSec - 10,
      },
    });
    await assert.rejects(verifier.verifyIdToken(expiredToken), { statusCode: 401 });

    // Reject unverified Google emails
    const unverifiedEmailToken = createSignedJwt({
      privateKey,
      payload: {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: 'google-uid-123',
        email: 'priya@example.com',
        email_verified: false,
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        exp: nowSec + 3600,
      },
    });
    await assert.rejects(verifier.verifyIdToken(unverifiedEmailToken), {
      code: 'GOOGLE_EMAIL_UNVERIFIED',
    });

    // Reject wrong audience
    const wrongAudToken = createSignedJwt({
      privateKey,
      payload: {
        aud: 'another-project',
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: 'google-uid-123',
        email: 'priya@example.com',
        email_verified: true,
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        exp: nowSec + 3600,
      },
    });
    await assert.rejects(verifier.verifyIdToken(wrongAudToken), { statusCode: 401 });

    // Reject tampered signature
    const parts = validToken.split('.');
    const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}AA`;
    await assert.rejects(verifier.verifyIdToken(tampered), { statusCode: 401 });
  });

  it('fails closed with 503 when FIREBASE_PROJECT_ID is not configured', async () => {
    const unconfigured = createFirebaseAuthService({ projectId: '' });
    await assert.rejects(unconfigured.verifyIdToken('a.b.c'), {
      statusCode: 503,
      code: 'GOOGLE_AUTH_NOT_CONFIGURED',
    });
  });
});

describe('POST /api/v1/auth/google integration on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'key-1', use: 'sig', alg: 'RS256' };

  let mongod;
  let dbDir;
  let client;
  let db;
  let app;

  const config = {
    nodeEnv: 'test',
    clientOrigin: 'http://localhost:5173',
    sessionSecret: 'test-session-secret',
    sessionCookieName: 'skillsync_test_sid',
    firebaseProjectId: TEST_PROJECT_ID,
  };

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-google-auth-'));
    mongod = spawn(MONGOD_BIN, ['--dbpath', dbDir, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'], {
      stdio: 'ignore',
    });
    await waitForPort(TEST_PORT);
    client = new MongoClient(`mongodb://127.0.0.1:${TEST_PORT}/skillsync_google_auth_test`);
    await client.connect();
    db = client.db();
    await ensureUsersCollection(db);

    const userRepo = createUserRepository(db);
    const firebaseAuthService = createFirebaseAuthService({
      projectId: TEST_PROJECT_ID,
      fetchImpl: async () =>
        new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    });

    app = createApp({
      config,
      checkDbHealth: async () => true,
      userRepo,
      firebaseAuthService,
      rateLimitOptions: { maxPerIp: 100, maxPerAccountAndIp: 100 },
    });
  });

  after(async () => {
    await client?.close().catch(() => {});
    if (mongod) {
      mongod.kill('SIGTERM');
      await new Promise((r) => mongod.once('exit', r));
    }
    fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('creates Google student, enforces CSRF/allowlist, rejects password login on passwordless user, and blocks admins', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const studentToken = createSignedJwt({
      privateKey,
      payload: {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: 'google-student-001',
        email: 'ananya.google@example.com',
        email_verified: true,
        name: 'Ananya Verma',
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        exp: nowSec + 3600,
      },
    });

    // Reject missing CSRF Origin
    const noOriginRes = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: studentToken });
    assert.equal(noOriginRes.status, 403);

    // Reject unexpected body fields
    const badBodyRes = await request(app)
      .post('/api/v1/auth/google')
      .set('Origin', config.clientOrigin)
      .send({ idToken: studentToken, role: 'admin' });
    assert.equal(badBodyRes.status, 400);

    // First Google sign-in creates a student account and sets HttpOnly session cookie
    const agent = request.agent(app);
    const firstRes = await agent
      .post('/api/v1/auth/google')
      .set('Origin', config.clientOrigin)
      .send({ idToken: studentToken });
    assert.equal(firstRes.status, 200);
    assert.equal(firstRes.body.data.user.email, 'ananya.google@example.com');
    assert.equal(firstRes.body.data.user.role, 'student');
    assert.equal(firstRes.body.data.user.passwordHash, undefined);
    assert.equal(firstRes.body.data.user.googleSub, undefined);

    const meRes = await agent.get('/api/v1/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.user.name, 'Ananya Verma');

    // Password login on Google-only account returns clean 401
    const pwdLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({ email: 'ananya.google@example.com', password: 'SomePassword123456!' });
    assert.equal(pwdLoginRes.status, 401);

    // Second Google sign-in reuses existing student without duplicating accounts
    const secondRes = await request(app)
      .post('/api/v1/auth/google')
      .set('Origin', config.clientOrigin)
      .send({ idToken: studentToken });
    assert.equal(secondRes.status, 200);
    assert.equal(secondRes.body.data.user.id, firstRes.body.data.user.id);

    // Different Google sub for same email fails closed with 409
    const hijackedSubToken = createSignedJwt({
      privateKey,
      payload: {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: 'google-student-999-different',
        email: 'ananya.google@example.com',
        email_verified: true,
        name: 'Another Name',
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        exp: nowSec + 3600,
      },
    });
    const conflictRes = await request(app)
      .post('/api/v1/auth/google')
      .set('Origin', config.clientOrigin)
      .send({ idToken: hijackedSubToken });
    assert.equal(conflictRes.status, 409);

    // Seed an admin user and verify Google OAuth fails closed with 403
    const adminHash = await hashPassword('AdminPasswordSecure12345!');
    const now = new Date();
    await db.collection(USERS_COLLECTION).insertOne({
      name: 'Admin User',
      normalizedEmail: 'admin.oauth@example.com',
      passwordHash: adminHash,
      role: 'admin',
      sessions: [],
      createdAt: now,
      updatedAt: now,
    });

    const adminToken = createSignedJwt({
      privateKey,
      payload: {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: 'google-admin-attempt',
        email: 'admin.oauth@example.com',
        email_verified: true,
        name: 'Admin User',
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        exp: nowSec + 3600,
      },
    });
    const adminGoogleRes = await request(app)
      .post('/api/v1/auth/google')
      .set('Origin', config.clientOrigin)
      .send({ idToken: adminToken });
    assert.equal(adminGoogleRes.status, 403);
    assert.equal(adminGoogleRes.body.error.code, 'ADMIN_GOOGLE_AUTH_FORBIDDEN');
  });
});
