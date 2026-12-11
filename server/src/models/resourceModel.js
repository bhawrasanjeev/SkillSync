import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import { TOPICS_COLLECTION } from './topicModel.js';

export const RESOURCES_COLLECTION = 'resources';
export const CANONICAL_TOPIC_ID_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const RESOURCE_TYPES = Object.freeze(['video', 'note', 'link', 'pdf', 'image']);
export const RESOURCE_LANGUAGES = Object.freeze(['en', 'hi']);

export const PDF_MAX_BYTES = 10_000_000;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PDF_MIME_TYPES = Object.freeze(['application/pdf']);
export const IMAGE_MIME_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
export const CLOUDINARY_RESOURCE_TYPES = Object.freeze(['image', 'raw']);
export const CLOUDINARY_DELIVERY_TYPES = Object.freeze(['authenticated']);
export const CLOUDINARY_ALLOWED_FORMATS = Object.freeze(['pdf', 'jpg', 'jpeg', 'png', 'webp']);

export const RESOURCES_JSON_SCHEMA = {
  bsonType: 'object',
  required: [
    'topicId',
    'type',
    'title',
    'language',
    'isFree',
    'published',
    'verifiedAt',
    'contentRevision',
    'sortOrder',
    'createdAt',
    'updatedAt',
  ],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    topicId: {
      bsonType: 'string',
      minLength: 2,
      maxLength: 80,
      pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    },
    type: { enum: ['video', 'note', 'link', 'pdf', 'image'] },
    title: { bsonType: 'string', minLength: 2, maxLength: 160 },
    description: { bsonType: ['string', 'null'], maxLength: 1000 },
    language: { enum: ['en', 'hi'] },
    isFree: { bsonType: 'bool' },
    published: { bsonType: 'bool' },
    verifiedAt: { bsonType: ['date', 'null'] },
    contentRevision: { bsonType: 'int', minimum: 1 },
    metadataExpiresAt: { bsonType: ['date', 'null'] },
    sortOrder: { bsonType: 'int', minimum: 0, maximum: 10000 },
    video: {
      bsonType: 'object',
      required: [
        'videoId',
        'originalUrl',
        'thumbnailUrl',
        'channelName',
        'durationIso',
        'durationSeconds',
        'embeddable',
        'metadataFetchedAt',
      ],
      additionalProperties: false,
      properties: {
        videoId: { bsonType: 'string', pattern: '^[A-Za-z0-9_-]{11}$' },
        originalUrl: { bsonType: 'string', minLength: 10, maxLength: 2048, pattern: '^https?://' },
        thumbnailUrl: { bsonType: ['string', 'null'], maxLength: 2048 },
        channelName: { bsonType: ['string', 'null'], maxLength: 200 },
        durationIso: { bsonType: ['string', 'null'], maxLength: 40 },
        durationSeconds: { bsonType: ['int', 'null'], minimum: 0 },
        embeddable: { bsonType: 'bool' },
        metadataFetchedAt: { bsonType: ['date', 'null'] },
      },
    },
    note: {
      bsonType: 'object',
      required: ['content'],
      additionalProperties: false,
      properties: {
        content: { bsonType: 'string', minLength: 1, maxLength: 20000 },
      },
    },
    link: {
      bsonType: 'object',
      required: ['url', 'providerName'],
      additionalProperties: false,
      properties: {
        url: { bsonType: 'string', minLength: 8, maxLength: 2048, pattern: '^https?://' },
        providerName: { bsonType: ['string', 'null'], maxLength: 120 },
      },
    },
    file: {
      bsonType: 'object',
      required: [
        'storageProvider',
        'assetId',
        'publicId',
        'resourceType',
        'deliveryType',
        'format',
        'originalName',
        'mimeType',
        'sizeBytes',
      ],
      additionalProperties: false,
      properties: {
        storageProvider: { enum: ['cloudinary'] },
        assetId: { bsonType: 'string', minLength: 1, maxLength: 128 },
        publicId: { bsonType: 'string', minLength: 3, maxLength: 300 },
        resourceType: { enum: ['image', 'raw'] },
        deliveryType: { enum: ['authenticated'] },
        format: { enum: ['pdf', 'jpg', 'jpeg', 'png', 'webp'] },
        originalName: { bsonType: 'string', minLength: 1, maxLength: 255 },
        mimeType: { enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] },
        sizeBytes: { bsonType: 'int', minimum: 1, maximum: PDF_MAX_BYTES },
      },
    },
    createdAt: { bsonType: 'date' },
    updatedAt: { bsonType: 'date' },
  },
  oneOf: [
    {
      properties: { type: { enum: ['video'] } },
      required: ['video'],
      not: { anyOf: [{ required: ['note'] }, { required: ['link'] }, { required: ['file'] }] },
    },
    {
      properties: { type: { enum: ['note'] } },
      required: ['note'],
      not: { anyOf: [{ required: ['video'] }, { required: ['link'] }, { required: ['file'] }] },
    },
    {
      properties: { type: { enum: ['link'] } },
      required: ['link'],
      not: { anyOf: [{ required: ['video'] }, { required: ['note'] }, { required: ['file'] }] },
    },
    {
      properties: {
        type: { enum: ['pdf'] },
        file: {
          bsonType: 'object',
          properties: {
            storageProvider: { enum: ['cloudinary'] },
            resourceType: { enum: ['raw'] },
            deliveryType: { enum: ['authenticated'] },
            format: { enum: ['pdf'] },
            mimeType: { enum: ['application/pdf'] },
            sizeBytes: { bsonType: 'int', minimum: 1, maximum: PDF_MAX_BYTES },
          },
        },
      },
      required: ['file'],
      not: { anyOf: [{ required: ['video'] }, { required: ['note'] }, { required: ['link'] }] },
    },
    {
      properties: {
        type: { enum: ['image'] },
        file: {
          bsonType: 'object',
          properties: {
            storageProvider: { enum: ['cloudinary'] },
            resourceType: { enum: ['image'] },
            deliveryType: { enum: ['authenticated'] },
            format: { enum: ['jpg', 'jpeg', 'png', 'webp'] },
            mimeType: { enum: ['image/jpeg', 'image/png', 'image/webp'] },
            sizeBytes: { bsonType: 'int', minimum: 1, maximum: IMAGE_MAX_BYTES },
          },
        },
      },
      required: ['file'],
      not: { anyOf: [{ required: ['video'] }, { required: ['note'] }, { required: ['link'] }] },
    },
  ],
};

