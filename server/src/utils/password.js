import argon2 from 'argon2';

/**
 * OWASP minimum Argon2id parameters: 19 MiB memory, 2 iterations, parallelism 1.
 */
export const ARGON2ID_OPTIONS = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
});

const dummyHashPromise = argon2.hash('skillsync-timing-equalization-placeholder', ARGON2ID_OPTIONS);

/**
 * Hash a plaintext password using Argon2id without silent truncation.
 */
export async function hashPassword(password) {
  return argon2.hash(password, ARGON2ID_OPTIONS);
}

/**
 * Verify a plaintext password against a stored Argon2id hash.
 */
export async function verifyPassword(passwordHash, password) {
  try {
    return await argon2.verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Perform a constant-cost Argon2id verify when an account does not exist to reduce timing leaks.
 */
export async function verifyDummyPassword(password) {
  const dummyHash = await dummyHashPromise;
  return verifyPassword(dummyHash, password);
}
