import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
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
import { seedAdmin } from '../src/seeds/admin.seed.js';
import {
  ADMIN_INACTIVITY_TIMEOUT_MS,
  ADMIN_SESSION_TTL_MS,
  STUDENT_SESSION_TTL_MS,
  hashSessionToken,
} from '../src/utils/sessionToken.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27019;

async function waitForPort(port, host = '127.0.0.1', retries = 40) {
  for (let i = 0; i < retries; i++) {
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

function extractCookieToken(setCookieHeaders, cookieName) {
  const entry = (setCookieHeaders || []).find((c) => c.startsWith(`${cookieName}=`));
  if (!entry) return null;
  const rawPair = entry.split(';')[0];
  return decodeURIComponent(rawPair.slice(cookieName.length + 1));
}

describe('Live MongoDB auth, sessions, concurrency, and admin seed', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let userRepo;
  let dbDir;

  const baseConfig = Object.freeze({
    nodeEnv: 'development',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_auth_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-04b-mongod-'));
    mongodProc = spawn(
      MONGOD_BIN,
      ['--dbpath', dbDir, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    await waitForPort(TEST_PORT);
    client = new MongoClient(baseConfig.mongodbUri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db();
    await ensureUsersCollection(db);
    userRepo = createUserRepository(db);
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('creates strict $jsonSchema, unique normalizedEmail index, and no TTL index on sessions', async () => {
    const indexes = await db.collection(USERS_COLLECTION).indexes();
    const emailIndex = indexes.find((idx) => idx.name === 'uniq_users_normalized_email');
    assert.ok(emailIndex);
    assert.equal(emailIndex.unique, true);

    const ttlIndexes = indexes.filter((idx) => idx.expireAfterSeconds !== undefined);
    assert.equal(ttlIndexes.length, 0);

    // Direct invalid write violates $jsonSchema
    await assert.rejects(() =>
      db.collection(USERS_COLLECTION).insertOne({
        name: 'Bad',
        normalizedEmail: 'bad@example.com',
        passwordHash: 'short',
        role: 'superadmin',
        sessions: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );
  });

  it('signs up student, sets secure cookie attributes, hides sensitive fields, and enforces unique email concurrently', async () => {
    const app = createApp({
      config: baseConfig,
      checkDbHealth: async () => ({ ok: true }),
      userRepo,
      rateLimitOptions: { maxPerAccountAndIp: 50, maxPerIp: 100 },
    });

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/auth/signup')
        .set('Origin', baseConfig.clientOrigin)
        .send({
          name: 'Priya Verma',
          email: 'Priya@Example.com',
          password: 'correct-horse-battery-staple-15',
        }),
      request(app)
        .post('/api/v1/auth/signup')
        .set('Origin', baseConfig.clientOrigin)
        .send({
          name: 'Priya Duplicate',
          email: 'priya@example.com',
          password: 'another-valid-long-passphrase-15',
        }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const createdRes = resA.status === 201 ? resA : resB;
    assert.equal(createdRes.body.data.user.role, 'student');
    assert.equal(createdRes.body.data.user.email, 'priya@example.com');
    assert.equal(createdRes.body.data.user.passwordHash, undefined);
    assert.equal(createdRes.body.data.user.sessions, undefined);

    const setCookie = createdRes.headers['set-cookie'][0];
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.equal(/Domain=/i.test(setCookie), false);

    // Raw token is NOT stored in MongoDB; only 64-hex digest is stored
    const rawToken = extractCookieToken(createdRes.headers['set-cookie'], 'skillsync_session');
    const storedUser = await db.collection(USERS_COLLECTION).findOne({ normalizedEmail: 'priya@example.com' });
    assert.equal(storedUser.sessions.length, 1);
    assert.equal(storedUser.sessions[0].tokenDigest, hashSessionToken(rawToken));
    assert.notEqual(storedUser.sessions[0].tokenDigest, rawToken);
  });

  it('handles concurrent logins, max 5 session eviction, expiration cleanup without deleting user, and repeatable logout', async () => {
    let currentTime = new Date('2026-12-05T12:00:00.000Z');
    const app = createApp({
      config: baseConfig,
      checkDbHealth: async () => ({ ok: true }),
      userRepo,
      rateLimitOptions: { maxPerAccountAndIp: 100, maxPerIp: 200 },
      getNow: () => currentTime,
    });

    await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', baseConfig.clientOrigin)
      .send({
        name: 'Rohan Mehta',
        email: 'rohan@example.com',
        password: 'rohan-passphrase-with-enough-length',
      });

    // Sequential logins to test FIFO eviction of session #1 on login #6
    const tokens = [];
    for (let i = 0; i < 6; i++) {
      currentTime = new Date(currentTime.getTime() + 1000);
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', baseConfig.clientOrigin)
        .send({
          email: 'rohan@example.com',
          password: 'rohan-passphrase-with-enough-length',
        });
      assert.equal(loginRes.status, 200);
      tokens.push(extractCookieToken(loginRes.headers['set-cookie'], 'skillsync_session'));
    }

    // Oldest session (#0) was evicted; newest 5 (#1..#5) remain active
    const evictedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `skillsync_session=${tokens[0]}`);
    assert.equal(evictedMe.status, 401);

    const activeMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `skillsync_session=${tokens[5]}`);
    assert.equal(activeMe.status, 200);
    assert.equal(activeMe.body.data.user.email, 'rohan@example.com');

    // 8 concurrent parallel logins stay capped at 5 without $jsonSchema errors
    currentTime = new Date(currentTime.getTime() + 1000);
    const parallelLogins = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app)
          .post('/api/v1/auth/login')
          .set('Origin', baseConfig.clientOrigin)
          .send({
            email: 'rohan@example.com',
            password: 'rohan-passphrase-with-enough-length',
          }),
      ),
    );
    for (const res of parallelLogins) {
      assert.equal(res.status, 200);
    }

    const userAfterConcurrent = await db
      .collection(USERS_COLLECTION)
      .findOne({ normalizedEmail: 'rohan@example.com' });
    assert.equal(userAfterConcurrent.sessions.length, 5);

    const parallelTokens = parallelLogins.map((res) =>
      extractCookieToken(res.headers['set-cookie'], 'skillsync_session'),
    );
    const storedDigests = new Set(userAfterConcurrent.sessions.map((s) => s.tokenDigest));
    const survivingTokens = parallelTokens.filter((t) => storedDigests.has(hashSessionToken(t)));
    assert.equal(survivingTokens.length, 5);

    const latestToken = survivingTokens[0];

    // Logout revokes token with 204 No Content and is safe to repeat
    const logout1 = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', baseConfig.clientOrigin)
      .set('Cookie', `skillsync_session=${latestToken}`);
    assert.equal(logout1.status, 204);
    assert.equal(logout1.text, '');
    assert.match(logout1.headers['cache-control'], /no-store/);
    assert.match(logout1.headers['set-cookie'][0], /Expires=Thu, 01 Jan 1970/);

    const meAfterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `skillsync_session=${latestToken}`);
    assert.equal(meAfterLogout.status, 401);
    assert.match(meAfterLogout.headers['cache-control'], /no-store/);

    const logoutRepeat = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', baseConfig.clientOrigin)
      .set('Cookie', `skillsync_session=${latestToken}`);
    assert.equal(logoutRepeat.status, 204);
    assert.equal(logoutRepeat.text, '');

    // Advance clock past 7 days: expired session cleanup removes sessions WITHOUT deleting user doc
    const survivingToken = survivingTokens[1];
    currentTime = new Date(currentTime.getTime() + STUDENT_SESSION_TTL_MS + 60_000);

    const expiredMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `skillsync_session=${survivingToken}`);
    assert.equal(expiredMe.status, 401);

    const userAfterExpiry = await db
      .collection(USERS_COLLECTION)
      .findOne({ normalizedEmail: 'rohan@example.com' });
    assert.ok(userAfterExpiry);
    assert.equal(userAfterExpiry.sessions.length, 0);
  });

  it('enforces admin 8-hour lifetime, 30-minute inactivity timeout, and safe admin.seed.js behavior', async () => {
    // Seed admin and verify student-promotion & password-reset protections
    const seeded = await seedAdmin({
      db,
      name: 'Platform Admin',
      email: 'admin@skillsync.local',
      password: 'admin-very-secure-passphrase-2026',
    });
    assert.equal(seeded.created, true);

    const beforeHash = (
      await db.collection(USERS_COLLECTION).findOne({ normalizedEmail: 'admin@skillsync.local' })
    ).passwordHash;

    const repeatSeed = await seedAdmin({
      db,
      name: 'Platform Admin',
      email: 'admin@skillsync.local',
      password: 'different-password-attempt-123456',
    });
    assert.equal(repeatSeed.created, false);
    const afterHash = (
      await db.collection(USERS_COLLECTION).findOne({ normalizedEmail: 'admin@skillsync.local' })
    ).passwordHash;
    assert.equal(afterHash, beforeHash);

    await assert.rejects(
      () =>
        seedAdmin({
          db,
          name: 'Priya',
          email: 'priya@example.com',
          password: 'promote-attempt-passphrase-123',
        }),
      /Refusing to promote/,
    );

    let currentTime = new Date('2026-12-05T12:00:00.000Z');
    const app = createApp({
      config: baseConfig,
      checkDbHealth: async () => ({ ok: true }),
      userRepo,
      rateLimitOptions: { maxPerAccountAndIp: 50, maxPerIp: 100 },
      getNow: () => currentTime,
    });

    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', baseConfig.clientOrigin)
      .send({
        email: 'admin@skillsync.local',
        password: 'admin-very-secure-passphrase-2026',
      });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.data.user.role, 'admin');
    const adminToken = extractCookieToken(adminLogin.headers['set-cookie'], 'skillsync_session');

    // 20 minutes later: active admin request refreshes lastActiveAt
    currentTime = new Date(currentTime.getTime() + 20 * 60 * 1000);
    const activeAdminMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `skillsync_session=${adminToken}`);
    assert.equal(activeAdminMe.status, 200);

    // 31 minutes of inactivity -> rejected with 401 and cleaned up without deleting admin
    currentTime = new Date(currentTime.getTime() + ADMIN_INACTIVITY_TIMEOUT_MS + 60_000);
    const inactiveAdminMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `skillsync_session=${adminToken}`);
    assert.equal(inactiveAdminMe.status, 401);

    const adminAfterInactivity = await db
      .collection(USERS_COLLECTION)
      .findOne({ normalizedEmail: 'admin@skillsync.local' });
    assert.ok(adminAfterInactivity);
    assert.equal(adminAfterInactivity.sessions.length, 0);

    // Login again and verify 8-hour hard lifetime even if active
    const adminLogin2 = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', baseConfig.clientOrigin)
      .send({
        email: 'admin@skillsync.local',
        password: 'admin-very-secure-passphrase-2026',
      });
    const adminToken2 = extractCookieToken(adminLogin2.headers['set-cookie'], 'skillsync_session');
    const storedAdmin2 = await db
      .collection(USERS_COLLECTION)
      .findOne({ normalizedEmail: 'admin@skillsync.local' });
    const ttlActual = storedAdmin2.sessions[0].expiresAt.getTime() - storedAdmin2.sessions[0].createdAt.getTime();
    assert.equal(ttlActual, ADMIN_SESSION_TTL_MS);

    currentTime = new Date(currentTime.getTime() + ADMIN_SESSION_TTL_MS + 1000);
    const hardExpired = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `skillsync_session=${adminToken2}`);
    assert.equal(hardExpired.status, 401);
  });
});
