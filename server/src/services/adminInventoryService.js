import { RESOURCE_TYPES } from '../models/resourceModel.js';
import { validateCanonicalTopicId } from '../validators/resourceValidator.js';
import {
  diagnoseResourceEligibility,
  evaluateCareersCatalog,
} from './publicationEligibilityService.js';

function createEmptyTypeCounts() {
  const counts = {};
  for (const type of RESOURCE_TYPES) {
    counts[type] = 0;
  }
  return counts;
}

function summarizeResourcesForTopic(resourceDocs, now) {
  const summary = {
    totalCount: 0,
    publishedCount: 0,
    freeCount: 0,
    verifiedCount: 0,
    verifiedEligibleCount: 0,
    expiredVideoCount: 0,
    byType: createEmptyTypeCounts(),
  };

  for (const res of resourceDocs || []) {
    summary.totalCount += 1;
    if (res.published === true) {
      summary.publishedCount += 1;
    }
    if (res.isFree === true) {
      summary.freeCount += 1;
    }
    if (res.verifiedAt instanceof Date && !Number.isNaN(res.verifiedAt.getTime())) {
      summary.verifiedCount += 1;
    }
    if (Object.hasOwn(summary.byType, res.type)) {
      summary.byType[res.type] += 1;
    }
    const diag = diagnoseResourceEligibility(res, now);
    if (diag.eligibleForPublication) {
      summary.verifiedEligibleCount += 1;
    }
    if (diag.isExpiredVideoMetadata) {
      summary.expiredVideoCount += 1;
    }
  }

  return summary;
}

