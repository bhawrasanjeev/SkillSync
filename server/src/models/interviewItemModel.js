import crypto from 'node:crypto';
import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import { CAREERS_COLLECTION } from './careerModel.js';

export const INTERVIEW_ITEMS_COLLECTION = 'interviewItems';
export const INTERVIEW_ITEM_KINDS = Object.freeze(['mcq', 'qa']);

export const INTERVIEW_QUESTION_MIN_LEN = 5;
export const INTERVIEW_QUESTION_MAX_LEN = 1000;
export const INTERVIEW_OPTION_MIN_LEN = 1;
export const INTERVIEW_OPTION_MAX_LEN = 300;
export const INTERVIEW_MIN_OPTIONS = 2;
export const INTERVIEW_MAX_OPTIONS = 6;
export const INTERVIEW_ANSWER_MIN_LEN = 5;
export const INTERVIEW_ANSWER_MAX_LEN = 4000;
export const INTERVIEW_EXPLANATION_MAX_LEN = 2000;
export const INTERVIEW_SORT_ORDER_MIN = 0;
export const INTERVIEW_SORT_ORDER_MAX = 10000;

export const INTERVIEW_ITEMS_JSON_SCHEMA = {
  bsonType: 'object',
  required: [
    'careerId',
    'kind',
    'question',
    'explanation',
    'published',
    'sortOrder',
    'contentRevision',
    'createdAt',
    'updatedAt',
  ],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    careerId: { bsonType: 'objectId' },
    kind: { enum: ['mcq', 'qa'] },
    question: {
      bsonType: 'string',
      minLength: INTERVIEW_QUESTION_MIN_LEN,
      maxLength: INTERVIEW_QUESTION_MAX_LEN,
    },
    options: {
      bsonType: 'array',
      minItems: INTERVIEW_MIN_OPTIONS,
      maxItems: INTERVIEW_MAX_OPTIONS,
      uniqueItems: true,
      items: {
        bsonType: 'string',
        minLength: INTERVIEW_OPTION_MIN_LEN,
        maxLength: INTERVIEW_OPTION_MAX_LEN,
      },
    },
    correctOptionIndex: {
      bsonType: 'int',
      minimum: 0,
      maximum: INTERVIEW_MAX_OPTIONS - 1,
    },
    answer: {
      bsonType: 'string',
      minLength: INTERVIEW_ANSWER_MIN_LEN,
      maxLength: INTERVIEW_ANSWER_MAX_LEN,
    },
    explanation: {
      bsonType: ['string', 'null'],
      maxLength: INTERVIEW_EXPLANATION_MAX_LEN,
    },
    published: { bsonType: 'bool' },
    sortOrder: {
      bsonType: 'int',
      minimum: INTERVIEW_SORT_ORDER_MIN,
      maximum: INTERVIEW_SORT_ORDER_MAX,
    },
    contentRevision: {
      bsonType: 'int',
      minimum: 1,
    },
    createdAt: { bsonType: 'date' },
    updatedAt: { bsonType: 'date' },
  },
  oneOf: [
    {
      properties: { kind: { enum: ['mcq'] } },
      required: ['options', 'correctOptionIndex'],
      not: { required: ['answer'] },
    },
    {
      properties: { kind: { enum: ['qa'] } },
      required: ['answer'],
      not: { anyOf: [{ required: ['options'] }, { required: ['correctOptionIndex'] }] },
    },
  ],
};

/**
 * Deterministic comparator matching MongoDB list ordering (`sortOrder`, `createdAt`, `_id`).
 */
export function compareInterviewItems(a, b) {
  const sortDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  if (sortDiff !== 0) {
    return sortDiff;
  }
  const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
  const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (timeA !== timeB) {
    return timeA - timeB;
  }
  return String(a._id).localeCompare(String(b._id));
}

/**
 * Derive a deterministic aggregate `quizRevision` token representing the complete ordered set
 * of published MCQs for a career (using stable item IDs, per-item `contentRevision`, and `sortOrder`).
 *
 * Future 09B student grading protocol:
 * `GET /api/v1/careers/:slug/interview` returns this computed `quizRevision` alongside ordered
 * published MCQs (omitting `correctOptionIndex` and `explanation`). On submission,
 * `POST /api/v1/careers/:slug/interview/grade` recomputes `computeQuizRevision` from the
 * authoritative published MCQ snapshot used to grade and returns `409 QUIZ_REVISION_CONFLICT`
 * if the submitted `quizRevision` does not match (preventing stale quiz/index grading).
 */
