import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const testConfig = Object.freeze({
  nodeEnv: 'test',
  port: 5001,
  mongodbUri: 'mongodb://127.0.0.1:27017/skillsync_test',
  clientOrigin: 'http://localhost:5173',
  dbConnectTimeoutMs: 5000,
});

describe('API foundation and /api/v1/health', () => {
  it('returns 200 with standardized envelope and no sensitive details when DB is healthy', async () => {
    const app = createApp({
      config: testConfig,
      checkDbHealth: async () => ({ ok: true }),
    });

    const res = await request(app).get('/api/v1/health');

    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'ok');
    assert.equal(res.body.data.database, 'connected');
    assert.ok(res.body.data.requestId);
    assert.equal(res.headers['x-request-id'], res.body.data.requestId);
    assert.equal(res.headers['x-powered-by'], undefined);

    const serialized = JSON.stringify(res.body);
    assert.equal(serialized.includes('27017'), false);
    assert.equal(serialized.includes('mongodb'), false);
  });

  it('preserves safe incoming X-Request-Id and replaces unsafe values', async () => {
    const app = createApp({
      config: testConfig,
      checkDbHealth: async () => ({ ok: true }),
    });

    const validRes = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'req_check-123');
    assert.equal(validRes.body.data.requestId, 'req_check-123');

    const unsafeRes = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'bad<script>id');
    assert.notEqual(unsafeRes.body.data.requestId, 'bad<script>id');
  });

  it('returns 503 with standardized error envelope when DB is unavailable', async () => {
    const app = createApp({
      config: testConfig,
      checkDbHealth: async () => ({ ok: false }),
    });

    const res = await request(app).get('/api/v1/health');

    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'SERVICE_UNAVAILABLE');
    assert.equal(res.body.error.message, 'Service temporarily unavailable');
    assert.ok(res.body.error.requestId);
  });

  it('returns standardized 404 for unknown API routes', async () => {
    const app = createApp({
      config: testConfig,
      checkDbHealth: async () => ({ ok: true }),
    });

    const res = await request(app).get('/api/v1/non-existent');

    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
    assert.ok(res.body.error.requestId);
  });

  it('returns standardized 400 for malformed JSON bodies', async () => {
    const app = createApp({
      config: testConfig,
      checkDbHealth: async () => ({ ok: true }),
    });

    const res = await request(app)
      .post('/api/v1/non-existent')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_JSON');
  });
});
