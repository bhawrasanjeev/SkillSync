import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import argon2 from 'argon2';
import { createApp } from '../src/app.js';
import {
  ARGON2ID_OPTIONS,
  hashPassword,
  verifyDummyPassword,
  verifyPassword,
} from '../src/utils/password.js';
import { validateLoginBody, validateSignupBody } from '../src/validators/authValidator.js';
import { buildSessionCookieOptions, generateSessionToken, hashSessionToken } from '../src/utils/sessionToken.js';

const testConfig = Object.freeze({
  nodeEnv: 'test',
  port: 5001,
  mongodbUri: 'mongodb://127.0.0.1:27017/skillsync_test',
  clientOrigin: 'http://localhost:5173',
  dbConnectTimeoutMs: 5000,
  sessionCookieName: 'skillsync_session',
});

describe('Password policy, Argon2id configuration, and validators', () => {
  it('uses OWASP minimum Argon2id settings (19 MiB, 2 iterations, 1 parallelism)', () => {
    assert.equal(ARGON2ID_OPTIONS.type, argon2.argon2id);
    assert.equal(ARGON2ID_OPTIONS.memoryCost, 19456);
    assert.equal(ARGON2ID_OPTIONS.timeCost, 2);
    assert.equal(ARGON2ID_OPTIONS.parallelism, 1);
  });

  it('supports 64+ character passwords without silent truncation', async () => {
    const base72 = 'a'.repeat(72) + 'suffix-first';
    const differentTail = 'a'.repeat(72) + 'suffix-second';

    const hash = await hashPassword(base72);
    assert.equal(await verifyPassword(hash, base72), true);
    assert.equal(await verifyPassword(hash, differentTail), false);
    assert.equal(await verifyDummyPassword('wrong-password-check'), false);
  });

  it('enforces minimum 6-char passwords and rejects unexpected fields / role injection', () => {
    assert.throws(
      () =>
        validateSignupBody({
          name: 'Student Name',
          email: 'student@example.com',
          password: '12345',
        }),
      /Validation failed/,
    );

    const exactMin = validateSignupBody({
      name: 'Student Name',
      email: 'student@example.com',
      password: '123456',
    });
    assert.equal(exactMin.password, '123456');

    assert.throws(
      () =>
        validateSignupBody({
          name: 'Student Name',
          email: 'student@example.com',
          password: 'valid-long-passphrase-123',
          role: 'admin',
        }),
      /Unexpected fields/,
    );

    const parsed = validateSignupBody({
      name: '  Aarav Sharma  ',
      email: '  AARAV@Example.COM ',
      password: '  passphrase with spaces and 64+ chars total 0123456789abcdef0123456789  ',
    });
    assert.equal(parsed.name, 'Aarav Sharma');
    assert.equal(parsed.normalizedEmail, 'aarav@example.com');
    assert.ok(parsed.password.startsWith('  passphrase'));

    assert.throws(
      () =>
        validateLoginBody({
          email: 'student@example.com',
          password: 'valid-long-passphrase-123',
          extra: true,
        }),
      /Unexpected fields/,
    );
  });

  it('builds host-only HttpOnly SameSite=Lax cookies with Secure in production', () => {
    const devOpts = buildSessionCookieOptions({ nodeEnv: 'development' }, 1000);
    assert.equal(devOpts.httpOnly, true);
    assert.equal(devOpts.sameSite, 'lax');
    assert.equal(devOpts.secure, false);
    assert.equal('domain' in devOpts, false);

    const prodOpts = buildSessionCookieOptions({ nodeEnv: 'production' }, 1000);
    assert.equal(prodOpts.secure, true);
    assert.equal('domain' in prodOpts, false);

    const raw = generateSessionToken();
    const digest = hashSessionToken(raw);
    assert.equal(digest.length, 64);
    assert.notEqual(digest, raw);
  });
});

describe('CSRF Origin/Referer protection and dual rate limiting', () => {
  const noopRepo = {
    async createStudent() {
      throw new Error('Not used');
    },
    async findByEmail() {
      return null;
    },
    async findAndRefreshSession() {
      return null;
    },
    async revokeSessionByDigest() {},
  };

  it('rejects missing, mismatched Origin, or mismatched Referer with 403', async () => {
    const app = createApp({
      config: testConfig,
      checkDbHealth: async () => ({ ok: true }),
      userRepo: noopRepo,
    });

    const missingHeaders = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: 'password12345678' });
    assert.equal(missingHeaders.status, 403);
    assert.equal(missingHeaders.body.error.code, 'CSRF_FORBIDDEN');

    const badOrigin = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'a@example.com', password: 'password12345678' });
    assert.equal(badOrigin.status, 403);

    const badReferer = await request(app)
      .post('/api/v1/auth/login')
      .set('Referer', 'https://evil.example/attack')
      .send({ email: 'a@example.com', password: 'password12345678' });
    assert.equal(badReferer.status, 403);

    const validReferer = await request(app)
      .post('/api/v1/auth/login')
      .set('Referer', 'http://localhost:5173/login')
      .send({ email: 'a@example.com', password: 'password12345678' });
    assert.equal(validReferer.status, 401);
  });

  it('rate-limits repeated auth attempts per account+IP and per IP with 429', async () => {
    const app = createApp({
      config: testConfig,
      checkDbHealth: async () => ({ ok: true }),
      userRepo: noopRepo,
      rateLimitOptions: { windowMs: 60_000, maxPerAccountAndIp: 2, maxPerIp: 4 },
    });

    for (let i = 0; i < 2; i++) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', testConfig.clientOrigin)
        .send({ email: 'user1@example.com', password: 'wrong-password-1234' });
      assert.equal(res.status, 401);
    }

    const blockedAccount = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', testConfig.clientOrigin)
      .send({ email: 'user1@example.com', password: 'wrong-password-1234' });
    assert.equal(blockedAccount.status, 429);
    assert.equal(blockedAccount.body.error.code, 'RATE_LIMITED');

    // Different email from same IP still passes until per-IP threshold (4) hits
    const otherAccount = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', testConfig.clientOrigin)
      .send({ email: 'user2@example.com', password: 'wrong-password-1234' });
    assert.equal(otherAccount.status, 401);

    const ipLimited = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', testConfig.clientOrigin)
      .send({ email: 'user3@example.com', password: 'wrong-password-1234' });
    assert.equal(ipLimited.status, 429);
  });
});
