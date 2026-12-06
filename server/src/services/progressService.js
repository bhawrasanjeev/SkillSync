import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import { evaluateCareersCatalog } from './publicationEligibilityService.js';

const OBJECT_ID_HEX_PATTERN = /^[0-9a-fA-F]{24}$/;
const TOPIC_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseObjectId(rawId, label) {
  if (typeof rawId !== 'string' || !OBJECT_ID_HEX_PATTERN.test(rawId)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${label}`);
  }
  return new ObjectId(rawId);
}

function validateTopicId(rawTopicId) {
  if (
    typeof rawTopicId !== 'string' ||
    rawTopicId.length < 2 ||
    rawTopicId.length > 80 ||
    !TOPIC_ID_PATTERN.test(rawTopicId)
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid topic ID');
  }
  return rawTopicId;
}

/**
 * Round percentage consistently while never returning 100% until all required topics are complete.
 */
export function computeRequiredPercentage(completedRequired, totalRequired) {
  if (totalRequired <= 0 || completedRequired <= 0) {
    return 0;
  }
  if (completedRequired >= totalRequired) {
    return 100;
  }
  return Math.min(99, Math.round((completedRequired / totalRequired) * 100));
}

/**
 * Compute required-topic completion percentage and deterministic Continue Learning target.
 * Recommended and optional topics never contribute to progress percentage or Continue Learning.
 */
export function calculateRoadmapProgress({
  nodes,
  completedTopicIds,
  topicsById = null,
  careerSlug,
}) {
  const completedSet =
    completedTopicIds instanceof Set ? completedTopicIds : new Set(completedTopicIds || []);

  const sortedNodes = [...(nodes || [])].sort((a, b) => a.displayOrder - b.displayOrder);
  const requiredNodes = sortedNodes.filter((node) => node.requirement === 'required');

  const distinctRequiredTopicIds = [];
  const seenTopicIds = new Set();
  for (const node of requiredNodes) {
    if (!seenTopicIds.has(node.topicId)) {
      seenTopicIds.add(node.topicId);
      distinctRequiredTopicIds.push(node.topicId);
    }
  }

  let completedRequired = 0;
  for (const topicId of distinctRequiredTopicIds) {
    if (completedSet.has(topicId)) {
      completedRequired += 1;
    }
  }

  const totalRequired = distinctRequiredTopicIds.length;
  const percentage = computeRequiredPercentage(completedRequired, totalRequired);

  const nextIncompleteNode = requiredNodes.find((node) => !completedSet.has(node.topicId)) || null;
  const continueLearning = nextIncompleteNode
    ? {
        type: 'topic',
        careerSlug,
        nodeId: nextIncompleteNode.nodeId,
        topicId: nextIncompleteNode.topicId,
        title: topicsById?.get(nextIncompleteNode.topicId)?.title || nextIncompleteNode.topicId,
      }
    : {
        type: 'roadmap',
        careerSlug,
        nodeId: null,
        topicId: null,
        title: null,
      };

  return {
    progress: {
      completedRequired,
      totalRequired,
      percentage,
    },
    continueLearning,
  };
}

/**
 * Derive all active eligible enrolled career IDs and authorized canonical topic IDs for a student.
 */
export async function getAuthorizedTopicIdsForStudent({
  userObjectId,
  enrollmentRepo,
  discoveryRepo,
  now = new Date(),
}) {
  const activeEnrollments = await enrollmentRepo.listActiveByUserId(userObjectId);
  if (activeEnrollments.length === 0) {
    return {
      activeEligibleCareerIds: new Set(),
      authorizedTopicIds: new Set(),
    };
  }

  const careerIds = activeEnrollments.map((item) => item.careerId);
  const [careerDocs, categories] = await Promise.all([
    discoveryRepo.findCareersByIds(careerIds),
    discoveryRepo.listCategories(),
  ]);
  const categoriesById = new Map(categories.map((cat) => [String(cat._id), cat]));

  const evaluations = await evaluateCareersCatalog({
    careers: careerDocs,
    categoriesById,
    discoveryRepo,
    now,
  });

  const activeEligibleCareerIds = new Set();
  const authorizedTopicIds = new Set();
  for (const item of evaluations) {
    if (item.eligible === true && Array.isArray(item.roadmap?.nodes)) {
      activeEligibleCareerIds.add(String(item.career._id));
      for (const node of item.roadmap.nodes) {
        authorizedTopicIds.add(node.topicId);
      }
    }
  }

  return { activeEligibleCareerIds, authorizedTopicIds };
}

/**
 * Service managing canonical student topic completion mutations.
 */
export function createProgressService({
  topicProgressRepo,
  enrollmentRepo,
  discoveryRepo,
  getNow = () => new Date(),
}) {
  async function assertStudentCanMutateTopic({ userObjectId, topicId }) {
    const { authorizedTopicIds } = await getAuthorizedTopicIdsForStudent({
      userObjectId,
      enrollmentRepo,
      discoveryRepo,
      now: getNow(),
    });

    if (!authorizedTopicIds.has(topicId)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Enroll in an eligible career roadmap containing this topic before updating progress',
      );
    }
  }

  return {
    async markTopicCompleted({ userId, topicId: rawTopicId }) {
      const userObjectId = parseObjectId(String(userId), 'user ID');
      const topicId = validateTopicId(rawTopicId);

      const topicDocs = await discoveryRepo.findTopicsByIds([topicId]);
      if (topicDocs.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Topic not found');
      }

      await assertStudentCanMutateTopic({ userObjectId, topicId });

      const saved = await topicProgressRepo.markTopicCompleted({
        userId: userObjectId,
        topicId,
        now: getNow(),
      });

      return {
        progress: {
          topicId: saved.topicId,
          completed: true,
          completedAt: saved.completedAt.toISOString(),
        },
      };
    },

    async unmarkTopicCompleted({ userId, topicId: rawTopicId }) {
      const userObjectId = parseObjectId(String(userId), 'user ID');
      const topicId = validateTopicId(rawTopicId);

      const topicDocs = await discoveryRepo.findTopicsByIds([topicId]);
      if (topicDocs.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Topic not found');
      }

      await assertStudentCanMutateTopic({ userObjectId, topicId });

      await topicProgressRepo.unmarkTopicCompleted({
        userId: userObjectId,
        topicId,
      });
    },
  };
}
