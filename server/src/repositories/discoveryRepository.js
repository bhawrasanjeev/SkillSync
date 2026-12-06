import { ObjectId } from 'mongodb';
import { CATEGORIES_COLLECTION } from '../models/categoryModel.js';
import { CAREERS_COLLECTION } from '../models/careerModel.js';
import { TOPICS_COLLECTION } from '../models/topicModel.js';

const ROADMAPS_COLLECTION = 'roadmaps';
const RESOURCES_COLLECTION = 'resources';

/**
 * Minimum read-side MongoDB repository for career discovery and fail-closed publication checks.
 * Defers full roadmap and resource schemas/mutations to their scheduled phases.
 */
export function createDiscoveryRepository(db) {
  const categories = db.collection(CATEGORIES_COLLECTION);
  const careers = db.collection(CAREERS_COLLECTION);
  const topics = db.collection(TOPICS_COLLECTION);
  const roadmaps = db.collection(ROADMAPS_COLLECTION);
  const resources = db.collection(RESOURCES_COLLECTION);

  return {
    async listCategories() {
      return categories
        .find({}, { projection: { _id: 1, slug: 1, name: 1, description: 1, sortOrder: 1 } })
        .sort({ sortOrder: 1, name: 1 })
        .toArray();
    },

    async findCategoryBySlug(slug) {
      return categories.findOne(
        { slug },
        { projection: { _id: 1, slug: 1, name: 1, description: 1, sortOrder: 1 } },
      );
    },

    async findCategoryById(categoryId) {
      if (!(categoryId instanceof ObjectId)) {
        return null;
      }
      return categories.findOne(
        { _id: categoryId },
        { projection: { _id: 1, slug: 1, name: 1, description: 1, sortOrder: 1 } },
      );
    },

    async listAllCareers() {
      return careers
        .find(
          {},
          {
            projection: {
              _id: 1,
              categoryId: 1,
              slug: 1,
              title: 1,
              description: 1,
              onboarding: 1,
              publishedRoadmapId: 1,
              sortOrder: 1,
            },
          },
        )
        .sort({ sortOrder: 1, title: 1 })
        .toArray();
    },

    async listCareersByCategoryId(categoryId) {
      if (!(categoryId instanceof ObjectId)) {
        return [];
      }
      return careers
        .find(
          { categoryId },
          {
            projection: {
              _id: 1,
              categoryId: 1,
              slug: 1,
              title: 1,
              description: 1,
              onboarding: 1,
              publishedRoadmapId: 1,
              sortOrder: 1,
            },
          },
        )
        .sort({ sortOrder: 1, title: 1 })
        .toArray();
    },

    async findCareersByIds(careerIds) {
      const validIds = careerIds.filter((id) => id instanceof ObjectId);
      if (validIds.length === 0) {
        return [];
      }
      return careers
        .find(
          { _id: { $in: validIds } },
          {
            projection: {
              _id: 1,
              categoryId: 1,
              slug: 1,
              title: 1,
              description: 1,
              onboarding: 1,
              publishedRoadmapId: 1,
              sortOrder: 1,
            },
          },
        )
        .toArray();
    },

    async findCareerById(careerId) {
      if (!(careerId instanceof ObjectId)) {
        return null;
      }
      return careers.findOne(
        { _id: careerId },
        {
          projection: {
            _id: 1,
            categoryId: 1,
            slug: 1,
            title: 1,
            description: 1,
            onboarding: 1,
            publishedRoadmapId: 1,
            sortOrder: 1,
          },
        },
      );
    },

    async findCareerBySlug(slug) {
      return careers.findOne(
        { slug },
        {
          projection: {
            _id: 1,
            categoryId: 1,
            slug: 1,
            title: 1,
            description: 1,
            onboarding: 1,
            publishedRoadmapId: 1,
            sortOrder: 1,
          },
        },
      );
    },

    async findRoadmapsByIds(roadmapIds) {
      const validIds = roadmapIds.filter((id) => id instanceof ObjectId);
      if (validIds.length === 0) {
        return [];
      }
      return roadmaps
        .find(
          { _id: { $in: validIds } },
          {
            projection: {
              _id: 1,
              careerId: 1,
              version: 1,
              reviewedAt: 1,
              nodes: 1,
              edges: 1,
            },
          },
        )
        .toArray();
    },

    async listAllRoadmaps() {
      return roadmaps
        .find(
          {},
          {
            projection: {
              _id: 1,
              careerId: 1,
              version: 1,
              reviewedAt: 1,
              nodes: 1,
              edges: 1,
              createdAt: 1,
              updatedAt: 1,
            },
          },
        )
        .sort({ careerId: 1, version: 1 })
        .toArray();
    },

    async listAllTopics() {
      return topics
        .find(
          {},
          {
            projection: {
              _id: 1,
              title: 1,
              scopeSummary: 1,
              description: 1,
              level: 1,
              estimatedMinutes: 1,
            },
          },
        )
        .sort({ level: 1, title: 1, _id: 1 })
        .toArray();
    },

    async findTopicsByIds(topicIds) {
      const uniqueIds = [...new Set(topicIds.filter((id) => typeof id === 'string' && id.length > 0))];
      if (uniqueIds.length === 0) {
        return [];
      }
      return topics
        .find(
          { _id: { $in: uniqueIds } },
          { projection: { _id: 1, title: 1, description: 1, level: 1, estimatedMinutes: 1 } },
        )
        .toArray();
    },

    async findResourcesByTopicIds(topicIds) {
      const uniqueIds = [...new Set(topicIds.filter((id) => typeof id === 'string' && id.length > 0))];
      if (uniqueIds.length === 0) {
        return [];
      }
      return resources
        .find(
          {
            topicId: { $in: uniqueIds },
            published: true,
            isFree: true,
            verifiedAt: { $type: 'date' },
          },
          {
            projection: {
              _id: 0,
              topicId: 1,
              type: 1,
              published: 1,
              isFree: 1,
              verifiedAt: 1,
              metadataExpiresAt: 1,
              'video.embeddable': 1,
              'video.metadataFetchedAt': 1,
            },
          },
        )
        .toArray();
    },

    async findAllDiagnosticResourcesByTopicIds(topicIds) {
      const uniqueIds = [...new Set(topicIds.filter((id) => typeof id === 'string' && id.length > 0))];
      if (uniqueIds.length === 0) {
        return [];
      }
      return resources
        .find(
          { topicId: { $in: uniqueIds } },
          {
            projection: {
              _id: 0,
              topicId: 1,
              type: 1,
              published: 1,
              isFree: 1,
              verifiedAt: 1,
              metadataExpiresAt: 1,
              'video.embeddable': 1,
              'video.metadataFetchedAt': 1,
            },
          },
        )
        .toArray();
    },
  };
}
