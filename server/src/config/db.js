import { MongoClient } from 'mongodb';

let sharedClient = null;
let sharedDb = null;

/**
 * Strip potential credentials from MongoDB error messages before logging.
 */
export function sanitizeMongoError(error) {
  const raw = error?.message || 'Database connection failed';
  return raw.replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://[redacted]@');
}

/**
 * Connect one shared MongoClient pool with bounded timeouts and verify connectivity.
 */
export async function connectDb(config, ClientClass = MongoClient) {
  if (sharedClient && sharedDb) {
    return { client: sharedClient, db: sharedDb };
  }

  const client = new ClientClass(config.mongodbUri, {
    maxPoolSize: 10,
    minPoolSize: 1,
    serverSelectionTimeoutMS: config.dbConnectTimeoutMs,
    connectTimeoutMS: config.dbConnectTimeoutMs,
    socketTimeoutMS: 30000,
  });

  try {
    await client.connect();
    const db = client.db();
    await db.command({ ping: 1 });
    sharedClient = client;
    sharedDb = db;
    return { client, db };
  } catch (error) {
    try {
      await client.close();
    } catch {
      // Ignore cleanup errors on failed startup
    }
    sharedClient = null;
    sharedDb = null;
    throw new Error(`MongoDB startup connection failed: ${sanitizeMongoError(error)}`);
  }
}

/**
 * Return the active database handle once connected.
 */
export function getDb() {
  if (!sharedDb) {
    throw new Error('Database has not been initialized.');
  }
  return sharedDb;
}

/**
 * Ping the active MongoDB connection without leaking database metadata.
 */
export async function checkDbHealth() {
  if (!sharedDb) {
    return { ok: false };
  }
  try {
    await sharedDb.command({ ping: 1 });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * Close the shared MongoClient connection pool cleanly.
 */
export async function closeDb() {
  if (!sharedClient) {
    return;
  }
  const clientToClose = sharedClient;
  sharedClient = null;
  sharedDb = null;
  await clientToClose.close();
}