function buildDistinctTopicUsages({ roadmaps, careersById, categoriesById }) {
  const usagesByTopicId = new Map();

  for (const roadmap of roadmaps || []) {
    const career = careersById.get(String(roadmap.careerId));
    if (!career || !Array.isArray(roadmap.nodes)) {
      continue;
    }
    const category = categoriesById.get(String(career.categoryId)) || null;
    const careerKey = String(career._id);

    for (const node of roadmap.nodes) {
      if (typeof node?.topicId !== 'string' || !node.topicId) {
        continue;
      }
      if (!usagesByTopicId.has(node.topicId)) {
        usagesByTopicId.set(node.topicId, new Map());
      }
      const topicCareerMap = usagesByTopicId.get(node.topicId);
      if (!topicCareerMap.has(careerKey)) {
        topicCareerMap.set(careerKey, {
          careerId: careerKey,
          slug: career.slug,
          title: career.title,
          categorySlug: category?.slug || null,
          isPublishedCareer: Boolean(career.publishedRoadmapId),
          versions: new Set(),
          requirements: new Set(),
        });
      }
      const entry = topicCareerMap.get(careerKey);
      if (Number.isInteger(roadmap.version)) {
        entry.versions.add(roadmap.version);
      }
      if (typeof node.requirement === 'string') {
        entry.requirements.add(node.requirement);
      }
    }
  }

  const formatted = new Map();
  for (const [topicId, careerMap] of usagesByTopicId.entries()) {
    const list = [...careerMap.values()]
      .map((item) => ({
        careerId: item.careerId,
        slug: item.slug,
        title: item.title,
        categorySlug: item.categorySlug,
        isPublishedCareer: item.isPublishedCareer,
        versions: [...item.versions].sort((a, b) => a - b),
        requirements: [...item.requirements].sort(),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
    formatted.set(topicId, list);
  }

  return formatted;
}

function computeRoadmapMetrics(roadmap, topicsById) {
  const seenRequired = new Set();
  let totalMinutes = 0;

  for (const node of roadmap.nodes || []) {
    if (node?.requirement === 'required' && typeof node.topicId === 'string' && !seenRequired.has(node.topicId)) {
      seenRequired.add(node.topicId);
      const topic = topicsById.get(node.topicId);
      if (topic && Number.isInteger(topic.estimatedMinutes) && topic.estimatedMinutes > 0) {
        totalMinutes += topic.estimatedMinutes;
      }
    }
  }

  return {
    nodeCount: Array.isArray(roadmap.nodes) ? roadmap.nodes.length : 0,
    requiredTopicCount: seenRequired.size,
    estimatedMinutes: totalMinutes,
    estimatedHours: Math.round(totalMinutes / 60),
  };
}

export function toAdminResourceDto(resource, now = new Date()) {
  const eligibility = diagnoseResourceEligibility(resource, now);
  const base = {
    id: String(resource._id),
    topicId: resource.topicId,
    type: resource.type,
    title: resource.title,
    description: resource.description ?? null,
    language: resource.language,
    isFree: Boolean(resource.isFree),
    published: Boolean(resource.published),
    verifiedAt: resource.verifiedAt ?? null,
    contentRevision: resource.contentRevision ?? 1,
    metadataExpiresAt: resource.metadataExpiresAt ?? null,
    sortOrder: resource.sortOrder ?? 0,
    createdAt: resource.createdAt ?? null,
    updatedAt: resource.updatedAt ?? null,
    eligibility,
  };

  if (resource.type === 'video' && resource.video) {
    base.video = {
      videoId: resource.video.videoId,
      originalUrl: resource.video.originalUrl,
      thumbnailUrl: resource.video.thumbnailUrl ?? null,
      channelName: resource.video.channelName ?? null,
      durationIso: resource.video.durationIso ?? null,
      durationSeconds: resource.video.durationSeconds ?? null,
      embeddable: Boolean(resource.video.embeddable),
      metadataFetchedAt: resource.video.metadataFetchedAt ?? null,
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
      storageProvider: resource.file.storageProvider,
      assetId: resource.file.assetId,
      publicId: resource.file.publicId,
      resourceType: resource.file.resourceType,
      deliveryType: resource.file.deliveryType,
      format: resource.file.format,
      originalName: resource.file.originalName,
      mimeType: resource.file.mimeType,
      sizeBytes: resource.file.sizeBytes,
    };
  }

  return base;
}

/**
 * Read-only admin inventory service exposing published & unpublished categories, careers,
 * roadmap versions, publication diagnostics, canonical topic reuse, and topic resource summaries.
 */
export function createAdminInventoryService({
  discoveryRepo,
  resourceRepo,
  getNow = () => new Date(),
}) {
  return {
    async listCategories() {
      const [categories, careers] = await Promise.all([
        discoveryRepo.listCategories(),
        discoveryRepo.listAllCareers(),
      ]);

      const categoriesById = new Map(categories.map((cat) => [String(cat._id), cat]));
      const evaluations = await evaluateCareersCatalog({
        careers,
        categoriesById,
        discoveryRepo,
        now: getNow(),
      });

      const statsByCategoryId = new Map();
      for (const item of evaluations) {
        const key = String(item.career.categoryId);
        if (!statsByCategoryId.has(key)) {
          statsByCategoryId.set(key, { total: 0, eligible: 0 });
        }
        const stat = statsByCategoryId.get(key);
        stat.total += 1;
        if (item.eligible) {
          stat.eligible += 1;
        }
      }

      return {
        categories: categories.map((cat) => {
          const stat = statsByCategoryId.get(String(cat._id)) || { total: 0, eligible: 0 };
          return {
            id: String(cat._id),
            slug: cat.slug,
            name: cat.name,
            description: cat.description,
            sortOrder: cat.sortOrder,
            totalCareerCount: stat.total,
            eligibleCareerCount: stat.eligible,
            unpublishedCareerCount: stat.total - stat.eligible,
          };
        }),
      };
    },

    async listCareers() {
      const now = getNow();
      const [categories, careers, roadmaps, topics] = await Promise.all([
        discoveryRepo.listCategories(),
        discoveryRepo.listAllCareers(),
        discoveryRepo.listAllRoadmaps(),
        discoveryRepo.listAllTopics(),
      ]);

      const categoriesById = new Map(categories.map((cat) => [String(cat._id), cat]));
      const topicsById = new Map(topics.map((topic) => [topic._id, topic]));
      const roadmapsByCareerId = new Map();
      for (const roadmap of roadmaps) {
        const key = String(roadmap.careerId);
        if (!roadmapsByCareerId.has(key)) {
          roadmapsByCareerId.set(key, []);
        }
        roadmapsByCareerId.get(key).push(roadmap);
      }

      const evaluations = await evaluateCareersCatalog({
        careers,
        categoriesById,
        discoveryRepo,
        now,
        includeDiagnosticResources: true,
      });

      return {
        careers: evaluations.map((evaluation) => {
          const career = evaluation.career;
          const careerKey = String(career._id);
          const category = categoriesById.get(String(career.categoryId)) || null;
          const careerRoadmaps = roadmapsByCareerId.get(careerKey) || [];
          const publishedPointerStr = career.publishedRoadmapId
            ? String(career.publishedRoadmapId)
            : null;

          return {
            id: careerKey,
            slug: career.slug,
            title: career.title,
            description: career.description,
            sortOrder: career.sortOrder,
            category: category
              ? { id: String(category._id), slug: category.slug, name: category.name }
              : null,
            publishedRoadmapId: publishedPointerStr,
            versions: careerRoadmaps.map((rm) => {
              const metrics = computeRoadmapMetrics(rm, topicsById);
              return {
                id: String(rm._id),
                version: rm.version,
                reviewedAt: rm.reviewedAt ?? null,
                isPublishedPointer: publishedPointerStr === String(rm._id),
                ...metrics,
              };
            }),
            publicationEligibility: {
              eligible: Boolean(evaluation.eligible),
              status: evaluation.eligible ? 'published_eligible' : 'unavailable',
              primaryReason: evaluation.eligible ? null : evaluation.reason,
              reasons: evaluation.diagnostics || [],
            },
          };
        }),
      };
    },

    async listTopics() {
      const now = getNow();
      const [categories, careers, roadmaps, topics, allResources] = await Promise.all([
        discoveryRepo.listCategories(),
        discoveryRepo.listAllCareers(),
        discoveryRepo.listAllRoadmaps(),
        discoveryRepo.listAllTopics(),
        resourceRepo.listAllForSummary(),
      ]);

      const categoriesById = new Map(categories.map((cat) => [String(cat._id), cat]));
      const careersById = new Map(careers.map((career) => [String(career._id), career]));
      const usagesByTopicId = buildDistinctTopicUsages({
        roadmaps,
        careersById,
        categoriesById,
      });

      const resourcesByTopicId = new Map();
      for (const res of allResources) {
        if (!resourcesByTopicId.has(res.topicId)) {
          resourcesByTopicId.set(res.topicId, []);
        }
        resourcesByTopicId.get(res.topicId).push(res);
      }

      return {
        topics: topics.map((topic) => {
          const usedInCareers = usagesByTopicId.get(topic._id) || [];
          const topicResources = resourcesByTopicId.get(topic._id) || [];
          return {
            id: topic._id,
            title: topic.title,
            scopeSummary: topic.scopeSummary,
            description: topic.description,
            level: topic.level,
            estimatedMinutes: topic.estimatedMinutes,
            estimatedHours: Math.round((topic.estimatedMinutes / 60) * 10) / 10,
            usageCount: usedInCareers.length,
            usedInCareers,
            resourceSummary: summarizeResourcesForTopic(topicResources, now),
          };
        }),
      };
    },

    async listTopicResources(rawTopicId) {
      const topicId = validateCanonicalTopicId(rawTopicId);
      const topic = await resourceRepo.assertTopicExists(topicId);

      const now = getNow();
      const [categories, careers, roadmaps, resourceDocs] = await Promise.all([
        discoveryRepo.listCategories(),
        discoveryRepo.listAllCareers(),
        discoveryRepo.listAllRoadmaps(),
        resourceRepo.listByTopicId(topicId),
      ]);

      const categoriesById = new Map(categories.map((cat) => [String(cat._id), cat]));
      const careersById = new Map(careers.map((career) => [String(career._id), career]));
      const usagesByTopicId = buildDistinctTopicUsages({
        roadmaps,
        careersById,
        categoriesById,
      });
      const usedInCareers = usagesByTopicId.get(topicId) || [];

      return {
        topic: {
          id: topic._id,
          title: topic.title,
          scopeSummary: topic.scopeSummary,
          description: topic.description,
          level: topic.level,
          estimatedMinutes: topic.estimatedMinutes,
        },
        usageCount: usedInCareers.length,
        usedInCareers,
        summary: summarizeResourcesForTopic(resourceDocs, now),
        resources: resourceDocs.map((res) => toAdminResourceDto(res, now)),
      };
    },
  };
}
