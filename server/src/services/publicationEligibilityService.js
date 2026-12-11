import { ObjectId } from 'mongodb';
import { validateRoadmapGraph } from '../validators/roadmapGraphValidator.js';

export const VIDEO_METADATA_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Diagnose an individual resource's eligibility for student visibility and career publication coverage.
 * Uses verifiedAt as the sole authoritative verification marker (never a redundant verified boolean).
 */
export function diagnoseResourceEligibility(resource, now = new Date()) {
  const reasons = [];
  let isExpiredVideoMetadata = false;

  if (!resource || typeof resource.topicId !== 'string' || resource.topicId.length === 0) {
    reasons.push('MISSING_TOPIC_ID');
    return { eligibleForPublication: false, isExpiredVideoMetadata, reasons };
  }

  if (resource.published !== true) {
    reasons.push('UNPUBLISHED_RESOURCE');
  }

  if (resource.isFree !== true) {
    reasons.push('NOT_FREE_RESOURCE');
  }

  const hasValidVerifiedAt =
    resource.verifiedAt instanceof Date &&
    !Number.isNaN(resource.verifiedAt.getTime()) &&
    resource.verifiedAt.getTime() <= now.getTime();
  if (!hasValidVerifiedAt) {
    reasons.push('UNVERIFIED_RESOURCE');
  }

  if (
    resource.metadataExpiresAt instanceof Date &&
    !Number.isNaN(resource.metadataExpiresAt.getTime()) &&
    resource.metadataExpiresAt.getTime() <= now.getTime()
  ) {
    reasons.push('METADATA_EXPIRED');
    if (resource.type === 'video') {
      isExpiredVideoMetadata = true;
    }
  }

  if (resource.type === 'video') {
    if (!resource.video || resource.video.embeddable !== true) {
      reasons.push('VIDEO_NOT_EMBEDDABLE');
    }
    const fetchedAt = resource.video?.metadataFetchedAt;
    const validFetchedAt =
      fetchedAt instanceof Date &&
      !Number.isNaN(fetchedAt.getTime()) &&
      fetchedAt.getTime() <= now.getTime();

    if (!validFetchedAt) {
      reasons.push('MISSING_VIDEO_METADATA');
    } else if (now.getTime() - fetchedAt.getTime() > VIDEO_METADATA_TTL_MS) {
      reasons.push('EXPIRED_VIDEO_METADATA');
      isExpiredVideoMetadata = true;
    }
  }

  return {
    eligibleForPublication: reasons.length === 0,
    isExpiredVideoMetadata,
    reasons,
  };
}

/**
 * Evaluate whether an individual resource satisfies verifiedAt, published, free, and freshness contracts.
 */
export function isResourceEligibleForPublication(resource, now = new Date()) {
  return diagnoseResourceEligibility(resource, now).eligibleForPublication;
}

/**
 * Build the set of canonical topic IDs covered by at least one currently eligible resource.
 */
export function collectEligibleCoveredTopicIds(resourceDocs, now = new Date()) {
  const covered = new Set();
  for (const resource of resourceDocs || []) {
    if (isResourceEligibleForPublication(resource, now)) {
      covered.add(resource.topicId);
    }
  }
  return covered;
}

function collectMissingTopicIds(nodes, topicsById) {
  const missing = [];
  const seen = new Set();
  for (const node of nodes || []) {
    if (typeof node?.topicId === 'string' && !topicsById.has(node.topicId) && !seen.has(node.topicId)) {
      seen.add(node.topicId);
      missing.push(node.topicId);
    }
  }
  return missing;
}

/**
 * Pure fail-closed publication eligibility evaluator & diagnostic builder per 02B/06A/07A architecture.
 * careers.publishedRoadmapId is the single career publication pointer (null = unpublished).
 * roadmaps.reviewedAt is the authoritative review marker; verifiedAt is the authoritative resource marker.
 */
