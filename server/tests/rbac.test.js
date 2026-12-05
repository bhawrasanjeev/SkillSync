import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { MongoClient } from 'mongodb';
import request from 'supertest';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import { requireRole } from '../src/middleware/authorize.js';
import { createCsrfOriginMiddleware } from '../src/middleware/csrfOrigin.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';
import { requestIdMiddleware } from '../src/middleware/requestId.js';
import { createAuthRouter } from '../src/routes/authRoutes.js';
import { createAuthService } from '../src/services/authService.js';
import { createUserRepository, ensureUsersCollection } from '../src/models/userModel.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27020;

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

describe('RBAC requireRole middleware and isolated test routes', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let userRepo;
  let dbDir;
  let testApp;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_rbac_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-04c-rbac-'));
    mongodProc = spawn(
      MONGOD_BIN,
      ['--dbpath', dbDir, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    await waitForPort(TEST_PORT);
    client = new MongoClient(config.mongodbUri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db();
    await ensureUsersCollection(db);
    userRepo = createUserRepository(db);

    await seedAdmin({
      db,
      name: 'RBAC Admin',
      email: 'rbac-admin@skillsync.local',
      password: 'admin-rbac-test-passphrase-2026',
    });

    // Isolated Express harness (never exposed on production app.js)
    const app = express();
    app.use(requestIdMiddleware);
    app.use(cookieParser());
    app.use(express.json());
    app.use('/api/v1', createCsrfOriginMiddleware(config));

    const authenticateSession = createAuthenticateMiddleware({ userRepo, config });
    const authService = createAuthService({ userRepo });

    app.use(
      '/api/v1/auth',
      createAuthRouter({ authService, config, authenticateSession }),
    );

    app.get(
      '/api/v1/_test/student-only',
      authenticateSession,
      requireRole('student'),
      (req, res) => res.status(200).json({ data: { scope: 'student', role: req.user.role } }),
    );
    app.get(
      '/api/v1/_test/admin-only',
      authenticateSession,
      requireRole('admin'),
      (req, res) => res.status(200).json({ data: { scope: 'admin', role: req.user.role } }),
    );
    app.post(
      '/api/v1/_test/admin-action',
      authenticateSession,
      requireRole('admin'),
      (req, res) => res.status(200).json({ data: { ok: true, actorId: req.user.id } }),
    );

    // Direct requireRole invocation check when req.user is missing
    app.get(
      '/api/v1/_test/unauth-role-guard',
      requireRole('student'),
      (_req, res) => res.status(200).json({ data: { ok: true } }),
    );

    app.use(notFoundHandler);
    app.use(errorHandler);
    testApp = app;
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('returns 401 when unauthenticated and Cache-Control: no-store on auth responses', async () => {
    const unauthStudent = await request(testApp).get('/api/v1/_test/student-only');
    assert.equal(unauthStudent.status, 401);
    assert.equal(unauthStudent.body.error.code, 'UNAUTHENTICATED');

    const unauthAdmin = await request(testApp).get('/api/v1/_test/admin-only');
    assert.equal(unauthAdmin.status, 401);

    const directGuard = await request(testApp).get('/api/v1/_test/unauth-role-guard');
    assert.equal(directGuard.status, 401);

    const signupRes = await request(testApp)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: 'Student One',
        email: 'student1@example.com',
        password: 'student-one-passphrase-15',
      });
    assert.equal(signupRes.status, 201);
    assert.match(signupRes.headers['cache-control'], /no-store/);
  });

  it('blocks student from admin routes with 403 and enforces admin role server-side', async () => {
    const loginRes = await request(testApp)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: 'student1@example.com',
        password: 'student-one-passphrase-15',
      });
    assert.equal(loginRes.status, 200);
    assert.match(loginRes.headers['cache-control'], /no-store/);
    const studentCookie = loginRes.headers['set-cookie'][0].split(';')[0];

    const studentAllowed = await request(testApp)
      .get('/api/v1/_test/student-only')
      .set('Cookie', studentCookie);
    assert.equal(studentAllowed.status, 200);
    assert.equal(studentAllowed.body.data.role, 'student');

    // Student blocked from admin GET and POST even if spoofing headers/body
    const studentForbiddenGet = await request(testApp)
      .get('/api/v1/_test/admin-only')
      .set('Cookie', studentCookie);
    assert.equal(studentForbiddenGet.status, 403);
    assert.equal(studentForbiddenGet.body.error.code, 'FORBIDDEN');

    const studentForbiddenPost = await request(testApp)
      .post('/api/v1/_test/admin-action')
      .set('Origin', config.clientOrigin)
      .set('Cookie', studentCookie)
      .send({ role: 'admin' });
    assert.equal(studentForbiddenPost.status, 403);
  });

  it('allows authenticated admin on admin routes and blocks admin from student-only routes with 403', async () => {
    const adminLogin = await request(testApp)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: 'rbac-admin@skillsync.local',
        password: 'admin-rbac-test-passphrase-2026',
      });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.data.user.role, 'admin');
    const adminCookie = adminLogin.headers['set-cookie'][0].split(';')[0];

    const adminAllowed = await request(testApp)
      .get('/api/v1/_test/admin-only')
      .set('Cookie', adminCookie);
    assert.equal(adminAllowed.status, 200);
    assert.equal(adminAllowed.body.data.role, 'admin');

    const adminPostAllowed = await request(testApp)
      .post('/api/v1/_test/admin-action')
      .set('Origin', config.clientOrigin)
      .set('Cookie', adminCookie)
      .send({});
    assert.equal(adminPostAllowed.status, 200);

    const adminOnStudentOnly = await request(testApp)
      .get('/api/v1/_test/student-only')
      .set('Cookie', adminCookie);
    assert.equal(adminOnStudentOnly.status, 403);
  });
});
