import { AppError } from '../middleware/errorHandler.js';
import {
  ADMIN_INACTIVITY_TIMEOUT_MS,
  MAX_CONCURRENT_SESSIONS,
} from '../utils/sessionToken.js';

export const USERS_COLLECTION = 'users';

export const USERS_JSON_SCHEMA = {
  bsonType: 'object',
  required: ['name', 'normalizedEmail', 'passwordHash', 'role', 'sessions', 'createdAt', 'updatedAt'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    name: { bsonType: 'string', minLength: 2, maxLength: 100 },
    normalizedEmail: { bsonType: 'string', minLength: 3, maxLength: 254 },
    passwordHash: { bsonType: ['string', 'null'], minLength: 20 },
    googleSub: { bsonType: ['string', 'null'], minLength: 1, maxLength: 128 },
    role: { enum: ['student', 'admin'] },
    sessions: {
      bsonType: 'array',
      maxItems: MAX_CONCURRENT_SESSIONS,
      items: {
        bsonType: 'object',
        required: ['sessionId', 'tokenDigest', 'createdAt', 'lastActiveAt', 'expiresAt'],
        additionalProperties: false,
        properties: {
          sessionId: { bsonType: 'string', minLength: 1 },
          tokenDigest: { bsonType: 'string', minLength: 64, maxLength: 64 },
          createdAt: { bsonType: 'date' },
          lastActiveAt: { bsonType: 'date' },
          expiresAt: { bsonType: 'date' },
        },
      },
    },
    createdAt: { bsonType: 'date' },
    updatedAt: { bsonType: 'date' },
  },
};

/**
 * Idempotently configure users collection schema validation and unique email index.
 * Intentionally does NOT create any TTL index on embedded sessions.
 */
export async function ensureUsersCollection(db) {
  const existing = await db.listCollections({ name: USERS_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(USERS_COLLECTION, {
      validator: { $jsonSchema: USERS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: USERS_COLLECTION,
      validator: { $jsonSchema: USERS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  await db.collection(USERS_COLLECTION).createIndex(
    { normalizedEmail: 1 },
    { unique: true, name: 'uniq_users_normalized_email' },
  );
}

/**
 * Map a database user document to a safe public API representation.
 */
export function toPublicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.normalizedEmail,
    role: user.role,
  };
}

function buildActiveSessionFilterExpr(now, adminCutoff) {
  return {
    $filter: {
      input: { $ifNull: ['$sessions', []] },
      as: 'session',
      cond: {
        $and: [
          { $gt: ['$$session.expiresAt', now] },
          {
            $or: [
              { $ne: ['$role', 'admin'] },
              { $gte: ['$$session.lastActiveAt', adminCutoff] },
            ],
          },
        ],
      },
    },
  };
}

/**
 * Create a MongoDB-backed user and session repository.
 */
export function createUserRepository(db) {
  const users = db.collection(USERS_COLLECTION);

  return {
    async createStudent({ name, normalizedEmail, passwordHash, sessionEntry, now = new Date() }) {
      const doc = {
        name,
        normalizedEmail,
        passwordHash,
        role: 'student',
        sessions: sessionEntry ? [sessionEntry] : [],
        createdAt: now,
        updatedAt: now,
      };

      try {
        const result = await users.insertOne(doc);
        return { ...doc, _id: result.insertedId };
      } catch (error) {
        if (error?.code === 11000) {
          throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
        }
        throw error;
      }
    },

    async createGoogleStudent({ name, normalizedEmail, googleSub, sessionEntry, now = new Date() }) {
      const doc = {
        name,
        normalizedEmail,
        passwordHash: null,
        googleSub,
        role: 'student',
        sessions: sessionEntry ? [sessionEntry] : [],
        createdAt: now,
        updatedAt: now,
      };

      try {
        const result = await users.insertOne(doc);
        return { ...doc, _id: result.insertedId };
      } catch (error) {
        if (error?.code === 11000) {
          throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
        }
        throw error;
      }
    },

    async linkGoogleSub({ userId, googleSub, now = new Date() }) {
      await users.updateOne(
        { _id: userId },
        {
          $set: {
            googleSub,
            updatedAt: now,
          },
        },
      );
    },

    async findByEmail(normalizedEmail) {
      return users.findOne({ normalizedEmail });
    },

    /**
     * Atomically purge expired/inactive sessions, evict the oldest if at cap, and append new session.
     */
    async addSessionAtomic({
      userId,
      sessionEntry,
      now = new Date(),
      adminInactivityMs = ADMIN_INACTIVITY_TIMEOUT_MS,
      maxSessions = MAX_CONCURRENT_SESSIONS,
    }) {
      const adminCutoff = new Date(now.getTime() - adminInactivityMs);
      const keepCount = maxSessions - 1;

      return users.findOneAndUpdate(
        { _id: userId },
        [
          {
            $set: {
              sessions: buildActiveSessionFilterExpr(now, adminCutoff),
            },
          },
          {
            $set: {
              sessions: {
                $concatArrays: [
                  {
                    $cond: [
                      { $gte: [{ $size: '$sessions' }, maxSessions] },
                      { $slice: ['$sessions', -keepCount] },
                      '$sessions',
                    ],
                  },
                  [sessionEntry],
                ],
              },
              updatedAt: now,
            },
          },
        ],
        { returnDocument: 'after' },
      );
    },

    /**
     * Validate an active session digest, clean up expired entries safely, and touch lastActiveAt.
     */
    async findAndRefreshSession({
      tokenDigest,
      now = new Date(),
      adminInactivityMs = ADMIN_INACTIVITY_TIMEOUT_MS,
    }) {
      const user = await users.findOne({ 'sessions.tokenDigest': tokenDigest });
      if (!user) {
        return null;
      }

      const matched = (user.sessions || []).find((entry) => entry.tokenDigest === tokenDigest);
      if (!matched) {
        return null;
      }

      const adminCutoff = new Date(now.getTime() - adminInactivityMs);
      const isExpired = matched.expiresAt <= now;
      const isAdminInactive = user.role === 'admin' && matched.lastActiveAt < adminCutoff;

      if (isExpired || isAdminInactive) {
        // Remove expired/inactive session subdocuments without deleting the user document.
        await users.updateOne(
          { _id: user._id },
          [
            {
              $set: {
                sessions: buildActiveSessionFilterExpr(now, adminCutoff),
                updatedAt: now,
              },
            },
          ],
        );
        return { status: 'expired' };
      }

      const updatedUser = await users.findOneAndUpdate(
        {
          _id: user._id,
          sessions: {
            $elemMatch: {
              tokenDigest,
              expiresAt: { $gt: now },
              ...(user.role === 'admin' ? { lastActiveAt: { $gte: adminCutoff } } : {}),
            },
          },
        },
        {
          $set: {
            'sessions.$.lastActiveAt': now,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' },
      );

      if (!updatedUser) {
        return { status: 'expired' };
      }

      return {
        status: 'valid',
        user: updatedUser,
        sessionId: matched.sessionId,
      };
    },

    async revokeSessionByDigest(tokenDigest, now = new Date()) {
      await users.updateOne(
        { 'sessions.tokenDigest': tokenDigest },
        {
          $pull: { sessions: { tokenDigest } },
          $set: { updatedAt: now },
        },
      );
    },
  };
}
