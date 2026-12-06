export const TOPICS_COLLECTION = 'topics';
export const TOPIC_LEVELS = Object.freeze(['Beginner', 'Intermediate', 'Applied']);

export const TOPICS_JSON_SCHEMA = {
  bsonType: 'object',
  required: [
    '_id',
    'title',
    'scopeSummary',
    'description',
    'level',
    'estimatedMinutes',
    'createdAt',
    'updatedAt',
  ],
  additionalProperties: false,
  properties: {
    _id: {
      bsonType: 'string',
      minLength: 2,
      maxLength: 80,
      pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    },
    title: { bsonType: 'string', minLength: 2, maxLength: 120 },
    scopeSummary: { bsonType: 'string', minLength: 5, maxLength: 300 },
    description: { bsonType: 'string', minLength: 10, maxLength: 1000 },
    level: { enum: ['Beginner', 'Intermediate', 'Applied'] },
    estimatedMinutes: { bsonType: 'int', minimum: 1 },
    createdAt: { bsonType: 'date' },
    updatedAt: { bsonType: 'date' },
  },
};

function normalizeScope(text) {
  return typeof text === 'string' ? text.trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

/**
 * Idempotently configure topics schema validation and indexes.
 * Uses lowercase kebab-case canonical string IDs directly as _id without redundant slug/canonicalId fields.
 */
export async function ensureTopicsCollection(db) {
  const existing = await db.listCollections({ name: TOPICS_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(TOPICS_COLLECTION, {
      validator: { $jsonSchema: TOPICS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: TOPICS_COLLECTION,
      validator: { $jsonSchema: TOPICS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  await db
    .collection(TOPICS_COLLECTION)
    .createIndex({ level: 1, title: 1 }, { name: 'idx_topics_level_title' });
}

export function createTopicRepository(db) {
  const topics = db.collection(TOPICS_COLLECTION);

  return {
    /**
     * Upsert a canonical topic while rejecting incompatible scope or level changes.
     */
    async upsertSafe(
      { _id, title, scopeSummary, description, level, estimatedMinutes },
      { now = new Date() } = {},
    ) {
      const existing = await topics.findOne({ _id });

      if (existing) {
        if (existing.level !== level) {
          throw new Error(
            `Incompatible level change rejected for canonical topic ${_id}: existing "${existing.level}" vs incoming "${level}".`,
          );
        }
        if (normalizeScope(existing.scopeSummary) !== normalizeScope(scopeSummary)) {
          throw new Error(
            `Incompatible scope change rejected for canonical topic ${_id}. Create a distinct canonical topic ID instead.`,
          );
        }

        return topics.findOneAndUpdate(
          { _id },
          {
            $set: {
              title,
              description,
              estimatedMinutes,
              updatedAt: now,
            },
          },
          { returnDocument: 'after' },
        );
      }

      const doc = {
        _id,
        title,
        scopeSummary,
        description,
        level,
        estimatedMinutes,
        createdAt: now,
        updatedAt: now,
      };
      await topics.insertOne(doc);
      return doc;
    },

    async findById(topicId) {
      return topics.findOne({ _id: topicId });
    },

    async listAll() {
      return topics.find({}).sort({ _id: 1 }).toArray();
    },
  };
}