export function evaluateCareerEligibility({
  career,
  category,
  roadmap,
  topicsById,
  coveredTopicIds,
  resourcesByTopicId = null,
  now = new Date(),
}) {
  if (!career || !category) {
    return {
      eligible: false,
      reason: 'MISSING_CAREER_OR_CATEGORY',
      diagnostics: [
        {
          code: 'MISSING_CAREER_OR_CATEGORY',
          message: 'Career or parent category record is missing.',
        },
      ],
    };
  }

  if (String(career.categoryId) !== String(category._id)) {
    return {
      eligible: false,
      reason: 'CATEGORY_MISMATCH',
      diagnostics: [
        {
          code: 'CATEGORY_MISMATCH',
          message: 'Career categoryId does not match the supplied category document.',
        },
      ],
    };
  }

  if (!(career.publishedRoadmapId instanceof ObjectId)) {
    return {
      eligible: false,
      reason: 'CAREER_NOT_PUBLISHED',
      diagnostics: [
        {
          code: 'MISSING_PUBLICATION_POINTER',
          message: 'Career publishedRoadmapId is null; career has not been published.',
        },
      ],
    };
  }

  if (!roadmap || String(roadmap._id) !== String(career.publishedRoadmapId)) {
    return {
      eligible: false,
      reason: 'MISSING_ROADMAP_REFERENCE',
      diagnostics: [
        {
          code: 'MISSING_ROADMAP_REFERENCE',
          message: 'Referenced publishedRoadmapId does not resolve to an existing roadmap document.',
        },
      ],
    };
  }

  if (String(roadmap.careerId) !== String(career._id)) {
    return {
      eligible: false,
      reason: 'ROADMAP_OWNERSHIP_MISMATCH',
      diagnostics: [
        {
          code: 'INVALID_ROADMAP_REFERENCE',
          message: 'Referenced roadmap belongs to a different career.',
        },
      ],
    };
  }

  const diagnostics = [];

  const hasValidReviewTimestamp =
    roadmap.reviewedAt instanceof Date &&
    !Number.isNaN(roadmap.reviewedAt.getTime()) &&
    roadmap.reviewedAt.getTime() <= now.getTime();
  if (!hasValidReviewTimestamp) {
    diagnostics.push({
      code: 'UNREVIEWED_ROADMAP',
      message: 'Published roadmap has not been reviewed (reviewedAt is null or in the future).',
    });
  }

  const missingTopicIds = collectMissingTopicIds(roadmap.nodes, topicsById);
  if (missingTopicIds.length > 0) {
    diagnostics.push({
      code: 'MISSING_REQUIRED_TOPICS',
      message: `Roadmap references ${missingTopicIds.length} missing canonical topic(s).`,
      missingTopicIds,
    });
  }

  let graphValidation = null;
  let graphError = null;
  try {
    graphValidation = validateRoadmapGraph({
      nodes: roadmap.nodes,
      edges: roadmap.edges,
      topicsById,
      expectedRequiredTopicIds: null,
      requireCapstoneReachability: true,
    });
  } catch (err) {
    graphError = err;
    if (err?.code === 'NO_REQUIRED_TOPICS') {
      diagnostics.push({
        code: 'MISSING_REQUIRED_TOPICS',
        message: err.message,
        missingTopicIds: [],
      });
    } else if (err?.code !== 'UNKNOWN_TOPIC_IDS') {
      diagnostics.push({
        code: 'INVALID_ROADMAP_GRAPH',
        message: err?.message || 'Invalid roadmap graph structure',
      });
    }
  }

  const requiredTopicIds = graphValidation?.requiredTopicIds
    ? [...graphValidation.requiredTopicIds]
    : [...new Set(
        (roadmap.nodes || [])
          .filter((node) => node?.requirement === 'required' && typeof node.topicId === 'string')
          .map((node) => node.topicId),
      )];

  const uncoveredTopicIds = requiredTopicIds.filter((topicId) => !coveredTopicIds.has(topicId));

  const expiredVideoTopicIds = [];
  if (resourcesByTopicId instanceof Map) {
    for (const topicId of requiredTopicIds) {
      const topicResources = resourcesByTopicId.get(topicId) || [];
      const hasExpiredVideo = topicResources.some((res) => {
        if (res.published !== true || res.isFree !== true) {
          return false;
        }
        const diag = diagnoseResourceEligibility(res, now);
        return diag.isExpiredVideoMetadata;
      });
      if (hasExpiredVideo) {
        expiredVideoTopicIds.push(topicId);
      }
    }
  }

  if (expiredVideoTopicIds.length > 0) {
    diagnostics.push({
      code: 'EXPIRED_VIDEO_METADATA',
      message: `30-day YouTube metadata window expired for ${expiredVideoTopicIds.length} required topic(s).`,
      expiredVideoTopicIds,
    });
  }

  if (uncoveredTopicIds.length > 0) {
    diagnostics.push({
      code: 'INSUFFICIENT_RESOURCE_COVERAGE',
      message: `${uncoveredTopicIds.length} required canonical topic(s) lack at least one published, free, verified resource.`,
      uncoveredTopicIds,
    });
  }

  if (!hasValidReviewTimestamp) {
    return {
      eligible: false,
      reason: 'ROADMAP_NOT_REVIEWED',
      diagnostics,
    };
  }

  if (graphError || !graphValidation) {
    return {
      eligible: false,
      reason: 'INVALID_ROADMAP_GRAPH',
      detail: graphError?.message || 'Invalid roadmap graph structure',
      diagnostics,
    };
  }

  if (uncoveredTopicIds.length > 0) {
    return {
      eligible: false,
      reason: 'INSUFFICIENT_RESOURCE_COVERAGE',
      diagnostics,
    };
  }

  return {
    eligible: true,
    career,
    category,
    roadmap,
    topicsById,
    requiredTopicCount: graphValidation.requiredTopicCount,
    totalMinutes: graphValidation.totalRequiredMinutes,
    estimatedHours: graphValidation.estimatedHours,
    roadmapVersion: Number.isInteger(roadmap.version) ? roadmap.version : null,
    diagnostics,
  };
}

