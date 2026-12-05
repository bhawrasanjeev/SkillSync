export const CAREERS_COLLECTION = 'careers';

export const CAREERS_JSON_SCHEMA = {
  bsonType: 'object',
  required: [
    'categoryId',
    'slug',
    'title',
    'description',
    'onboarding',
    'publishedRoadmapId',
    'sortOrder',
    'createdAt',
    'updatedAt',
  ],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    categoryId: { bsonType: 'objectId' },
    slug: {
      bsonType: 'string',
      minLength: 2,
      maxLength: 80,
      pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    },
    title: { bsonType: 'string', minLength: 2, maxLength: 120 },
    description: { bsonType: 'string', minLength: 10, maxLength: 600 },
    onboarding: {
      bsonType: 'object',
      required: ['prerequisites', 'requiredTools', 'howToFollow'],
      additionalProperties: false,
      properties: {
        prerequisites: {
          bsonType: 'array',
          minItems: 1,
          items: { bsonType: 'string', minLength: 2, maxLength: 200 },
        },
        requiredTools: {
          bsonType: 'array',
          minItems: 1,
          items: { bsonType: 'string', minLength: 2, maxLength: 200 },
        },
        howToFollow: { bsonType: 'string', minLength: 10, maxLength: 1000 },
      },
    },
    publishedRoadmapId: { bsonType: ['objectId', 'null'] },
    sortOrder: { bsonType: 'int', minimum: 0 },
    createdAt: { bsonType: 'date' },
    updatedAt: { bsonType: 'date' },
  },
};

/**
 * Idempotently configure careers schema validation and indexes.
 * publishedRoadmapId is the single publication authority (null until eligible/reviewed).
 */
export async function ensureCareersCollection(db) {
  const existing = await db.listCollections({ name: CAREERS_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(CAREERS_COLLECTION, {
      validator: { $jsonSchema: CAREERS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: CAREERS_COLLECTION,
      validator: { $jsonSchema: CAREERS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  const col = db.collection(CAREERS_COLLECTION);
  await col.createIndex({ slug: 1 }, { unique: true, name: 'uniq_careers_slug' });
  await col.createIndex({ categoryId: 1, sortOrder: 1 }, { name: 'idx_careers_category_sort' });
  await col.createIndex({ publishedRoadmapId: 1 }, { name: 'idx_careers_published_roadmap' });
}

export function createCareerRepository(db) {
  const careers = db.collection(CAREERS_COLLECTION);

  return {
    /**
     * Upsert career metadata without overwriting publishedRoadmapId publication state.
     */
    async upsertBySlug({
      categoryId,
      slug,
      title,
      description,
      onboarding,
      sortOrder,
      now = new Date(),
    }) {
      return careers.findOneAndUpdate(
        { slug },
        {
          $set: {
            categoryId,
            title,
            description,
            onboarding,
            sortOrder,
            updatedAt: now,
          },
          $setOnInsert: {
            slug,
            publishedRoadmapId: null,
            createdAt: now,
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
    },

    async findBySlug(slug) {
      return careers.findOne({ slug });
    },

    async listAll() {
      return careers.find({}).sort({ sortOrder: 1, title: 1 }).toArray();
    },
  };
}
