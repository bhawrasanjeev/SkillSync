import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import {
  evaluateCareersCatalog,
  resolveEligibleTopicVideoPreviews,
} from './publicationEligibilityService.js';
import { calculateRoadmapProgress } from './progressService.js';

const OBJECT_ID_HEX_PATTERN = /^[0-9a-fA-F]{24}$/;

function parseObjectId(rawId, label) {
  if (typeof rawId !== 'string' || !OBJECT_ID_HEX_PATTERN.test(rawId)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${label}`);
  }
  return new ObjectId(rawId);
}

function parseEnrollOptions(body) {
  if (body === undefined || body === null) {
    return { replaceExisting: false };
  }
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Enrollment options must be a JSON object');
  }
  const keys = Object.keys(body);
  for (const key of keys) {
    if (key !== 'replaceExisting') {
      throw new AppError(400, 'VALIDATION_ERROR', `Unexpected enrollment field: ${key}`);
    }
  }
  if (body.replaceExisting !== undefined && typeof body.replaceExisting !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', 'replaceExisting must be a boolean');
  }
  return { replaceExisting: Boolean(body.replaceExisting) };
}

/**
 * Business service for authenticated student career enrollment management (1 active course at a time).
 */
export function createEnrollmentService({
  enrollmentRepo,
  discoveryRepo,
  topicProgressRepo = null,
  resourceRepo = null,
  getNow = () => new Date(),
}) {
  async function readCompletedTopicIds(userObjectId) {
    if (!topicProgressRepo) {
      return [];
    }
    return topicProgressRepo.listCompletedTopicIdsByUserId(userObjectId);
  }

  async function buildConflictError(otherEnrollment) {
    const otherCareer = otherEnrollment?.careerId
      ? await discoveryRepo.findCareerById(otherEnrollment.careerId)
      : null;

    return new AppError(
      409,
      'ACTIVE_ENROLLMENT_CONFLICT',
      `You are already enrolled in "${otherCareer?.title || 'another career path'}". Confirm switching to replace your active course.`,
      {
        activeCareer: {
          careerId: otherEnrollment?.careerId ? String(otherEnrollment.careerId) : null,
          slug: otherCareer?.slug || null,
          title: otherCareer?.title || 'Unavailable career path',
        },
      },
    );
  }

  return {
    async listStudentEnrollments(userId) {
      const userObjectId = parseObjectId(String(userId), 'user ID');
      const enrollments = await enrollmentRepo.listActiveByUserId(userObjectId);

      if (enrollments.length === 0) {
        return { enrollments: [] };
      }

      const careerIds = enrollments.map((item) => item.careerId);
      const [careerDocs, categories, completedTopicIds] = await Promise.all([
        discoveryRepo.findCareersByIds(careerIds),
        discoveryRepo.listCategories(),
        readCompletedTopicIds(userObjectId),
      ]);
      const careersById = new Map(careerDocs.map((c) => [String(c._id), c]));
      const categoriesById = new Map(categories.map((cat) => [String(cat._id), cat]));
      const completedSet = new Set(completedTopicIds);

      const now = getNow();
      const evaluations = await evaluateCareersCatalog({
        careers: careerDocs,
        categoriesById,
        discoveryRepo,
        now,
      });
      const evaluationByCareerId = new Map(
        evaluations.map((item) => [String(item.career._id), item]),
      );

      const computedByCareerId = new Map();
      const previewTopicIds = [];
      for (const evaluation of evaluations) {
        if (!evaluation?.eligible) {
          continue;
        }
        const computed = calculateRoadmapProgress({
          nodes: evaluation.roadmap.nodes,
          completedTopicIds: completedSet,
          topicsById: evaluation.topicsById,
          careerSlug: evaluation.career.slug,
        });
        const sortedNodes = [...(evaluation.roadmap.nodes || [])].sort(
          (a, b) => a.displayOrder - b.displayOrder,
        );
        const fallbackTopicId = sortedNodes[sortedNodes.length - 1]?.topicId || null;
        const videoTopicId =
          computed.continueLearning?.type === 'topic' && computed.continueLearning.topicId
            ? computed.continueLearning.topicId
            : fallbackTopicId;

        if (videoTopicId) {
          previewTopicIds.push(videoTopicId);
        }
        computedByCareerId.set(String(evaluation.career._id), {
          ...computed,
          videoTopicId,
        });
      }

      const videoPreviewByTopicId = await resolveEligibleTopicVideoPreviews({
        resourceRepo,
        topicIds: previewTopicIds,
        now,
      });

      const items = enrollments.map((enrollment) => {
        const careerKey = String(enrollment.careerId);
        const careerDoc = careersById.get(careerKey) || null;
        const categoryDoc = careerDoc ? categoriesById.get(String(careerDoc.categoryId)) || null : null;
        const evaluation = evaluationByCareerId.get(careerKey);

        if (evaluation?.eligible) {
          const computed = computedByCareerId.get(careerKey);
          return {
            id: String(enrollment._id),
            careerId: careerKey,
            slug: evaluation.career.slug,
            title: evaluation.career.title,
            category: {
              slug: evaluation.category.slug,
              name: evaluation.category.name,
            },
            available: true,
            enrolledAt: enrollment.enrolledAt.toISOString(),
            requiredTopicCount: evaluation.requiredTopicCount,
            estimatedMinutes: evaluation.totalMinutes,
            estimatedHours: evaluation.estimatedHours,
            progress: computed.progress,
            continueLearning: computed.continueLearning,
            upNextVideo: computed.videoTopicId
              ? videoPreviewByTopicId.get(computed.videoTopicId) || null
              : null,
          };
        }

        // Preserve enrollment management cleanly without exposing unavailable learning or progress details
        return {
          id: String(enrollment._id),
          careerId: careerKey,
          slug: careerDoc?.slug || null,
          title: careerDoc?.title || 'Unavailable career path',
          category: categoryDoc ? { slug: categoryDoc.slug, name: categoryDoc.name } : null,
          available: false,
          enrolledAt: enrollment.enrolledAt.toISOString(),
          requiredTopicCount: null,
          estimatedMinutes: null,
          estimatedHours: null,
          progress: null,
          continueLearning: null,
          upNextVideo: null,
        };
      });

      return { enrollments: items };
    },

    async enrollStudentInCareer({ userId, careerId, body }) {
      const userObjectId = parseObjectId(String(userId), 'user ID');
      const careerObjectId = parseObjectId(careerId, 'career ID');
      const { replaceExisting } = parseEnrollOptions(body);
      const now = getNow();

      const career = await discoveryRepo.findCareerById(careerObjectId);
      if (!career) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      const category = await discoveryRepo.findCategoryById(career.categoryId);
      if (!category) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      const categoriesById = new Map([[String(category._id), category]]);
      const [[evaluation], completedTopicIds, activeList] = await Promise.all([
        evaluateCareersCatalog({
          careers: [career],
          categoriesById,
          discoveryRepo,
          now,
        }),
        readCompletedTopicIds(userObjectId),
        enrollmentRepo.listActiveByUserId(userObjectId),
      ]);

      if (!evaluation?.eligible) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      const otherActive = activeList.find((item) => !item.careerId.equals(career._id)) || null;
      if (otherActive && !replaceExisting) {
        throw await buildConflictError(otherActive);
      }

      let switchedFromCareer = null;
      if (otherActive && replaceExisting) {
        const prevCareer = await discoveryRepo.findCareerById(otherActive.careerId);
        switchedFromCareer = {
          careerId: String(otherActive.careerId),
          slug: prevCareer?.slug || null,
          title: prevCareer?.title || 'Unavailable career path',
        };
        await enrollmentRepo.deactivateOtherActiveEnrollments({
          userId: userObjectId,
          exceptCareerId: career._id,
          now,
        });
      }

      let saved;
      try {
        saved = await enrollmentRepo.activateEnrollment({
          userId: userObjectId,
          careerId: career._id,
          now,
        });
      } catch (err) {
        if (err?.code === 'ACTIVE_ENROLLMENT_CONFLICT') {
          if (!replaceExisting) {
            throw await buildConflictError(err.activeEnrollment);
          }
          await enrollmentRepo.deactivateOtherActiveEnrollments({
            userId: userObjectId,
            exceptCareerId: career._id,
            now,
          });
          saved = await enrollmentRepo.activateEnrollment({
            userId: userObjectId,
            careerId: career._id,
            now,
          });
        } else {
          throw err;
        }
      }

      const { progress, continueLearning } = calculateRoadmapProgress({
        nodes: evaluation.roadmap.nodes,
        completedTopicIds,
        topicsById: evaluation.topicsById,
        careerSlug: career.slug,
      });

      return {
        switchedFromCareer,
        enrollment: {
          id: String(saved._id),
          careerId: String(saved.careerId),
          slug: career.slug,
          title: career.title,
          category: {
            slug: category.slug,
            name: category.name,
          },
          active: saved.active,
          available: true,
          enrolledAt: saved.enrolledAt.toISOString(),
          updatedAt: saved.updatedAt.toISOString(),
          requiredTopicCount: evaluation.requiredTopicCount,
          estimatedMinutes: evaluation.totalMinutes,
          estimatedHours: evaluation.estimatedHours,
          progress,
          continueLearning,
        },
      };
    },

    async unenrollStudentFromCareer({ userId, careerId }) {
      const userObjectId = parseObjectId(String(userId), 'user ID');
      const careerObjectId = parseObjectId(careerId, 'career ID');

      await enrollmentRepo.deactivateEnrollment({
        userId: userObjectId,
        careerId: careerObjectId,
        now: getNow(),
      });
    },
  };
}
