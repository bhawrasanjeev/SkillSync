import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config/env.js';

describe('loadConfig', () => {
  it('loads valid defaults when MONGODB_URI is provided', () => {
    const config = loadConfig({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
    });

    assert.equal(config.nodeEnv, 'development');
    assert.equal(config.port, 5001);
    assert.equal(config.clientOrigin, 'http://localhost:5173');
    assert.equal(config.dbConnectTimeoutMs, 5000);
    assert.equal(config.sessionCookieName, 'skillsync_session');
    assert.equal(config.cloudinaryEnv, 'development');
    assert.equal(Object.isFrozen(config), true);
  });

  it('normalizes valid CLOUDINARY_ENV and rejects malformed deployment namespace values', () => {
    const custom = loadConfig({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
      NODE_ENV: 'production',
      CLOUDINARY_ENV: 'Prod-Main_01',
    });
    assert.equal(custom.cloudinaryEnv, 'prod-main_01');

    assert.throws(
      () =>
        loadConfig({
          MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
          CLOUDINARY_ENV: 'bad/slash/env',
        }),
      /CLOUDINARY_ENV must be 2-32 lowercase/,
    );
  });

  it('throws when MONGODB_URI is missing', () => {
    assert.throws(
      () => loadConfig({ NODE_ENV: 'test', PORT: '5001' }),
      /MONGODB_URI is required/,
    );
  });

  it('rejects invalid MONGODB_URI schemes without echoing credentials', () => {
    const secretUri = 'http://secret-user:super-secret@localhost:27017/db';
    let caughtError = null;
    try {
      loadConfig({ MONGODB_URI: secretUri });
    } catch (error) {
      caughtError = error;
    }

    assert.ok(caughtError);
    assert.match(caughtError.message, /MONGODB_URI must begin with/);
    assert.equal(caughtError.message.includes('super-secret'), false);
  });

  it('rejects invalid PORT, NODE_ENV, CLIENT_ORIGIN, and DB_CONNECT_TIMEOUT_MS', () => {
    assert.throws(
      () =>
        loadConfig({
          MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
          PORT: '99999',
          NODE_ENV: 'staging',
          CLIENT_ORIGIN: 'ftp://invalid',
          DB_CONNECT_TIMEOUT_MS: '10',
          SESSION_COOKIE_NAME: 'bad cookie!',
        }),
      /NODE_ENV.*PORT must be an integer.*CLIENT_ORIGIN.*DB_CONNECT_TIMEOUT_MS.*SESSION_COOKIE_NAME/s,
    );
  });

  it('validates TRUST_PROXY safely and rejects blind multi-hop values', () => {
    const offCfg = loadConfig({ MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test' });
    assert.equal(offCfg.trustProxy, false);

    const singleHopCfg = loadConfig({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
      TRUST_PROXY: '1',
    });
    assert.equal(singleHopCfg.trustProxy, 1);

    const subnetCfg = loadConfig({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
      TRUST_PROXY: 'loopback',
    });
    assert.equal(subnetCfg.trustProxy, 'loopback');

    assert.throws(
      () =>
        loadConfig({
          MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
          TRUST_PROXY: 'true',
        }),
      /TRUST_PROXY cannot be true/,
    );

    assert.throws(
      () =>
        loadConfig({
          MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
          TRUST_PROXY: '2',
        }),
      /TRUST_PROXY hop count must be 0 or 1/,
    );
  });
});
