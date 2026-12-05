export const CATEGORIES_COLLECTION = 'categories';

export const CATEGORIES_JSON_SCHEMA = {
  bsonType: 'object',
  required: ['slug', 'name', 'description', 'sortOrder', 'createdAt', 'updatedAt'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    slug: {
      bsonType: 'string',
      minLength: 2,
      maxLength: 80,
      pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    },
    name: { bsonType: 'string', minLength: 2, maxLength: 100 },
    description: { bsonType: 'string', minLength: 10, maxLength: 500 },
    sortOrder: { bsonType: 'int', minimum: 0 },
    createdAt: { bsonType: 'date' },
    updatedAt: { bsonType: 'date' },
  },
};

/**
 * Idempotently configure categories schema validation and indexes.
 * Student visibility is derived from eligible careers rather than a manual published flag.
 */
export async function ensureCategoriesCollection(db) {
  const existing = await db.listCollections({ name: CATEGORIES_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(CATEGORIES_COLLECTION, {
      validator: { $jsonSchema: CATEGORIES_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: CATEGORIES_COLLECTION,
      validator: { $jsonSchema: CATEGORIES_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  const col = db.collection(CATEGORIES_COLLECTION);
  await col.createIndex({ slug: 1 }, { unique: true, name: 'uniq_categories_slug' });
  await col.createIndex({ sortOrder: 1 }, { name: 'idx_categories_sort_order' });
}

export function createCategoryRepository(db) {
  const categories = db.collection(CATEGORIES_COLLECTION);

  return {
    async upsertBySlug({ slug, name, description, sortOrder, now = new Date() }) {
      const result = await categories.findOneAndUpdate(
        { slug },
        {
          $set: { name, description, sortOrder, updatedAt: now },
          $setOnInsert: { slug, createdAt: now },
        },
        { upsert: true, returnDocument: 'after' },
      );
      return result;
    },

    async findBySlug(slug) {
      return categories.findOne({ slug });
    },

    async listAll() {
      return categories.find({}).sort({ sortOrder: 1, name: 1 }).toArray();
    },
  };
}
