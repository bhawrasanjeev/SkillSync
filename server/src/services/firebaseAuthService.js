import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import { normalizeEmail } from '../validators/authValidator.js';

const GOOGLE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_CACHE_MAX_AGE_MS = 3600 * 1000;
const CLOCK_SKEW_TOLERANCE_SECONDS = 300;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function decodeBase64UrlJson(segment) {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function parseCacheMaxAgeMs(cacheControlHeader) {
  if (typeof cacheControlHeader !== 'string') {
    return DEFAULT_CACHE_MAX_AGE_MS;
  }
  const match = cacheControlHeader.match(/max-age=(\d+)/i);
  if (!match) {
    return DEFAULT_CACHE_MAX_AGE_MS;
  }
  const seconds = Number.parseInt(match[1], 10);
  if (!Number.isFinite(seconds) || seconds < 60) {
    return DEFAULT_CACHE_MAX_AGE_MS;
  }
  return Math.min(seconds * 1000, 24 * 3600 * 1000);
}

/**
 * Cryptographic Firebase ID Token verifier using Google's official Secure Token JWKs (zero extra npm deps).
 */
export function createFirebaseAuthService({
  projectId = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000,
  getNow = () => new Date(),
} = {}) {
  const normalizedProjectId = typeof projectId === 'string' ? projectId.trim() : '';
  let cachedKeysByKid = null;
  let cacheExpiresAtMs = 0;

  async function loadPublicKeys(forceRefresh = false) {
    const nowMs = getNow().getTime();
    if (!forceRefresh && cachedKeysByKid && nowMs < cacheExpiresAtMs) {
      return cachedKeysByKid;
    }

    if (typeof fetchImpl !== 'function') {
      throw new AppError(
        503,
        'GOOGLE_AUTH_UNAVAILABLE',
        'HTTP client unavailable for Google sign-in verification',
      );
    }

    let response;
    try {
      response = await fetchImpl(GOOGLE_JWK_URL, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new AppError(
        502,
        'GOOGLE_AUTH_PROVIDER_ERROR',
        'Unable to reach Google verification keys right now. Please try again.',
      );
    }

    if (!response.ok) {
      throw new AppError(
        502,
        'GOOGLE_AUTH_PROVIDER_ERROR',
        'Google verification service returned an unexpected status.',
      );
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new AppError(
        502,
        'GOOGLE_AUTH_PROVIDER_ERROR',
        'Malformed verification key response from Google.',
      );
    }

    if (!payload || !Array.isArray(payload.keys)) {
      throw new AppError(
        502,
        'GOOGLE_AUTH_PROVIDER_ERROR',
        'Verification keys missing from Google JWK response.',
      );
    }

    const nextMap = new Map();
    for (const jwk of payload.keys) {
      if (jwk && typeof jwk.kid === 'string' && jwk.kid) {
        nextMap.set(jwk.kid, jwk);
      }
    }

    const cacheControl =
      typeof response.headers?.get === 'function' ? response.headers.get('cache-control') : null;
    cachedKeysByKid = nextMap;
    cacheExpiresAtMs = nowMs + parseCacheMaxAgeMs(cacheControl);
    return cachedKeysByKid;
  }

  return {
    isConfigured() {
      return normalizedProjectId.length > 0;
    },

    async verifyIdToken(idToken) {
      if (!normalizedProjectId) {
        throw new AppError(
          503,
          'GOOGLE_AUTH_NOT_CONFIGURED',
          'Google Sign-In is not configured on the server yet (missing FIREBASE_PROJECT_ID).',
        );
      }

      if (typeof idToken !== 'string') {
        throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid Google authentication token');
      }

      const parts = idToken.trim().split('.');
      if (parts.length !== 3) {
        throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid Google authentication token');
      }

      const [headerB64, payloadB64, signatureB64] = parts;
      const header = decodeBase64UrlJson(headerB64);
      const payload = decodeBase64UrlJson(payloadB64);

      if (
        !header ||
        header.alg !== 'RS256' ||
        typeof header.kid !== 'string' ||
        !header.kid ||
        !payload ||
        typeof payload !== 'object'
      ) {
        throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid Google authentication token');
      }

      let keysByKid = await loadPublicKeys(false);
      let jwk = keysByKid.get(header.kid);
      if (!jwk) {
        keysByKid = await loadPublicKeys(true);
        jwk = keysByKid.get(header.kid);
      }
      if (!jwk) {
        throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Unrecognized Google signing key');
      }

      let signatureValid = false;
      try {
        const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
        const signatureBuf = Buffer.from(signatureB64, 'base64url');
        signatureValid = crypto.verify(
          'RSA-SHA256',
          Buffer.from(`${headerB64}.${payloadB64}`, 'utf8'),
          publicKey,
          signatureBuf,
        );
      } catch {
        signatureValid = false;
      }

      if (!signatureValid) {
        throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Google token signature check failed');
      }

      const nowSec = Math.floor(getNow().getTime() / 1000);
      const expectedIssuer = `https://securetoken.google.com/${normalizedProjectId}`;

      if (
        payload.aud !== normalizedProjectId ||
        payload.iss !== expectedIssuer ||
        typeof payload.exp !== 'number' ||
        payload.exp <= nowSec ||
        typeof payload.iat !== 'number' ||
        payload.iat > nowSec + CLOCK_SKEW_TOLERANCE_SECONDS ||
        typeof payload.auth_time !== 'number' ||
        payload.auth_time > nowSec + CLOCK_SKEW_TOLERANCE_SECONDS ||
        typeof payload.sub !== 'string' ||
        payload.sub.length === 0 ||
        payload.sub.length > 128
      ) {
        throw new AppError(
          401,
          'INVALID_GOOGLE_TOKEN',
          'Google authentication session expired or does not match this project',
        );
      }

      if (payload.email_verified !== true) {
        throw new AppError(
          401,
          'GOOGLE_EMAIL_UNVERIFIED',
          'Google account email address must be verified before signing in',
        );
      }

      const normalizedEmail = normalizeEmail(payload.email);
      if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
        throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Google token missing valid email address');
      }

      const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
      const fallbackLocal = normalizedEmail.split('@')[0]?.replace(/[._-]+/g, ' ').trim() || '';
      const resolvedName =
        rawName.length >= 2
          ? rawName.slice(0, 100)
          : fallbackLocal.length >= 2
            ? fallbackLocal.slice(0, 100)
            : 'SkillSync Student';

      return {
        uid: payload.sub,
        normalizedEmail,
        name: resolvedName,
      };
    },
  };
}
