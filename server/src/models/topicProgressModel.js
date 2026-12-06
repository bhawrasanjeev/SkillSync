export const TOPIC_PROGRESS_COLLECTION = 'topicProgress';

const KEBAB_ID_PATTERN = '^[a-z0-9]+(?:-[a-z0-9]+)*$';

export const TOPIC_PROGRESS_JSON_SCHEMA = {
  bsonType: 'object',
  required: ['userId', 'topicId', 'completedAt'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    userId: { bsonType: 'objectId' },
    topicId: {
      bsonType: 'string',
      minLength: 2,
      maxLength: 80,
      pattern: KEBAB_ID_PATTERN,
    },
    completedAt: { bsonType: 'date' },
  },
};

/**
 * Idempotently configure canonical topicProgress schema validation and unique compound index.
 */
export async function ensureTopicProgressCollection(db) {
  const existing = await db.listCollections({ name: TOPIC_PROGRESS_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(TOPIC_PROGRESS_COLLECTION, {
      validator: { $jsonSchema: TOPIC_PROGRESS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: TOPIC_PROGRESS_COLLECTION,
      validator: { $jsonSchema: TOPIC_PROGRESS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  const col = db.collection(TOPIC_PROGRESS_COLLECTION);
  await col.createIndex(
    { userId: 1, topicId: 1 },
    { unique: true, name: 'uniq_topic_progress_user_topic' },
  );
}

/**
 * Repository for canonical topicProgress completion records (userId, topicId, completedAt).
 */
export function createTopicProgressRepository(db) {
  const progress = db.collection(TOPIC_PROGRESS_COLLECTION);

  return {
    async listCompletedTopicIdsByUserId(userId) {
      const docs = await progress
        .find({ userId }, { projection: { _id: 0, topicId: 1 } })
        .toArray();
      return docs.map((doc) => doc.topicId);
    },

    async findByUserAndTopic(userId, topicId) {
      return progress.findOne(
        { userId, topicId },
        { projection: { _id: 0, topicId: 1, completedAt: 1 } },
      );
    },

    /**
     * Atomically mark a canonical topic completed without duplicating or resetting completedAt.
     */
    async markTopicCompleted({ userId, topicId, now = new Date() }) {
      try {
        return await progress.findOneAndUpdate(
          { userId, topicId },
          {
            $setOnInsert: {
              userId,
              topicId,
              completedAt: now,
            },
          },
          { upsert: true, returnDocument: 'after' },
        );
      } catch (error) {
        if (error?.code === 11000) {
          return progress.findOne({ userId, topicId });
        }
        throw error;
      }
    },

    /**
     * Remove a canonical topic completion record (repeatable if already absent).
     */
    async unmarkTopicCompleted({ userId, topicId }) {
      await progress.deleteOne({ userId, topicId });
    },
  };
}