export function computeQuizRevision(items = []) {
  const orderedPublishedMcqs = items
    .filter((item) => item && item.kind === 'mcq' && item.published === true)
    .sort(compareInterviewItems)
    .map((item) => [String(item._id), item.contentRevision, item.sortOrder]);

  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(orderedPublishedMcqs))
    .digest('hex');

  return `qr_${digest.slice(0, 24)}`;
}

/**
 * Combined collection validator adding cross-field bounds checking so MongoDB itself rejects
 * `correctOptionIndex >= options.length` even within the schema's static 0..5 range.
 */
export const INTERVIEW_ITEMS_COLLECTION_VALIDATOR = {
  $jsonSchema: INTERVIEW_ITEMS_JSON_SCHEMA,
  $expr: {
    $or: [
      { $ne: ['$kind', 'mcq'] },
      {
        $and: [
          { $eq: [{ $type: '$options' }, 'array'] },
          { $gte: ['$correctOptionIndex', 0] },
          { $lt: ['$correctOptionIndex', { $size: '$options' }] },
        ],
      },
    ],
  },
};

/**
 * Idempotently configure native MongoDB `$jsonSchema` + cross-field validation and index on `interviewItems`.
 */
export async function ensureInterviewItemsCollection(db) {
  const existing = await db.listCollections({ name: INTERVIEW_ITEMS_COLLECTION }).toArray();
  if (existing.length === 0) {
    await db.createCollection(INTERVIEW_ITEMS_COLLECTION, {
      validator: INTERVIEW_ITEMS_COLLECTION_VALIDATOR,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } else {
    await db.command({
      collMod: INTERVIEW_ITEMS_COLLECTION,
      validator: INTERVIEW_ITEMS_COLLECTION_VALIDATOR,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }

  const interviewItems = db.collection(INTERVIEW_ITEMS_COLLECTION);
  await interviewItems.createIndex(
    { careerId: 1, kind: 1, published: 1, sortOrder: 1, _id: 1 },
    { name: 'idx_interview_career_kind_pub_sort' },
  );
}

/**
 * Create a MongoDB repository for career-level interview items without storing attempt history.
 */
export function createInterviewItemRepository(db) {
  const interviewItems = db.collection(INTERVIEW_ITEMS_COLLECTION);
  const careers = db.collection(CAREERS_COLLECTION);

  return {
    async assertCareerExists(careerId) {
      if (!(careerId instanceof ObjectId)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid career identifier');
      }
      const career = await careers.findOne(
        { _id: careerId },
        {
          projection: {
            _id: 1,
            slug: 1,
            title: 1,
            categoryId: 1,
            publishedRoadmapId: 1,
          },
        },
      );
      if (!career) {
        throw new AppError(404, 'CAREER_NOT_FOUND', 'Career not found');
      }
      return career;
    },

    async findById(itemId) {
      if (!(itemId instanceof ObjectId)) {
        return null;
      }
      return interviewItems.findOne({ _id: itemId });
    },

    async listByCareerId(careerId) {
      if (!(careerId instanceof ObjectId)) {
        return [];
      }
      return interviewItems
        .find({ careerId })
        .sort({ sortOrder: 1, createdAt: 1, _id: 1 })
        .toArray();
    },

    async listPublishedByCareerId(careerId) {
      if (!(careerId instanceof ObjectId)) {
        return [];
      }
      return interviewItems
        .find({ careerId, published: true })
        .sort({ sortOrder: 1, createdAt: 1, _id: 1 })
        .toArray();
    },

    async listPublishedMcqsByCareerId(careerId) {
      if (!(careerId instanceof ObjectId)) {
        return [];
      }
      return interviewItems
        .find({ careerId, kind: 'mcq', published: true })
        .sort({ sortOrder: 1, createdAt: 1, _id: 1 })
        .toArray();
    },

    async create(doc) {
      const result = await interviewItems.insertOne(doc);
      return { ...doc, _id: result.insertedId };
    },

    async updateByIdIfRevisionMatches({
      itemId,
      expectedContentRevision,
      expectedKind = undefined,
      update,
    }) {
      if (!(itemId instanceof ObjectId)) {
        return null;
      }
      const filter = {
        _id: itemId,
        contentRevision: expectedContentRevision,
      };
      if (typeof expectedKind === 'string') {
        filter.kind = expectedKind;
      }
      return interviewItems.findOneAndUpdate(filter, update, {
        returnDocument: 'after',
      });
    },

    async deleteByIdIfRevisionMatches({ itemId, expectedContentRevision }) {
      if (!(itemId instanceof ObjectId)) {
        return 0;
      }
      const result = await interviewItems.deleteOne({
        _id: itemId,
        contentRevision: expectedContentRevision,
      });
      return result.deletedCount || 0;
    },
  };
}
