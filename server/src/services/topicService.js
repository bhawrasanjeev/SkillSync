import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import {
  evaluateCareersCatalog,
  isResourceEligibleForPublication,
} from './publicationEligibilityService.js';
import { getAuthorizedTopicIdsForStudent } from './progressService.js';

const CANONICAL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const OBJECT_ID_HEX_PATTERN = /^[0-9a-fA-F]{24}$/;

function validateCanonicalTopicId(rawTopicId) {
  if (
    typeof rawTopicId !== 'string' ||
    rawTopicId.length < 2 ||
    rawTopicId.length > 80 ||
    !CANONICAL_ID_PATTERN.test(rawTopicId)
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid topic ID');
  }
  return rawTopicId;
}

function parseUserObjectId(rawUserId) {
  const str = String(rawUserId);
  if (!OBJECT_ID_HEX_PATTERN.test(str)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user ID');
  }
  return new ObjectId(str);
}

function isValidCareerSlugSyntax(rawSlug) {
  return (
    typeof rawSlug === 'string' &&
    rawSlug.length >= 2 &&
    rawSlug.length <= 80 &&
    CANONICAL_ID_PATTERN.test(rawSlug)
  );
}

function sortResourcesDeterministically(resourceDocs) {
  return [...(resourceDocs || [])].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) {
      return orderDiff;
    }
    const timeA = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
    const timeB = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    return String(a._id).localeCompare(String(b._id));
  });
}

/**
 * Project a verified, free, published resource cleanly for student responses without leaking
 * Cloudinary storage keys, signed URLs, provider credentials, internal revisions, or admin fields.
 */
export function toStudentResourceDto(resource) {
  const base = {
    id: String(resource._id),
    topicId: resource.topicId,
    type: resource.type,
    title: resource.title,
    description: resource.description ?? null,
    language: resource.language,
    sortOrder: resource.sortOrder ?? 0,
  };

  if (resource.type === 'video' && resource.video) {
    base.video = {
      videoId: resource.video.videoId,
      originalUrl: resource.video.originalUrl,
      embedUrl: `https://www.youtube-nocookie.com/embed/${resource.video.videoId}`,
      thumbnailUrl: resource.video.thumbnailUrl ?? null,
      channelName: resource.video.channelName ?? null,
      durationIso: resource.video.durationIso ?? null,
      durationSeconds: resource.video.durationSeconds ?? null,
    };
  } else if (resource.type === 'note' && resource.note) {
    base.note = {
      content: resource.note.content,
    };
  } else if (resource.type === 'link' && resource.link) {
    base.link = {
      url: resource.link.url,
      providerName: resource.link.providerName ?? null,
    };
  } else if ((resource.type === 'pdf' || resource.type === 'image') && resource.file) {
    base.file = {
      fileUrl: `/api/v1/resources/${encodeURIComponent(String(resource._id))}/file`,
      originalName: resource.file.originalName,
      mimeType: resource.file.mimeType,
      sizeBytes: resource.file.sizeBytes,
    };
  }

  return base;
}

/**
 * Student-facing canonical topic retrieval service enforcing fail-closed publication eligibility,
 * career-context validation with deterministic fallback, shared progress permissions, and hygiene projections.
 */
