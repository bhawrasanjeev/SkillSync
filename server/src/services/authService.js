import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import { toPublicUser } from '../models/userModel.js';
import { hashPassword, verifyDummyPassword, verifyPassword } from '../utils/password.js';
import {
  ADMIN_INACTIVITY_TIMEOUT_MS,
  MAX_CONCURRENT_SESSIONS,
  generateSessionToken,
  getSessionTtlMs,
  hashSessionToken,
} from '../utils/sessionToken.js';

function createSessionRecord(role, now) {
  const rawToken = generateSessionToken();
  const ttlMs = getSessionTtlMs(role);
  const expiresAt = new Date(now.getTime() + ttlMs);

  return {
    rawToken,
    ttlMs,
    sessionEntry: {
      sessionId: crypto.randomUUID(),
      tokenDigest: hashSessionToken(rawToken),
      createdAt: now,
      lastActiveAt: now,
      expiresAt,
    },
  };
}

/**
 * Create authentication service handling signup, login, and logout.
 */
export function createAuthService({
  userRepo,
  getNow = () => new Date(),
  adminInactivityMs = ADMIN_INACTIVITY_TIMEOUT_MS,
  maxSessions = MAX_CONCURRENT_SESSIONS,
}) {
  return {
    async signup({ name, normalizedEmail, password }) {
      const now = getNow();
      const passwordHash = await hashPassword(password);
      const { rawToken, ttlMs, sessionEntry } = createSessionRecord('student', now);

      const user = await userRepo.createStudent({
        name,
        normalizedEmail,
        passwordHash,
        sessionEntry,
        now,
      });

      return {
        user: toPublicUser(user),
        rawToken,
        ttlMs,
      };
    },

    async login({ normalizedEmail, password }) {
      const user = await userRepo.findByEmail(normalizedEmail);
      if (!user) {
        await verifyDummyPassword(password);
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const validPassword = await verifyPassword(user.passwordHash, password);
      if (!validPassword) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const now = getNow();
      const { rawToken, ttlMs, sessionEntry } = createSessionRecord(user.role, now);

      const updatedUser = await userRepo.addSessionAtomic({
        userId: user._id,
        sessionEntry,
        now,
        adminInactivityMs,
        maxSessions,
      });

      return {
        user: toPublicUser(updatedUser),
        rawToken,
        ttlMs,
      };
    },

    async logout(rawToken) {
      if (typeof rawToken !== 'string' || !rawToken) {
        return;
      }
      const tokenDigest = hashSessionToken(rawToken);
      await userRepo.revokeSessionByDigest(tokenDigest, getNow());
    },
  };
}
