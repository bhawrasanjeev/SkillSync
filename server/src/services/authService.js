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
  firebaseAuthService = null,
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
      if (!user || !user.passwordHash) {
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

    async authenticateWithGoogle({ idToken }) {
      if (!firebaseAuthService) {
        throw new AppError(
          503,
          'GOOGLE_AUTH_NOT_CONFIGURED',
          'Google Sign-In is not configured on this server.',
        );
      }

      const { uid, normalizedEmail, name } = await firebaseAuthService.verifyIdToken(idToken);
      const now = getNow();
      let existing = await userRepo.findByEmail(normalizedEmail);

      if (!existing) {
        const { rawToken, ttlMs, sessionEntry } = createSessionRecord('student', now);
        try {
          const createdUser = await userRepo.createGoogleStudent({
            name,
            normalizedEmail,
            googleSub: uid,
            sessionEntry,
            now,
          });
          return {
            user: toPublicUser(createdUser),
            rawToken,
            ttlMs,
          };
        } catch (err) {
          if (err?.code === 'EMAIL_EXISTS') {
            existing = await userRepo.findByEmail(normalizedEmail);
          } else {
            throw err;
          }
        }
      }

      if (!existing) {
        throw new AppError(500, 'AUTH_ERROR', 'Unable to complete Google sign-in right now');
      }

      if (existing.role !== 'student') {
        throw new AppError(
          403,
          'ADMIN_GOOGLE_AUTH_FORBIDDEN',
          'Administrator accounts must sign in with email and password.',
        );
      }

      if (existing.googleSub && existing.googleSub !== uid) {
        throw new AppError(
          409,
          'GOOGLE_ACCOUNT_MISMATCH',
          'This email is linked to a different Google identity.',
        );
      }

      if (!existing.googleSub && typeof userRepo.linkGoogleSub === 'function') {
        await userRepo.linkGoogleSub({ userId: existing._id, googleSub: uid, now });
      }

      const { rawToken, ttlMs, sessionEntry } = createSessionRecord('student', now);
      const updatedUser = await userRepo.addSessionAtomic({
        userId: existing._id,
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