const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/**
 * Resolve one eligible, embeddable YouTube video preview per topicId for student roadmaps and dashboard cards.
 */
export async function resolveEligibleTopicVideoPreviews({
  resourceRepo,
  topicIds,
  now = new Date(),
}) {
  const previewByTopicId = new Map();
  if (!resourceRepo || typeof resourceRepo.listPublishedVideosByTopicIds !== 'function') {
    return previewByTopicId;
  }

  const uniqueIds = [
    ...new Set((topicIds || []).filter((id) => typeof id === 'string' && id.length > 0)),
  ];
  if (uniqueIds.length === 0) {
    return previewByTopicId;
  }

  const videoDocs = await resourceRepo.listPublishedVideosByTopicIds(uniqueIds);
  for (const doc of videoDocs) {
    if (previewByTopicId.has(doc.topicId)) {
      continue;
    }
    if (!isResourceEligibleForPublication(doc, now)) {
      continue;
    }
    const videoId = typeof doc?.video?.videoId === 'string' ? doc.video.videoId.trim() : '';
    const thumb = doc?.video?.thumbnailUrl;
    if (
      doc?.video?.embeddable !== true ||
      !YOUTUBE_VIDEO_ID_PATTERN.test(videoId) ||
      typeof thumb !== 'string' ||
      !thumb.startsWith('https://')
    ) {
      continue;
    }
    previewByTopicId.set(doc.topicId, {
      videoId,
      title: doc.title,
      channelName: doc.video.channelName ?? null,
      thumbnailUrl: thumb,
      durationSeconds: typeof doc.video.durationSeconds === 'number' ? doc.video.durationSeconds : null,
    });
  }

  return previewByTopicId;
}

/**
 * Evaluate publication eligibility and derived topic durations for a batch of careers.
 */
export async function evaluateCareersCatalog({
  careers,
  categoriesById,
  discoveryRepo,
  now = new Date(),
  includeDiagnosticResources = false,
}) {
  const roadmapIds = careers
    .map((career) => career.publishedRoadmapId)
    .filter((id) => id instanceof ObjectId);

  if (roadmapIds.length === 0) {
    return careers.map((career) => ({
      eligible: false,
      reason: 'CAREER_NOT_PUBLISHED',
      career,
      diagnostics: [
        {
          code: 'MISSING_PUBLICATION_POINTER',
          message: 'Career publishedRoadmapId is null; career has not been published.',
        },
      ],
    }));
  }

  const roadmapDocs = await discoveryRepo.findRoadmapsByIds(roadmapIds);
  const roadmapsById = new Map(roadmapDocs.map((doc) => [String(doc._id), doc]));

  const referencedTopicIds = [];
  for (const roadmap of roadmapDocs) {
    if (Array.isArray(roadmap.nodes)) {
      for (const node of roadmap.nodes) {
        if (typeof node?.topicId === 'string' && node.topicId.length > 0) {
          referencedTopicIds.push(node.topicId);
        }
      }
    }
  }

  const [topicDocs, resourceDocs] = await Promise.all([
    discoveryRepo.findTopicsByIds(referencedTopicIds),
    includeDiagnosticResources && typeof discoveryRepo.findAllDiagnosticResourcesByTopicIds === 'function'
      ? discoveryRepo.findAllDiagnosticResourcesByTopicIds(referencedTopicIds)
      : discoveryRepo.findResourcesByTopicIds(referencedTopicIds),
  ]);

  const topicsById = new Map(topicDocs.map((topic) => [topic._id, topic]));
  const coveredTopicIds = collectEligibleCoveredTopicIds(resourceDocs, now);

  let resourcesByTopicId = null;
  if (includeDiagnosticResources) {
    resourcesByTopicId = new Map();
    for (const res of resourceDocs) {
      if (!resourcesByTopicId.has(res.topicId)) {
        resourcesByTopicId.set(res.topicId, []);
      }
      resourcesByTopicId.get(res.topicId).push(res);
    }
  }

  return careers.map((career) => {
    const category = categoriesById.get(String(career.categoryId)) || null;
    const roadmap =
      career.publishedRoadmapId instanceof ObjectId
        ? roadmapsById.get(String(career.publishedRoadmapId)) || null
        : null;

    const evaluation = evaluateCareerEligibility({
      career,
      category,
      roadmap,
      topicsById,
      coveredTopicIds,
      resourcesByTopicId,
      now,
    });

    return evaluation.eligible ? evaluation : { ...evaluation, career };
  });
}
