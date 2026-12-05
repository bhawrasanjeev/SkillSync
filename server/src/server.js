import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { checkDbHealth, closeDb, connectDb } from './config/db.js';
import { createUserRepository, ensureUsersCollection } from './models/userModel.js';
import { createApp } from './app.js';

/**
 * Create a graceful shutdown handler for SIGINT and SIGTERM.
 */
export function createShutdownHandler({
  server,
  closeDatabase,
  logger = console,
  exit = (code) => process.exit(code),
  timeoutMs = 5000,
}) {
  let shuttingDown = false;

  return async function handleShutdown(signal) {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info(`Received ${signal}; shutting down SkillSync server.`);

    const forceTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out.');
      exit(1);
    }, timeoutMs);
    if (typeof forceTimer.unref === 'function') {
      forceTimer.unref();
    }

    try {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await closeDatabase();
      clearTimeout(forceTimer);
      exit(0);
    } catch (error) {
      clearTimeout(forceTimer);
      logger.error('Error during graceful shutdown:', error?.message || 'Unknown error');
      exit(1);
    }
  };
}

/**
 * Validate config, verify MongoDB connectivity, ensure indexes, and start the HTTP server.
 */
export async function startServer({
  envSource = process.env,
  connect = connectDb,
  ensureCollections = ensureUsersCollection,
  buildUserRepo = createUserRepository,
  checkHealth = checkDbHealth,
  closeDatabase = closeDb,
  logger = console,
} = {}) {
  const config = loadConfig(envSource);
  const { db } = await connect(config);
  await ensureCollections(db);
  const userRepo = buildUserRepo(db);

  const app = createApp({ config, checkDbHealth: checkHealth, userRepo });

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(config.port, () => resolve(listener));
    listener.on('error', reject);
  });

  logger.info(`SkillSync API listening on port ${config.port} (${config.nodeEnv})`);
  return { app, server, config, closeDatabase };
}

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  startServer()
    .then(({ server, closeDatabase }) => {
      const handleShutdown = createShutdownHandler({ server, closeDatabase });
      process.on('SIGINT', () => handleShutdown('SIGINT'));
      process.on('SIGTERM', () => handleShutdown('SIGTERM'));
    })
    .catch((error) => {
      console.error(error?.message || 'Server startup failed');
      process.exit(1);
    });
}
