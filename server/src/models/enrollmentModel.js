export const ENROLLMENTS_COLLECTION = 'enrollments';

export const ENROLLMENTS_JSON_SCHEMA = {
  bsonType: 'object',
  required: ['userId', 'careerId', 'active', 'enrolledAt', 'createdAt', 'updatedAt'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    userId: { bsonType: 'objectId' },
    careerId: { bsonType: 'objectId' },
    active: { bsonType: 'bool' },
    enrolledAt: { bsonType: 'date' },
    unenrolledAt: { bsonType: ['date', 'null'] },
    createdAt: { bsonType: 'date' },
    updatedAt: { bsonType: 'date' },
  },
};

/**
 * Idempotently configure enrollments schema validation and indexes.
 */
export async function ensureEnrollmentsCollection(db) {
  const existing = await db.listCollections({ name: ENROLLMENTS_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(ENROLLMENTS_COLLECTION, {
      validator: { $jsonSchema: ENROLLMENTS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: ENROLLMENTS_COLLECTION,
      validator: { $jsonSchema: ENROLLMENTS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  const col = db.collection(ENROLLMENTS_COLLECTION);
  await col.createIndex(
    { userId: 1, careerId: 1 },
    { unique: true, name: 'uniq_enrollments_user_career' },
  );
  await col.createIndex(
    { userId: 1, active: 1, updatedAt: -1 },
    { name: 'idx_enrollments_user_active' },
  );
  await col.createIndex(
    { userId: 1 },
    {
      unique: true,
      name: 'uniq_enrollments_user_single_active',
      partialFilterExpression: { active: true },
    },
  );
}

/**
 * Atomic repository for student career enrollments (soft deactivation, no duplicates).
 */
export function createEnrollmentRepository(db) {
  const enrollments = db.collection(ENROLLMENTS_COLLECTION);

  return {
    async listActiveByUserId(userId) {
      return enrollments
        .find({ userId, active: true })
        .sort({ updatedAt: -1, enrolledAt: -1 })
        .toArray();
    },

    async findByUserAndCareer(userId, careerId) {
      return enrollments.findOne({ userId, careerId });
    },

    /**
     * Atomically insert or reactivate an enrollment without creating duplicate rows.
     */
    async activateEnrollment({ userId, careerId, now = new Date() }) {
      const pipeline = [
        {
          $set: {
            userId: { $ifNull: ['$userId', userId] },
            careerId: { $ifNull: ['$careerId', careerId] },
            active: true,
            enrolledAt: { $cond: [{ $eq: ['$active', true] }, '$enrolledAt', now] },
            unenrolledAt: null,
            createdAt: { $ifNull: ['$createdAt', now] },
            updatedAt: now,
          },
        },
      ];

      try {
        return await enrollments.findOneAndUpdate(
          { userId, careerId },
          pipeline,
          { upsert: true, returnDocument: 'after' },
        );
      } catch (error) {
        if (error?.code === 11000) {
          const otherActive = await enrollments.findOne({
            userId,
            active: true,
            careerId: { $ne: careerId },
          });
          if (otherActive) {
            throw Object.assign(new Error('Active enrollment already exists'), {
              code: 'ACTIVE_ENROLLMENT_CONFLICT',
              activeEnrollment: otherActive,
            });
          }
          return enrollments.findOneAndUpdate(
            { userId, careerId },
            pipeline,
            { upsert: false, returnDocument: 'after' },
          );
        }
        throw error;
      }
    },

    /**
     * Soft-deactivate any other active career enrollment for the student before switching courses.
     */
    async deactivateOtherActiveEnrollments({ userId, exceptCareerId, now = new Date() }) {
      return enrollments.updateMany(
        { userId, active: true, careerId: { $ne: exceptCareerId } },
        {
          $set: {
            active: false,
            unenrolledAt: now,
            updatedAt: now,
          },
        },
      );
    },

    /**
     * Soft-deactivate an active enrollment while preserving enrollment history and topicProgress.
     */
    async deactivateEnrollment({ userId, careerId, now = new Date() }) {
      return enrollments.findOneAndUpdate(
        { userId, careerId, active: true },
        {
          $set: {
            active: false,
            unenrolledAt: now,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' },
      );
    },
  };
}
