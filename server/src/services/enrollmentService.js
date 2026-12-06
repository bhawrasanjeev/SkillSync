import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import { evaluateCareersCatalog } from './publicationEligibilityService.js';
import { calculateRoadmapProgress } from './progressService.js';

const OBJECT_ID_HEX_PATTERN = /^[0-9a-fA-F]{24}$/;

function parseObjectId(rawId, label) {
  if (typeof rawId !== 'string' || !OBJECT_ID_HEX_PATTERN.test(rawId)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${label}`);
  }
  return new ObjectId(rawId);
}

/**
 * Business service for authenticated student career enrollment management.
 */
export function createEnrollmentService({
  enrollmentRepo,
  discoveryRepo,
  topicProgressRepo = null,
  getNow = () => new Date(),
}) {
  async function readCompletedTopicIds(userObjectId) {
    if (!topicProgressRepo) {
      return [];
    }
    return topicProgressRepo.listCompletedTopicIdsByUserId(userObjectId);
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

      const evaluations = await evaluateCareersCatalog({
        careers: careerDocs,
        categoriesById,
        discoveryRepo,
        now: getNow(),
      });
      const evaluationByCareerId = new Map(
        evaluations.map((item) => [String(item.career._id), item]),
      );

      const items = enrollments.map((enrollment) => {
        const careerKey = String(enrollment.careerId);
        const careerDoc = careersById.get(careerKey) || null;
        const categoryDoc = careerDoc ? categoriesById.get(String(careerDoc.categoryId)) || null : null;
        const evaluation = evaluationByCareerId.get(careerKey);

        if (evaluation?.eligible) {
          const { progress, continueLearning } = calculateRoadmapProgress({
            nodes: evaluation.roadmap.nodes,
            completedTopicIds: completedSet,
            topicsById: evaluation.topicsById,
            careerSlug: evaluation.career.slug,
          });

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
            progress,
            continueLearning,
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
        };
      });

      return { enrollments: items };
    },

    async enrollStudentInCareer({ userId, careerId }) {
      const userObjectId = parseObjectId(String(userId), 'user ID');
      const careerObjectId = parseObjectId(careerId, 'career ID');

      const career = await discoveryRepo.findCareerById(careerObjectId);
      if (!career) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      const category = await discoveryRepo.findCategoryById(career.categoryId);
      if (!category) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      const categoriesById = new Map([[String(category._id), category]]);
      const [[evaluation], completedTopicIds] = await Promise.all([
        evaluateCareersCatalog({
          careers: [career],
          categoriesById,
          discoveryRepo,
          now: getNow(),
        }),
        readCompletedTopicIds(userObjectId),
      ]);

      if (!evaluation?.eligible) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      const saved = await enrollmentRepo.activateEnrollment({
        userId: userObjectId,
        careerId: career._id,
        now: getNow(),
      });

      const { progress, continueLearning } = calculateRoadmapProgress({
        nodes: evaluation.roadmap.nodes,
        completedTopicIds,
        topicsById: evaluation.topicsById,
        careerSlug: career.slug,
      });

      return {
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
