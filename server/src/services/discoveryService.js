import { AppError } from '../middleware/errorHandler.js';
import { evaluateCareersCatalog } from './publicationEligibilityService.js';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validateSlug(slug, label) {
  if (typeof slug !== 'string' || slug.length < 2 || slug.length > 80 || !SLUG_PATTERN.test(slug)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${label} slug`);
  }
  return slug;
}

function toCareerSummaryDto(evaluation) {
  const { career, category, requiredTopicCount, totalMinutes, estimatedHours } = evaluation;
  return {
    id: String(career._id),
    slug: career.slug,
    categorySlug: category.slug,
    title: career.title,
    description: career.description,
    sortOrder: career.sortOrder,
    requiredTopicCount,
    estimatedMinutes: totalMinutes,
    estimatedHours,
    onboardingPreview: {
      prerequisiteCount: Array.isArray(career.onboarding?.prerequisites)
        ? career.onboarding.prerequisites.length
        : 0,
      requiredToolCount: Array.isArray(career.onboarding?.requiredTools)
        ? career.onboarding.requiredTools.length
        : 0,
    },
  };
}

/**
 * Student-facing career discovery service enforcing fail-closed eligibility rules.
 */
export function createDiscoveryService({ discoveryRepo, getNow = () => new Date() }) {
  return {
    async listEligibleCategories() {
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

      const eligibleCountsByCategoryId = new Map();
      for (const item of evaluations) {
        if (item.eligible) {
          const key = String(item.category._id);
          eligibleCountsByCategoryId.set(key, (eligibleCountsByCategoryId.get(key) || 0) + 1);
        }
      }

      const visibleCategories = categories
        .filter((cat) => (eligibleCountsByCategoryId.get(String(cat._id)) || 0) > 0)
        .map((cat) => ({
          id: String(cat._id),
          slug: cat.slug,
          name: cat.name,
          description: cat.description,
          sortOrder: cat.sortOrder,
          careerCount: eligibleCountsByCategoryId.get(String(cat._id)),
        }));

      return { categories: visibleCategories };
    },

    async listEligibleCareersByCategorySlug(rawSlug) {
      const slug = validateSlug(rawSlug, 'category');
      const category = await discoveryRepo.findCategoryBySlug(slug);
      if (!category) {
        throw new AppError(404, 'NOT_FOUND', 'Category not found');
      }

      const careers = await discoveryRepo.listCareersByCategoryId(category._id);
      const categoriesById = new Map([[String(category._id), category]]);
      const evaluations = await evaluateCareersCatalog({
        careers,
        categoriesById,
        discoveryRepo,
        now: getNow(),
      });

      const eligibleCareers = evaluations
        .filter((item) => item.eligible)
        .map(toCareerSummaryDto);

      if (eligibleCareers.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Category not found');
      }

      return {
        category: {
          id: String(category._id),
          slug: category.slug,
          name: category.name,
          description: category.description,
          sortOrder: category.sortOrder,
        },
        careers: eligibleCareers,
      };
    },

    async getEligibleCareerBySlug(rawSlug) {
      const slug = validateSlug(rawSlug, 'career');
      const career = await discoveryRepo.findCareerBySlug(slug);
      if (!career) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      const category = await discoveryRepo.findCategoryById(career.categoryId);
      if (!category) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      const categoriesById = new Map([[String(category._id), category]]);
      const [evaluation] = await evaluateCareersCatalog({
        careers: [career],
        categoriesById,
        discoveryRepo,
        now: getNow(),
      });

      if (!evaluation?.eligible) {
        throw new AppError(404, 'NOT_FOUND', 'Career not found');
      }

      return {
        career: {
          id: String(career._id),
          slug: career.slug,
          title: career.title,
          description: career.description,
          category: {
            id: String(category._id),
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
      };
    },
  };
}
