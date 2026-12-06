export const ROADMAPS_COLLECTION = 'roadmaps';
export const ROADMAP_NODE_REQUIREMENTS = Object.freeze(['required', 'recommended', 'optional']);

const KEBAB_ID_PATTERN = '^[a-z0-9]+(?:-[a-z0-9]+)*$';

export const ROADMAPS_JSON_SCHEMA = {
  bsonType: 'object',
  required: ['careerId', 'version', 'nodes', 'edges', 'reviewedAt', 'createdAt', 'updatedAt'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    careerId: { bsonType: 'objectId' },
    version: { bsonType: 'int', minimum: 1 },
    nodes: {
      bsonType: 'array',
      minItems: 1,
      items: {
        bsonType: 'object',
        required: ['nodeId', 'topicId', 'requirement', 'displayOrder'],
        additionalProperties: false,
        properties: {
          nodeId: {
            bsonType: 'string',
            minLength: 2,
            maxLength: 64,
            pattern: KEBAB_ID_PATTERN,
          },
          topicId: {
            bsonType: 'string',
            minLength: 2,
            maxLength: 80,
            pattern: KEBAB_ID_PATTERN,
          },
          requirement: { enum: ['required', 'recommended', 'optional'] },
          displayOrder: { bsonType: 'int', minimum: 1 },
          x: { bsonType: ['int', 'double', 'null'] },
          y: { bsonType: ['int', 'double', 'null'] },
          groupLabel: { bsonType: ['string', 'null'], maxLength: 80 },
        },
      },
    },
    edges: {
      bsonType: 'array',
      items: {
        bsonType: 'object',
        required: ['fromNodeId', 'toNodeId'],
        additionalProperties: false,
        properties: {
          fromNodeId: {
            bsonType: 'string',
            minLength: 2,
            maxLength: 64,
            pattern: KEBAB_ID_PATTERN,
          },
          toNodeId: {
            bsonType: 'string',
            minLength: 2,
            maxLength: 64,
            pattern: KEBAB_ID_PATTERN,
          },
        },
      },
    },
    reviewedAt: { bsonType: ['date', 'null'] },
    createdAt: { bsonType: 'date' },
    updatedAt: { bsonType: 'date' },
  },
};

/**
 * Idempotently configure roadmaps schema validation and indexes.
 * careers.publishedRoadmapId is the single publication authority; reviewedAt marks reviewed snapshots.
 */
export async function ensureRoadmapsCollection(db) {
  const existing = await db.listCollections({ name: ROADMAPS_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(ROADMAPS_COLLECTION, {
      validator: { $jsonSchema: ROADMAPS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: ROADMAPS_COLLECTION,
      validator: { $jsonSchema: ROADMAPS_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  const col = db.collection(ROADMAPS_COLLECTION);
  await col.createIndex(
    { careerId: 1, version: 1 },
    { unique: true, name: 'uniq_roadmaps_career_version' },
  );
  await col.createIndex(
    { 'nodes.topicId': 1 },
    { name: 'idx_roadmaps_nodes_topic' },
  );
}

export function createRoadmapRepository(db) {
  const roadmaps = db.collection(ROADMAPS_COLLECTION);

  return {
    async findByCareerAndVersion(careerId, version) {
      return roadmaps.findOne({ careerId, version });
    },

    async findById(roadmapId) {
      return roadmaps.findOne({ _id: roadmapId });
    },

    async listByCareerId(careerId) {
      return roadmaps.find({ careerId }).sort({ version: 1 }).toArray();
    },

    async insertDraft({ careerId, version, nodes, edges, now = new Date() }) {
      const doc = {
        careerId,
        version,
        nodes,
        edges,
        reviewedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const result = await roadmaps.insertOne(doc);
      return { ...doc, _id: result.insertedId };
    },

    async updateDraft({ careerId, version, nodes, edges, now = new Date() }) {
      return roadmaps.findOneAndUpdate(
        { careerId, version, reviewedAt: null },
        {
          $set: {
            nodes,
            edges,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' },
      );
    },
  };
}
