import { AppError } from '../middleware/errorHandler.js';
import { CAREERS_COLLECTION } from '../models/careerModel.js';
import { CATEGORIES_COLLECTION } from '../models/categoryModel.js';
import { ROADMAPS_COLLECTION } from '../models/roadmapModel.js';
import { TOPICS_COLLECTION } from '../models/topicModel.js';
import { createDiscoveryRepository } from '../repositories/discoveryRepository.js';
import { validateRoadmapGraph } from '../validators/roadmapGraphValidator.js';
import {
  collectEligibleCoveredTopicIds,
  evaluateCareerEligibility,
} from './publicationEligibilityService.js';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validateSlug(careerSlug) {
  if (
    typeof careerSlug !== 'string' ||
    careerSlug.length < 2 ||
    careerSlug.length > 80 ||
    !SLUG_REGEX.test(careerSlug)
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid career slug');
  }
  return careerSlug;
}

function validateVersion(version) {
  if (!Number.isInteger(version) || version < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Roadmap version must be a positive integer');
  }
  return version;
}

function assertValidCareerOnboarding(career) {
  const onboarding = career?.onboarding;
  const hasPrereqs =
    Array.isArray(onboarding?.prerequisites) &&
    onboarding.prerequisites.length >= 1 &&
    onboarding.prerequisites.every((item) => typeof item === 'string' && item.trim().length >= 2);
  const hasTools =
    Array.isArray(onboarding?.requiredTools) &&
    onboarding.requiredTools.length >= 1 &&
    onboarding.requiredTools.every((item) => typeof item === 'string' && item.trim().length >= 2);
  const hasGuide =
    typeof onboarding?.howToFollow === 'string' && onboarding.howToFollow.trim().length >= 10;

  if (!hasPrereqs || !hasTools || !hasGuide) {
    throw new AppError(
      400,
      'INVALID_ONBOARDING',
      'Career onboarding metadata (prerequisites, requiredTools, howToFollow) is incomplete',
    );
  }
}

/**
 * Operator service for explicit roadmap version review, fail-closed publication selection,
 * and manual unpublication via careers.publishedRoadmapId (never via student-facing endpoints
 * or automatic draft publishing). Preserves enrollments, topicProgress, and reviewed graphs.
 */
