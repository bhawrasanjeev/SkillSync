import { AppError } from '../middleware/errorHandler.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIGNUP_ALLOWED_KEYS = new Set(['name', 'email', 'password']);
const LOGIN_ALLOWED_KEYS = new Set(['email', 'password']);
const GOOGLE_AUTH_ALLOWED_KEYS = new Set(['idToken']);

export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * Normalize email addresses consistently for uniqueness and lookups.
 */
export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function assertPlainObjectWithAllowedKeys(body, allowedKeys) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const keys = Object.keys(body);
  const unexpected = keys.filter((key) => !allowedKeys.has(key));
  if (unexpected.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Unexpected fields in request body', {
      unexpectedFields: unexpected,
    });
  }
}

/**
 * Validate public student signup payload, rejecting unexpected fields and role injection.
 */
export function validateSignupBody(body) {
  assertPlainObjectWithAllowedKeys(body, SIGNUP_ALLOWED_KEYS);

  const details = [];
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 100) {
    details.push({ field: 'name', message: 'Name must be between 2 and 100 characters.' });
  }

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    details.push({ field: 'email', message: 'Enter a valid email address.' });
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    details.push({
      field: 'password',
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    });
  } else if (password.length > MAX_PASSWORD_LENGTH) {
    details.push({
      field: 'password',
      message: `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`,
    });
  }

  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details);
  }

  return { name, normalizedEmail: email, password };
}

/**
 * Validate login payload without imposing password composition constraints.
 */
export function validateLoginBody(body) {
  assertPlainObjectWithAllowedKeys(body, LOGIN_ALLOWED_KEYS);

  const details = [];
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    details.push({ field: 'email', message: 'Enter a valid email address.' });
  }

  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    details.push({ field: 'password', message: 'Enter your password.' });
  }

  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details);
  }

  return { normalizedEmail: email, password };
}

/**
 * Validate Firebase Google OAuth login/signup request body strictly.
 */
export function validateGoogleAuthBody(body) {
  assertPlainObjectWithAllowedKeys(body, GOOGLE_AUTH_ALLOWED_KEYS);

  const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
  if (idToken.length < 20 || idToken.length > 8192) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid Google authentication token is required');
  }

  return { idToken };
}