/**
 * Idempotently configure native MongoDB validation and indexes for the resources collection.
 */
export async function ensureResourcesCollection(db) {
  const existing = await db.listCollections({ name: RESOURCES_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(RESOURCES_COLLECTION, {
      validator: { $jsonSchema: RESOURCES_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: RESOURCES_COLLECTION,
      validator: { $jsonSchema: RESOURCES_JSON_SCHEMA },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  const resources = db.collection(RESOURCES_COLLECTION);
  await Promise.all([
    resources.createIndex(
      { topicId: 1, published: 1, sortOrder: 1 },
      { name: 'idx_resources_topic_published_sort' },
    ),
    resources.createIndex(
      { topicId: 1, 'video.videoId': 1 },
      {
        unique: true,
        name: 'uniq_resources_topic_video_id',
        partialFilterExpression: {
          type: 'video',
          'video.videoId': { $exists: true, $type: 'string' },
        },
      },
    ),
  ]);
}

/**
 * Verify a canonical topic exists before associating resources with it.
 */
export async function assertCanonicalTopicExists(db, topicId) {
  const topic = await db.collection(TOPICS_COLLECTION).findOne(
    { _id: topicId },
    { projection: { _id: 1, title: 1, level: 1, estimatedMinutes: 1 } },
  );
  if (!topic) {
    throw new AppError(404, 'TOPIC_NOT_FOUND', `Canonical topic "${topicId}" does not exist`);
  }
  return topic;
}

/**
 * Create resource repository for admin read inventory and future verified resource writes.
 */
export function createResourceRepository(db) {
  const resources = db.collection(RESOURCES_COLLECTION);
  const topics = db.collection(TOPICS_COLLECTION);

  return {
    async assertTopicExists(topicId) {
      const topic = await topics.findOne(
        { _id: topicId },
        { projection: { _id: 1, title: 1, scopeSummary: 1, description: 1, level: 1, estimatedMinutes: 1 } },
      );
      if (!topic) {
        throw new AppError(404, 'TOPIC_NOT_FOUND', 'Canonical topic not found');
      }
      return topic;
    },

    async listByTopicId(topicId) {
      return resources
        .find({ topicId })
        .sort({ sortOrder: 1, createdAt: 1, _id: 1 })
        .toArray();
    },

    async listPublishedVideosByTopicIds(topicIds) {
      if (!Array.isArray(topicIds) || topicIds.length === 0) {
        return [];
      }
      return resources
        .find({
          topicId: { $in: topicIds },
          type: 'video',
          published: true,
          isFree: true,
        })
        .sort({ sortOrder: 1, createdAt: 1, _id: 1 })
        .toArray();
    },

    async listAllForSummary() {
      return resources
        .find(
          {},
          {
            projection: {
              _id: 1,
              topicId: 1,
              type: 1,
              language: 1,
              isFree: 1,
              published: 1,
              verifiedAt: 1,
              contentRevision: 1,
              metadataExpiresAt: 1,
              'video.embeddable': 1,
              'video.metadataFetchedAt': 1,
            },
          },
        )
        .toArray();
    },

    async findById(resourceId) {
      if (!(resourceId instanceof ObjectId)) {
        return null;
      }
      return resources.findOne({ _id: resourceId });
    },

    async create(doc) {
      try {
        const result = await resources.insertOne(doc);
        return { ...doc, _id: result.insertedId };
      } catch (err) {
        if (err?.code === 11000) {
          throw new AppError(
            409,
            'DUPLICATE_VIDEO',
            'This YouTube video is already registered under this canonical topic',
          );
        }
        throw err;
      }
    },

    async updateByIdIfRevisionMatches({
      resourceId,
      expectedContentRevision,
      expectedVideoId = undefined,
      expectedFile = undefined,
      update,
    }) {
      if (!(resourceId instanceof ObjectId)) {
        return null;
      }
      const filter = {
        _id: resourceId,
        contentRevision: expectedContentRevision,
      };
      if (typeof expectedVideoId === 'string') {
        filter['video.videoId'] = expectedVideoId;
      }
      if (expectedFile && typeof expectedFile === 'object') {
        if (typeof expectedFile.publicId === 'string') {
          filter['file.publicId'] = expectedFile.publicId;
        }
        if (typeof expectedFile.assetId === 'string') {
          filter['file.assetId'] = expectedFile.assetId;
        }
      }

      try {
        return await resources.findOneAndUpdate(filter, update, {
          returnDocument: 'after',
        });
      } catch (err) {
        if (err?.code === 11000) {
          throw new AppError(
            409,
            'DUPLICATE_VIDEO',
            'This YouTube video is already registered under this canonical topic',
          );
        }
        throw err;
      }
    },

    async findReferencedFileIdentifiers({ publicIds = [], assetIds = [] }) {
      const validPublicIds = publicIds.filter((id) => typeof id === 'string' && id.length > 0);
      const validAssetIds = assetIds.filter((id) => typeof id === 'string' && id.length > 0);
      if (validPublicIds.length === 0 && validAssetIds.length === 0) {
        return { referencedPublicIds: new Set(), referencedAssetIds: new Set() };
      }

      const docs = await resources
        .find(
          {
            $or: [
              ...(validPublicIds.length > 0 ? [{ 'file.publicId': { $in: validPublicIds } }] : []),
              ...(validAssetIds.length > 0 ? [{ 'file.assetId': { $in: validAssetIds } }] : []),
            ],
          },
          { projection: { _id: 0, 'file.publicId': 1, 'file.assetId': 1 } },
        )
        .toArray();

      return {
        referencedPublicIds: new Set(docs.map((d) => d.file?.publicId).filter(Boolean)),
        referencedAssetIds: new Set(docs.map((d) => d.file?.assetId).filter(Boolean)),
      };
    },

    async deleteById(resourceId) {
      if (!(resourceId instanceof ObjectId)) {
        return 0;
      }
      const result = await resources.deleteOne({ _id: resourceId });
      return result.deletedCount || 0;
    },

    async deleteByIdIfRevisionMatches({ resourceId, expectedContentRevision }) {
      if (!(resourceId instanceof ObjectId)) {
        return 0;
      }
      const result = await resources.deleteOne({
        _id: resourceId,
        contentRevision: expectedContentRevision,
      });
      return result.deletedCount || 0;
    },

    async listVideosNeedingMaintenance({ refreshBeforeCutoff, now = new Date(), limit = 50 }) {
      const safeLimit = Math.max(1, Math.min(200, Number.isInteger(limit) ? limit : 50));
      return resources
        .find({
          type: 'video',
          $or: [
            { 'video.metadataFetchedAt': { $lte: refreshBeforeCutoff } },
            { metadataExpiresAt: { $lte: now } },
          ],
        })
        .sort({ 'video.metadataFetchedAt': 1, _id: 1 })
        .limit(safeLimit)
        .toArray();
    },
  };
}
