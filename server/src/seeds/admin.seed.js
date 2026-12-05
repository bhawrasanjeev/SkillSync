import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { closeDb, connectDb } from '../config/db.js';
import { USERS_COLLECTION, ensureUsersCollection } from '../models/userModel.js';
import { hashPassword } from '../utils/password.js';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
} from '../validators/authValidator.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Provision an initial admin account without silently promoting students or resetting passwords.
 */
export async function seedAdmin({ db, name, email, password, now = new Date() }) {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = normalizeEmail(email);
  const rawPassword = typeof password === 'string' ? password : '';

  if (trimmedName.length < 2 || trimmedName.length > 100) {
    throw new Error('ADMIN_SEED_NAME must be between 2 and 100 characters.');
  }
  if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
    throw new Error('ADMIN_SEED_EMAIL must be a valid email address.');
  }
  if (rawPassword.length < MIN_PASSWORD_LENGTH || rawPassword.length > MAX_PASSWORD_LENGTH) {
    throw new Error(
      `ADMIN_SEED_PASSWORD must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
    );
  }

  await ensureUsersCollection(db);
  const users = db.collection(USERS_COLLECTION);
  const existing = await users.findOne({ normalizedEmail });

  if (existing) {
    if (existing.role !== 'admin') {
      throw new Error('Refusing to promote an existing non-admin account.');
    }
    return { created: false, reason: 'already_exists' };
  }

  const passwordHash = await hashPassword(rawPassword);
  await users.insertOne({
    name: trimmedName,
    normalizedEmail,
    passwordHash,
    role: 'admin',
    sessions: [],
    createdAt: now,
    updatedAt: now,
  });

  return { created: true };
}

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  (async () => {
    const config = loadConfig(process.env);
    const { db } = await connectDb(config);
    try {
      const result = await seedAdmin({
        db,
        name: process.env.ADMIN_SEED_NAME,
        email: process.env.ADMIN_SEED_EMAIL,
        password: process.env.ADMIN_SEED_PASSWORD,
      });
      console.log(
        result.created
          ? 'Admin account seeded successfully.'
          : 'Admin account already exists; no changes applied.',
      );
    } finally {
      await closeDb();
    }
  })().catch((error) => {
    console.error(error?.message || 'Admin seed failed');
    process.exit(1);
  });
}