export function createTopicService({
  discoveryRepo,
  enrollmentRepo,
  topicProgressRepo,
  resourceRepo,
  getNow = () => new Date(),
}) {
  return {
    async getStudentTopic({ topicId: rawTopicId, careerSlug: rawCareerSlug, userId }) {
      const topicId = validateCanonicalTopicId(rawTopicId);
      const userObjectId = parseUserObjectId(userId);
      const now = getNow();

      const topicDocs = await discoveryRepo.findTopicsByIds([topicId]);
      if (!topicDocs || topicDocs.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Topic not found');
      }
      const topic = topicDocs[0];

      const [categories, allCareers, authScope, progressRecord, rawResources] = await Promise.all([
        discoveryRepo.listCategories(),
        discoveryRepo.listAllCareers(),
        getAuthorizedTopicIdsForStudent({
          userObjectId,
          enrollmentRepo,
          discoveryRepo,
          now,
        }),
        typeof topicProgressRepo.findByUserAndTopic === 'function'
          ? topicProgressRepo.findByUserAndTopic(userObjectId, topicId)
          : topicProgressRepo.listCompletedTopicIdsByUserId(userObjectId).then((ids) =>
              ids.includes(topicId) ? { topicId, completedAt: null } : null,
            ),
        resourceRepo.listByTopicId(topicId),
      ]);

      const categoriesById = new Map(categories.map((cat) => [String(cat._id), cat]));
      const evaluations = await evaluateCareersCatalog({
        careers: allCareers,
        categoriesById,
        discoveryRepo,
        now,
      });

      const eligibleCareerMatches = evaluations
        .filter(
          (evaluation) =>
            evaluation.eligible === true &&
            Array.isArray(evaluation.roadmap?.nodes) &&
            evaluation.roadmap.nodes.some((node) => node.topicId === topicId),
        )
        .sort((a, b) => {
          const orderDiff = (a.career.sortOrder ?? 0) - (b.career.sortOrder ?? 0);
          if (orderDiff !== 0) {
            return orderDiff;
          }
          return a.career.title.localeCompare(b.career.title);
        });

      // Topic must appear in at least one currently eligible published roadmap
      if (eligibleCareerMatches.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Topic not found');
      }

      const trimmedQueryCareer =
        typeof rawCareerSlug === 'string' ? rawCareerSlug.trim() : '';
      const hasRequestedCareer = trimmedQueryCareer.length > 0;

      let selectedEvaluation = null;
      let contextFallbackApplied = false;

      if (hasRequestedCareer && isValidCareerSlugSyntax(trimmedQueryCareer)) {
        selectedEvaluation =
          eligibleCareerMatches.find((item) => item.career.slug === trimmedQueryCareer) || null;
      }

      if (!selectedEvaluation) {
        if (hasRequestedCareer) {
          contextFallbackApplied = true;
        }
        // Prefer deterministic enrolled eligible career first; otherwise lowest sortOrder eligible career
        selectedEvaluation =
          eligibleCareerMatches.find((item) =>
            authScope.activeEligibleCareerIds.has(String(item.career._id)),
          ) || eligibleCareerMatches[0];
      }

      const sortedContextNodes = [...selectedEvaluation.roadmap.nodes].sort(
        (a, b) => a.displayOrder - b.displayOrder,
      );
      const currentNodeIndex = sortedContextNodes.findIndex((node) => node.topicId === topicId);
      const currentNode = currentNodeIndex >= 0 ? sortedContextNodes[currentNodeIndex] : null;
      const prevNode = currentNodeIndex > 0 ? sortedContextNodes[currentNodeIndex - 1] : null;
      const nextNode =
        currentNodeIndex >= 0 && currentNodeIndex < sortedContextNodes.length - 1
          ? sortedContextNodes[currentNodeIndex + 1]
          : null;

      const buildNavNode = (node) => {
        if (!node) return null;
        const meta = selectedEvaluation.topicsById?.get(node.topicId);
        return {
          topicId: node.topicId,
          nodeId: node.nodeId,
          title: meta?.title || node.topicId,
          requirement: node.requirement,
        };
      };

      const eligibleResources = sortResourcesDeterministically(
        (rawResources || []).filter((res) => isResourceEligibleForPublication(res, now)),
      ).map(toStudentResourceDto);

      return {
        topic: {
          id: topic._id,
          title: topic.title,
          scopeSummary: topic.scopeSummary || '',
          description: topic.description || '',
          level: topic.level,
          estimatedMinutes: topic.estimatedMinutes,
        },
        progress: {
          completed: Boolean(progressRecord),
          completedAt:
            progressRecord?.completedAt instanceof Date
              ? progressRecord.completedAt.toISOString()
              : null,
          canMutateProgress: authScope.authorizedTopicIds.has(topicId),
        },
        careerContext: {
          id: String(selectedEvaluation.career._id),
          slug: selectedEvaluation.career.slug,
          title: selectedEvaluation.career.title,
          category: {
            slug: selectedEvaluation.category.slug,
            name: selectedEvaluation.category.name,
          },
          enrolled: authScope.activeEligibleCareerIds.has(String(selectedEvaluation.career._id)),
          nodeId: currentNode?.nodeId || null,
          requirement: currentNode?.requirement || null,
          displayOrder: currentNode?.displayOrder ?? null,
        },
        contextFallbackApplied,
        eligibleCareerContexts: eligibleCareerMatches.map((item) => ({
          id: String(item.career._id),
          slug: item.career.slug,
          title: item.career.title,
          category: {
            slug: item.category.slug,
            name: item.category.name,
          },
          enrolled: authScope.activeEligibleCareerIds.has(String(item.career._id)),
        })),
        navigation: {
          previousTopic: buildNavNode(prevNode),
          nextTopic: buildNavNode(nextNode),
        },
        resources: eligibleResources,
      };
    },
  };
}
