import {
  createCategoryRepository,
  ensureCategoriesCollection,
} from '../models/categoryModel.js';
import {
  createTopicRepository,
  ensureTopicsCollection,
} from '../models/topicModel.js';
import {
  createCareerRepository,
  ensureCareersCollection,
} from '../models/careerModel.js';
import { validateCurriculumBundle } from './curriculumValidator.js';

/**
 * Idempotently seed validated categories, canonical topics, and unpublished career shells.
 * Preserves existing publishedRoadmapId decisions and rejects incompatible topic scope/level changes.
 */
export async function seedCurriculumCatalog({ db, bundle, now = new Date() }) {
  const validated = validateCurriculumBundle(bundle);

  await ensureCategoriesCollection(db);
  await ensureTopicsCollection(db);
  await ensureCareersCollection(db);

  const categoryRepo = createCategoryRepository(db);
  const topicRepo = createTopicRepository(db);
  const careerRepo = createCareerRepository(db);

  const categoryIdBySlug = new Map();
  for (const cat of validated.categories) {
    const saved = await categoryRepo.upsertBySlug({ ...cat, now });
    categoryIdBySlug.set(cat.slug, saved._id);
  }

  // Validate compatibility across all existing topics before applying updates
  for (const topic of validated.topics) {
    const existing = await topicRepo.findById(topic._id);
    if (existing) {
      if (existing.level !== topic.level) {
        throw new Error(
          `Incompatible level change rejected for canonical topic ${topic._id}: existing "${existing.level}" vs incoming "${topic.level}".`,
        );
      }
      const existingScope = existing.scopeSummary.trim().replace(/\s+/g, ' ').toLowerCase();
      const incomingScope = topic.scopeSummary.trim().replace(/\s+/g, ' ').toLowerCase();
      if (existingScope !== incomingScope) {
        throw new Error(
          `Incompatible scope change rejected for canonical topic ${topic._id}. Create a distinct canonical topic ID instead.`,
        );
      }
    }
  }

  for (const topic of validated.topics) {
    await topicRepo.upsertSafe(topic, { now });
  }

  for (const career of validated.careers) {
    const categoryId = categoryIdBySlug.get(career.categorySlug);
    await careerRepo.upsertBySlug({
      categoryId,
      slug: career.slug,
      title: career.title,
      description: career.description,
      onboarding: career.onboarding,
      sortOrder: career.sortOrder,
      now,
    });
  }

  return {
    categoriesCount: validated.categories.length,
    topicsCount: validated.topics.length,
    careersCount: validated.careers.length,
  };
}
