import { TOPIC_LEVELS } from '../models/topicModel.js';

const KEBAB_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LEVEL_SET = new Set(TOPIC_LEVELS);

function assertNonEmptyString(value, min, max, label) {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new Error(`${label} must be between ${min} and ${max} characters.`);
  }
  return trimmed;
}

/**
 * Validate complete curriculum seed data and reference integrity before any database write.
 */
export function validateCurriculumBundle(bundle) {
  if (!bundle || typeof bundle !== 'object') {
    throw new Error('Curriculum bundle must be an object.');
  }

  const { categories = [], topics = [], careers = [], roadmapTopicMap } = bundle;
  if (!Array.isArray(categories) || !Array.isArray(topics) || !Array.isArray(careers)) {
    throw new Error('Curriculum bundle must provide categories, topics, and careers arrays.');
  }

  const categorySlugs = new Set();
  const validatedCategories = categories.map((cat, idx) => {
    const slug = assertNonEmptyString(cat?.slug, 2, 80, `categories[${idx}].slug`);
    if (!KEBAB_ID_PATTERN.test(slug)) {
      throw new Error(`categories[${idx}].slug "${slug}" must be lowercase kebab-case.`);
    }
    if (categorySlugs.has(slug)) {
      throw new Error(`Duplicate category slug "${slug}".`);
    }
    categorySlugs.add(slug);

    const name = assertNonEmptyString(cat?.name, 2, 100, `categories[${idx}].name`);
    const description = assertNonEmptyString(cat?.description, 10, 500, `categories[${idx}].description`);
    if (!Number.isInteger(cat?.sortOrder) || cat.sortOrder < 0) {
      throw new Error(`categories[${idx}].sortOrder must be a non-negative integer.`);
    }

    return { slug, name, description, sortOrder: cat.sortOrder };
  });

  const topicIds = new Set();
  const validatedTopics = topics.map((topic, idx) => {
    const _id = assertNonEmptyString(topic?._id, 2, 80, `topics[${idx}]._id`);
    if (!KEBAB_ID_PATTERN.test(_id)) {
      throw new Error(`topics[${idx}]._id "${_id}" must match ^[a-z0-9]+(?:-[a-z0-9]+)*$.`);
    }
    if (topicIds.has(_id)) {
      throw new Error(`Duplicate canonical topic ID "${_id}".`);
    }
    topicIds.add(_id);

    const title = assertNonEmptyString(topic?.title, 2, 120, `topics[${idx}].title`);
    const scopeSummary = assertNonEmptyString(topic?.scopeSummary, 5, 300, `topics[${idx}].scopeSummary`);
    const description = assertNonEmptyString(topic?.description, 10, 1000, `topics[${idx}].description`);
    if (!LEVEL_SET.has(topic?.level)) {
      throw new Error(`topics[${idx}].level must be one of ${TOPIC_LEVELS.join(', ')}.`);
    }
    if (!Number.isInteger(topic?.estimatedMinutes) || topic.estimatedMinutes < 1) {
      throw new Error(`topics[${idx}].estimatedMinutes must be a positive integer.`);
    }

    return {
      _id,
      title,
      scopeSummary,
      description,
      level: topic.level,
      estimatedMinutes: topic.estimatedMinutes,
    };
  });

  const careerSlugs = new Set();
  const validatedCareers = careers.map((career, idx) => {
    const slug = assertNonEmptyString(career?.slug, 2, 80, `careers[${idx}].slug`);
    if (!KEBAB_ID_PATTERN.test(slug)) {
      throw new Error(`careers[${idx}].slug "${slug}" must be lowercase kebab-case.`);
    }
    if (careerSlugs.has(slug)) {
      throw new Error(`Duplicate career slug "${slug}".`);
    }
    careerSlugs.add(slug);

    const categorySlug = assertNonEmptyString(
      career?.categorySlug,
      2,
      80,
      `careers[${idx}].categorySlug`,
    );
    if (!categorySlugs.has(categorySlug)) {
      throw new Error(
        `careers[${idx}] ("${slug}") references unknown categorySlug "${categorySlug}".`,
      );
    }

    const title = assertNonEmptyString(career?.title, 2, 120, `careers[${idx}].title`);
    const description = assertNonEmptyString(career?.description, 10, 600, `careers[${idx}].description`);
    if (!Number.isInteger(career?.sortOrder) || career.sortOrder < 0) {
      throw new Error(`careers[${idx}].sortOrder must be a non-negative integer.`);
    }

    const onboarding = career?.onboarding;
    if (!onboarding || typeof onboarding !== 'object') {
      throw new Error(`careers[${idx}].onboarding is required.`);
    }
    if (!Array.isArray(onboarding.prerequisites) || onboarding.prerequisites.length === 0) {
      throw new Error(`careers[${idx}].onboarding.prerequisites must be a non-empty array.`);
    }
    if (!Array.isArray(onboarding.requiredTools) || onboarding.requiredTools.length === 0) {
      throw new Error(`careers[${idx}].onboarding.requiredTools must be a non-empty array.`);
    }

    const prerequisites = onboarding.prerequisites.map((item, pIdx) =>
      assertNonEmptyString(item, 2, 200, `careers[${idx}].onboarding.prerequisites[${pIdx}]`),
    );
    const requiredTools = onboarding.requiredTools.map((item, tIdx) =>
      assertNonEmptyString(item, 2, 200, `careers[${idx}].onboarding.requiredTools[${tIdx}]`),
    );
    const howToFollow = assertNonEmptyString(
      onboarding.howToFollow,
      10,
      1000,
      `careers[${idx}].onboarding.howToFollow`,
    );

    return {
      slug,
      categorySlug,
      title,
      description,
      sortOrder: career.sortOrder,
      onboarding: {
        prerequisites,
        requiredTools,
        howToFollow,
      },
    };
  });

  if (roadmapTopicMap !== undefined) {
    if (!roadmapTopicMap || typeof roadmapTopicMap !== 'object' || Array.isArray(roadmapTopicMap)) {
      throw new Error('roadmapTopicMap must be an object keyed by career slug.');
    }

    for (const slug of Object.keys(roadmapTopicMap)) {
      if (!careerSlugs.has(slug)) {
        throw new Error(`roadmapTopicMap references unknown career slug "${slug}".`);
      }
    }

    for (const career of validatedCareers) {
      const ids = roadmapTopicMap[career.slug];
      if (!Array.isArray(ids) || ids.length === 0) {
        throw new Error(`roadmapTopicMap.${career.slug} must be a non-empty array of topic IDs.`);
      }
      const seenForCareer = new Set();
      for (const topicId of ids) {
        if (typeof topicId !== 'string' || !topicIds.has(topicId)) {
          throw new Error(`roadmapTopicMap.${career.slug} references unknown topic ID "${topicId}".`);
        }
        if (seenForCareer.has(topicId)) {
          throw new Error(`roadmapTopicMap.${career.slug} contains duplicate topic ID "${topicId}".`);
        }
        seenForCareer.add(topicId);
      }
    }
  }

  return {
    categories: validatedCategories,
    topics: validatedTopics,
    careers: validatedCareers,
    roadmapTopicMap: roadmapTopicMap || null,
  };
}
