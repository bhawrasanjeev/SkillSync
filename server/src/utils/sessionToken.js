import crypto from 'node:crypto';

export const STUDENT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const ADMIN_INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
export const MAX_CONCURRENT_SESSIONS = 5;

/**
 * Generate a 256-bit cryptographically random opaque session token.
 */
export function generateSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Hash an opaque session token to a 64-char hex SHA-256 digest for server storage.
 */
export function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Return session TTL in milliseconds for the given account role.
 */
export function getSessionTtlMs(role) {
  return role === 'admin' ? ADMIN_SESSION_TTL_MS : STUDENT_SESSION_TTL_MS;
}

/**
 * Build host-only HttpOnly cookie options (no domain property set).
 */
export function buildSessionCookieOptions(config, maxAgeMs) {
  const options = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    path: '/',
  };
  if (maxAgeMs !== undefined) {
    options.maxAge = maxAgeMs;
  }
  return options;
}
