import { AppError } from '../middleware/errorHandler.js';
import { computeQuizRevision } from '../models/interviewItemModel.js';
import {
  parseRequiredContentRevision,
  validateAdminInterviewCreateBody,
  validateAdminInterviewUpdateBody,
  validateInterviewObjectId,
} from '../validators/interviewValidator.js';

/**
 * Project an `interviewItems` MongoDB document into a clean admin API DTO.
 */
export function toAdminInterviewItemDto(doc) {
  const base = {
    id: String(doc._id),
    careerId: String(doc.careerId),
    kind: doc.kind,
    question: doc.question,
    explanation: doc.explanation ?? null,
    published: Boolean(doc.published),
    sortOrder: doc.sortOrder,
    contentRevision: doc.contentRevision,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };

  if (doc.kind === 'mcq') {
    return {
      ...base,
      options: Array.isArray(doc.options) ? doc.options : [],
      correctOptionIndex: doc.correctOptionIndex,
    };
  }

  return {
    ...base,
    answer: doc.answer,
  };
}

function buildInterviewSummary(items) {
  let publishedCount = 0;
  let mcqCount = 0;
  let publishedMcqCount = 0;
  let qaCount = 0;
  let publishedQaCount = 0;

  for (const item of items) {
    if (item.published) {
      publishedCount += 1;
    }
    if (item.kind === 'mcq') {
      mcqCount += 1;
      if (item.published) {
        publishedMcqCount += 1;
      }
    } else if (item.kind === 'qa') {
      qaCount += 1;
      if (item.published) {
        publishedQaCount += 1;
      }
    }
  }

  return {
    totalCount: items.length,
    publishedCount,
    mcqCount,
    publishedMcqCount,
    qaCount,
    publishedQaCount,
  };
}

/**
 * Admin interview content management service (MCQ and Q&A CRUD with optimistic item
 * `contentRevision` locks and deterministic published-MCQ aggregate `quizRevision`).
 * Never touches `enrollments`, `topicProgress`, or roadmap publication pointers.
 */
export function createAdminInterviewService({
  interviewItemRepo,
  getNow = () => new Date(),
}) {
  return {
    async listCareerInterview(rawCareerId) {
      const careerId = validateInterviewObjectId(rawCareerId, 'career identifier');
      const career = await interviewItemRepo.assertCareerExists(careerId);
      const items = await interviewItemRepo.listByCareerId(career._id);
      const quizRevision = computeQuizRevision(items);

      return {
        career: {
          id: String(career._id),
          slug: career.slug,
          title: career.title,
          published: Boolean(career.publishedRoadmapId),
        },
        quizRevision,
        summary: buildInterviewSummary(items),
        items: items.map(toAdminInterviewItemDto),
      };
    },

    async createInterviewItem(rawCareerId, body) {
      const careerId = validateInterviewObjectId(rawCareerId, 'career identifier');
      const career = await interviewItemRepo.assertCareerExists(careerId);
      const validated = validateAdminInterviewCreateBody(body);

      const now = getNow();
      const doc = {
        careerId: career._id,
        ...validated,
        published: false,
        contentRevision: 1,
        createdAt: now,
        updatedAt: now,
      };

      const created = await interviewItemRepo.create(doc);
      const publishedMcqs = await interviewItemRepo.listPublishedMcqsByCareerId(career._id);

      return {
        item: toAdminInterviewItemDto(created),
        quizRevision: computeQuizRevision(publishedMcqs),
      };
    },

    async updateInterviewItem(rawItemId, body) {
      const itemId = validateInterviewObjectId(rawItemId, 'interview item identifier');
      const existing = await interviewItemRepo.findById(itemId);
      if (!existing) {
        throw new AppError(404, 'INTERVIEW_ITEM_NOT_FOUND', 'Interview item not found');
      }

      const { expectedContentRevision, updates } = validateAdminInterviewUpdateBody(existing, body);
      const now = getNow();

      const updated = await interviewItemRepo.updateByIdIfRevisionMatches({
        itemId: existing._id,
        expectedContentRevision,
        expectedKind: existing.kind,
        update: {
          $set: {
            ...updates,
            updatedAt: now,
          },
          $inc: { contentRevision: 1 },
        },
      });

      if (!updated) {
        const stillExists = await interviewItemRepo.findById(existing._id);
        if (!stillExists) {
          throw new AppError(404, 'INTERVIEW_ITEM_NOT_FOUND', 'Interview item not found');
        }
        throw new AppError(
          409,
          'REVISION_CONFLICT',
          'Interview item has been modified by another request. Refresh and retry.',
        );
      }

      const publishedMcqs = await interviewItemRepo.listPublishedMcqsByCareerId(updated.careerId);

      return {
        item: toAdminInterviewItemDto(updated),
        quizRevision: computeQuizRevision(publishedMcqs),
      };
    },

    async deleteInterviewItem(rawItemId, rawContentRevision) {
      const itemId = validateInterviewObjectId(rawItemId, 'interview item identifier');
      const expectedContentRevision = parseRequiredContentRevision(rawContentRevision, {
        allowNumericString: true,
      });

      const existing = await interviewItemRepo.findById(itemId);
      if (!existing) {
        throw new AppError(404, 'INTERVIEW_ITEM_NOT_FOUND', 'Interview item not found');
      }

      const deletedCount = await interviewItemRepo.deleteByIdIfRevisionMatches({
        itemId: existing._id,
        expectedContentRevision,
      });

      if (deletedCount === 0) {
        const stillExists = await interviewItemRepo.findById(existing._id);
        if (!stillExists) {
          throw new AppError(404, 'INTERVIEW_ITEM_NOT_FOUND', 'Interview item not found');
        }
        throw new AppError(
          409,
          'REVISION_CONFLICT',
          'Interview item has been modified by another request. Refresh and retry.',
        );
      }
    },
  };
}
