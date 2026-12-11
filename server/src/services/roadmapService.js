import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import {
  evaluateCareersCatalog,
  resolveEligibleTopicVideoPreviews,
} from './publicationEligibilityService.js';
import {
  calculateRoadmapProgress,
  getAuthorizedTopicIdsForStudent,
} from './progressService.js';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const OBJECT_ID_HEX_PATTERN = /^[0-9a-fA-F]{24}$/;

function validateSlug(rawSlug) {
  if (
    typeof rawSlug !== 'string' ||
    rawSlug.length < 2 ||
    rawSlug.length > 80 ||
    !SLUG_PATTERN.test(rawSlug)
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid career slug');
  }
  return rawSlug;
}

function parseUserId(rawUserId) {
  const str = String(rawUserId);
  if (!OBJECT_ID_HEX_PATTERN.test(str)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user ID');
  }
  return new ObjectId(str);
}

/**
 * Student-facing roadmap retrieval service combining fail-closed eligibility,
 * student progress, and per-node authorization derived from all active eligible enrollments.
 */
export function createRoadmapService({
  discoveryRepo,
  enrollmentRepo,
  topicProgressRepo,
  resourceRepo = null,
  getNow = () => new Date(),
}) {
  return {
    async getStudentRoadmap({ careerSlug: rawSlug, userId }) {
      const slug = validateSlug(rawSlug);
      const userObjectId = parseUserId(userId);
      const now = getNow();

      const career = await discoveryRepo.findCareerBySlug(slug);
      if (!career) {
        throw new AppError(404, 'NOT_FOUND', 'Roadmap not found');
      }

      const category = await discoveryRepo.findCategoryById(career.categoryId);
      if (!category) {
        throw new AppError(404, 'NOT_FOUND', 'Roadmap not found');
      }

      const [evaluation] = await evaluateCareersCatalog({
        careers: [career],
        categoriesById: new Map([[String(category._id), category]]),
        discoveryRepo,
        now,
      });

      if (!evaluation?.eligible) {
        throw new AppError(404, 'NOT_FOUND', 'Roadmap not found');
      }

      const [authScope, completedTopicIds] = await Promise.all([
        getAuthorizedTopicIdsForStudent({
          userObjectId,
          enrollmentRepo,
          discoveryRepo,
          now,
        }),
        topicProgressRepo.listCompletedTopicIdsByUserId(userObjectId),
      ]);

      const completedSet = new Set(completedTopicIds);
      const isEnrolled = authScope.activeEligibleCareerIds.has(String(career._id));
      const { roadmap, topicsById } = evaluation;

      const videoPreviewByTopicId = await resolveEligibleTopicVideoPreviews({
        resourceRepo,
        topicIds: [...new Set(roadmap.nodes.map((node) => node.topicId))],
        now,
      });

      const sortedNodes = [...roadmap.nodes]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((node) => {
          const topic = topicsById.get(node.topicId);
          return {
            nodeId: node.nodeId,
            topicId: node.topicId,
            title: topic.title,
            description: topic.description || '',
            level: topic.level,
            estimatedMinutes: topic.estimatedMinutes,
            displayOrder: node.displayOrder,
            requirement: node.requirement,
            groupLabel: node.groupLabel ?? null,
            x: node.x ?? null,
            y: node.y ?? null,
            videoPreview: videoPreviewByTopicId.get(node.topicId) || null,
            completed: completedSet.has(node.topicId),
            canMutateProgress: isEnrolled || authScope.authorizedTopicIds.has(node.topicId),
          };
        });

      const edges = (roadmap.edges || []).map((edge) => ({
        fromNodeId: edge.fromNodeId,
        toNodeId: edge.toNodeId,
      }));

      const { progress, continueLearning } = calculateRoadmapProgress({
        nodes: roadmap.nodes,
        completedTopicIds: completedSet,
        topicsById,
        careerSlug: career.slug,
      });

      return {
        career: {
          id: String(career._id),
          slug: career.slug,
          title: career.title,
          description: career.description,
          category: {
            slug: category.slug,
            name: category.name,
          },
          requiredTopicCount: evaluation.requiredTopicCount,
          estimatedMinutes: evaluation.totalMinutes,
          estimatedHours: evaluation.estimatedHours,
          onboarding: {
            prerequisites: career.onboarding?.prerequisites || [],
            requiredTools: career.onboarding?.requiredTools || [],
            howToFollow: career.onboarding?.howToFollow || '',
          },
        },
        roadmap: {
          version: roadmap.version,
          nodes: sortedNodes,
          edges,
        },
        enrollment: {
          enrolled: isEnrolled,
          canMutateProgress: isEnrolled,
        },
        progress,
        continueLearning,
      };
    },
  };
}
