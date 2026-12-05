import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { connectDb, closeDb, sanitizeMongoError } from '../src/config/db.js';
import { createShutdownHandler, startServer } from '../src/server.js';

describe('Database connection, startup failure, and graceful shutdown', () => {
  it('sanitizes credentials from MongoDB connection errors', () => {
    const message = sanitizeMongoError(
      new Error('failed connecting to mongodb+srv://adminUser:mySecretPass@cluster0.example.net/db'),
    );
    assert.equal(message.includes('mySecretPass'), false);
    assert.equal(message.includes('adminUser'), false);
    assert.match(message, /mongodb\+srv:\/\/\[redacted\]@/);
  });

  it('connects using bounded pool/timeouts and closes cleanly on failure', async () => {
    let capturedOptions = null;
    let closedCalled = false;

    class FailingMockClient {
      constructor(_uri, options) {
        capturedOptions = options;
      }
      async connect() {
        throw new Error('connect failed for mongodb://user:secret@127.0.0.1:27017/db');
      }
      async close() {
        closedCalled = true;
      }
    }

    await assert.rejects(
      () =>
        connectDb(
          {
            mongodbUri: 'mongodb://user:secret@127.0.0.1:27017/db',
            dbConnectTimeoutMs: 2500,
          },
          FailingMockClient,
        ),
      (err) => {
        assert.match(err.message, /MongoDB startup connection failed/);
        assert.equal(err.message.includes('secret'), false);
        return true;
      },
    );

    assert.equal(closedCalled, true);
    assert.equal(capturedOptions.serverSelectionTimeoutMS, 2500);
    assert.equal(capturedOptions.connectTimeoutMS, 2500);
    assert.equal(capturedOptions.maxPoolSize, 10);
    await closeDb();
  });

  it('does not bind HTTP server or report readiness when DB connection fails', async () => {
    let infoLogs = [];
    await assert.rejects(
      () =>
        startServer({
          envSource: {
            NODE_ENV: 'test',
            PORT: '5099',
            MONGODB_URI: 'mongodb://127.0.0.1:27017/skillsync_test',
          },
          connect: async () => {
            throw new Error('Simulated DB unreachable');
          },
          logger: {
            info: (msg) => infoLogs.push(msg),
            error: () => {},
          },
        }),
      /Simulated DB unreachable/,
    );

    assert.equal(infoLogs.length, 0);
  });

  it('gracefully closes HTTP server and MongoDB on SIGINT/SIGTERM once', async () => {
    const events = [];
    const mockServer = {
      close(cb) {
        events.push('server.close');
        cb();
      },
    };
    const exitCodes = [];
    const handleShutdown = createShutdownHandler({
      server: mockServer,
      closeDatabase: async () => {
        events.push('closeDatabase');
      },
      logger: { info: () => {}, error: () => {} },
      exit: (code) => exitCodes.push(code),
    });

    await handleShutdown('SIGTERM');
    await handleShutdown('SIGINT');

    assert.deepEqual(events, ['server.close', 'closeDatabase']);
    assert.deepEqual(exitCodes, [0]);
  });
});