export function createRoadmapOperatorService({ db, getNow = () => new Date() }) {
  const careers = db.collection(CAREERS_COLLECTION);
  const categories = db.collection(CATEGORIES_COLLECTION);
  const roadmaps = db.collection(ROADMAPS_COLLECTION);
  const topics = db.collection(TOPICS_COLLECTION);
  const discoveryRepo = createDiscoveryRepository(db);

  return {
    async reviewRoadmapVersion({ careerSlug: rawSlug, version: rawVersion, now = getNow() }) {
      const careerSlug = validateSlug(rawSlug);
      const version = validateVersion(rawVersion);

      const career = await careers.findOne({ slug: careerSlug });
      if (!career) {
        throw new AppError(404, 'CAREER_NOT_FOUND', `Career "${careerSlug}" not found`);
      }

      const category = await categories.findOne({ _id: career.categoryId });
      if (!category) {
        throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Parent category not found for career');
      }

      assertValidCareerOnboarding(career);

      const roadmap = await roadmaps.findOne({ careerId: career._id, version });
      if (!roadmap) {
        throw new AppError(
          404,
          'ROADMAP_NOT_FOUND',
          `Roadmap version v${version} for career "${careerSlug}" not found`,
        );
      }

      if (String(roadmap.careerId) !== String(career._id)) {
        throw new AppError(
          400,
          'ROADMAP_OWNERSHIP_MISMATCH',
          'Roadmap document does not belong to target career',
        );
      }

      const topicDocs = await topics.find({}).toArray();
      const topicsById = new Map(topicDocs.map((topic) => [topic._id, topic]));

      const validation = validateRoadmapGraph({
        nodes: roadmap.nodes,
        edges: roadmap.edges,
        topicsById,
        expectedRequiredTopicIds: null,
        requireCapstoneReachability: true,
      });

      const reviewedAt = roadmap.reviewedAt instanceof Date ? roadmap.reviewedAt : now;
      await roadmaps.updateOne(
        { _id: roadmap._id },
        {
          $set: {
            reviewedAt,
            updatedAt: now,
          },
        },
      );

      return {
        careerSlug,
        careerId: String(career._id),
        roadmapId: String(roadmap._id),
        version,
        reviewedAt,
        requiredTopicCount: validation.requiredTopicCount,
        totalRequiredMinutes: validation.totalRequiredMinutes,
        estimatedHours: validation.estimatedHours,
      };
    },

    async publishReviewedRoadmap({ careerSlug: rawSlug, version: rawVersion, now = getNow() }) {
      const careerSlug = validateSlug(rawSlug);
      const version = validateVersion(rawVersion);

      const career = await careers.findOne({ slug: careerSlug });
      if (!career) {
        throw new AppError(404, 'CAREER_NOT_FOUND', `Career "${careerSlug}" not found`);
      }

      const category = await categories.findOne({ _id: career.categoryId });
      if (!category) {
        throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Parent category not found for career');
      }

      assertValidCareerOnboarding(career);

      const roadmap = await roadmaps.findOne({ careerId: career._id, version });
      if (!roadmap) {
        throw new AppError(
          404,
          'ROADMAP_NOT_FOUND',
          `Roadmap version v${version} for career "${careerSlug}" not found`,
        );
      }

      const referencedTopicIds = (roadmap.nodes || [])
        .map((n) => n?.topicId)
        .filter((id) => typeof id === 'string' && id.length > 0);

      const [topicDocs, resourceDocs] = await Promise.all([
        discoveryRepo.findTopicsByIds(referencedTopicIds),
        discoveryRepo.findAllDiagnosticResourcesByTopicIds(referencedTopicIds),
      ]);

      const topicsById = new Map(topicDocs.map((t) => [t._id, t]));
      const coveredTopicIds = collectEligibleCoveredTopicIds(resourceDocs, now);
      const resourcesByTopicId = new Map();
      for (const res of resourceDocs) {
        if (!resourcesByTopicId.has(res.topicId)) {
          resourcesByTopicId.set(res.topicId, []);
        }
        resourcesByTopicId.get(res.topicId).push(res);
      }

      const candidateCareer = {
        ...career,
        publishedRoadmapId: roadmap._id,
      };

      const evaluation = evaluateCareerEligibility({
        career: candidateCareer,
        category,
        roadmap,
        topicsById,
        coveredTopicIds,
        resourcesByTopicId,
        now,
      });

      if (!evaluation.eligible) {
        const detailMessages = (evaluation.diagnostics || []).map((d) => `${d.code}: ${d.message}`);
        throw new AppError(
          400,
          'PUBLICATION_INELIGIBLE',
          `Cannot publish "${careerSlug}" v${version}: ${detailMessages.join('; ') || evaluation.reason}`,
          { reason: evaluation.reason, diagnostics: evaluation.diagnostics },
        );
      }

      await careers.updateOne(
        { _id: career._id },
        {
          $set: {
            publishedRoadmapId: roadmap._id,
            updatedAt: now,
          },
        },
      );

      return {
        careerSlug,
        careerId: String(career._id),
        publishedRoadmapId: String(roadmap._id),
        version,
        requiredTopicCount: evaluation.requiredTopicCount,
        estimatedHours: evaluation.estimatedHours,
      };
    },

    async unpublishCareer({ careerSlug: rawSlug, now = getNow() }) {
      const careerSlug = validateSlug(rawSlug);
      const career = await careers.findOne({ slug: careerSlug });
      if (!career) {
        throw new AppError(404, 'CAREER_NOT_FOUND', `Career "${careerSlug}" not found`);
      }

      await careers.updateOne(
        { _id: career._id },
        {
          $set: {
            publishedRoadmapId: null,
            updatedAt: now,
          },
        },
      );

      return {
        careerSlug,
        careerId: String(career._id),
        publishedRoadmapId: null,
      };
    },
  };
}
