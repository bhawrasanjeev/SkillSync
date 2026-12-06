import { CAREERS_COLLECTION } from '../models/careerModel.js';
import {
  INTERVIEW_ITEMS_COLLECTION,
  ensureInterviewItemsCollection,
} from '../models/interviewItemModel.js';
import { RESOURCES_COLLECTION, ensureResourcesCollection } from '../models/resourceModel.js';
import { ROADMAPS_COLLECTION } from '../models/roadmapModel.js';
import { ensureEnrollmentsCollection } from '../models/enrollmentModel.js';
import { ensureTopicProgressCollection } from '../models/topicProgressModel.js';
import { createRoadmapOperatorService } from '../services/roadmapOperatorService.js';
import { getCurriculumBundle } from './curriculum.data.js';
import { seedCurriculumCatalog } from './curriculumRunner.js';
import { DEMO_INTERVIEW_ITEMS, DEMO_TOPIC_RESOURCES } from './demo.data.js';
import { LAUNCH_ROADMAPS } from './roadmap.data.js';
import { seedLaunchRoadmaps } from './roadmapRunner.js';

async function upsertDemoVideoResource({ resourcesCol, topicId, videoDef, youtubeService, now }) {
  const existing = await resourcesCol.findOne({
    topicId,
    type: 'video',
    'video.videoId': videoDef.videoId,
  });

  const needsFreshMetadata =
    !existing ||
    !existing.verifiedAt ||
    !existing.metadataExpiresAt ||
    new Date(existing.metadataExpiresAt).getTime() <= now.getTime() ||
    existing.video?.embeddable !== true;

  let videoPayload = existing?.video || null;
  let metadataExpiresAt = existing?.metadataExpiresAt || null;

  if (needsFreshMetadata) {
    const canonicalUrl = `https://www.youtube.com/watch?v=${videoDef.videoId}`;
    const meta = await youtubeService.fetchVideoMetadata(canonicalUrl);
    videoPayload = {
      videoId: meta.videoId,
      originalUrl: meta.originalUrl,
      thumbnailUrl: meta.thumbnailUrl,
      channelName: meta.channelName,
      durationIso: meta.durationIso,
      durationSeconds: Math.trunc(meta.durationSeconds),
      embeddable: true,
      metadataFetchedAt: meta.metadataFetchedAt,
    };
    metadataExpiresAt = meta.metadataExpiresAt;
  }

  const baseFields = {
    topicId,
    type: 'video',
    title: videoDef.title,
    description: videoDef.description,
    language: videoDef.language,
    isFree: true,
    published: true,
    verifiedAt: now,
    metadataExpiresAt,
    sortOrder: 1,
    video: videoPayload,
    updatedAt: now,
  };

  if (existing) {
    await resourcesCol.updateOne({ _id: existing._id }, { $set: baseFields });
    return 'updated';
  }

  await resourcesCol.insertOne({
    ...baseFields,
    contentRevision: 1,
    createdAt: now,
  });
  return 'inserted';
}

async function upsertDemoNoteOrLink({ resourcesCol, filter, docFields, now }) {
  const existing = await resourcesCol.findOne(filter);
  if (existing) {
    await resourcesCol.updateOne(
      { _id: existing._id },
      { $set: { ...docFields, updatedAt: now } },
    );
    return 'updated';
  }

  await resourcesCol.insertOne({
    ...docFields,
    contentRevision: 1,
    createdAt: now,
    updatedAt: now,
  });
  return 'inserted';
}

async function upsertDemoInterviewItem({ interviewCol, careerId, item, now }) {
  const existing = await interviewCol.findOne({
    careerId,
    kind: item.kind,
    question: item.question,
  });

  const payload =
    item.kind === 'mcq'
      ? {
          careerId,
          kind: 'mcq',
          question: item.question,
          options: item.options,
          correctOptionIndex: item.correctOptionIndex,
          explanation: item.explanation,
          published: true,
          sortOrder: item.sortOrder,
          updatedAt: now,
        }
      : {
          careerId,
          kind: 'qa',
          question: item.question,
          answer: item.answer,
          explanation: item.explanation,
          published: true,
          sortOrder: item.sortOrder,
          updatedAt: now,
        };

  if (existing) {
    await interviewCol.updateOne({ _id: existing._id }, { $set: payload });
    return 'updated';
  }

  await interviewCol.insertOne({
    ...payload,
    contentRevision: 1,
    createdAt: now,
  });
  return 'inserted';
}

/**
 * Idempotently seed full working SkillSync demo data:
 * 1. Curriculum catalog & launch draft roadmaps
 * 2. Live YouTube-verified Indian creator videos, original notes, and official doc links for all 29 topics
 * 3. Published MCQ & Q&A interview items for all 4 launch careers
 * 4. Review & publish v1 roadmaps for any unpublished launch career so students can browse immediately
 */
export async function seedDemoContent({ db, youtubeService, now = new Date() }) {
  const bundle = getCurriculumBundle();
  const catalogResult = await seedCurriculumCatalog({ db, bundle, now });
  const roadmapResult = await seedLaunchRoadmaps({ db, roadmapsData: LAUNCH_ROADMAPS, now });

  await Promise.all([
    ensureResourcesCollection(db),
    ensureInterviewItemsCollection(db),
    ensureEnrollmentsCollection(db),
    ensureTopicProgressCollection(db),
  ]);

  const resourcesCol = db.collection(RESOURCES_COLLECTION);
  const interviewCol = db.collection(INTERVIEW_ITEMS_COLLECTION);
  const careersCol = db.collection(CAREERS_COLLECTION);
  const roadmapsCol = db.collection(ROADMAPS_COLLECTION);

  let resourcesInserted = 0;
  let resourcesUpdated = 0;

  for (const topicEntry of DEMO_TOPIC_RESOURCES) {
    const { topicId, video, note, link } = topicEntry;

    const vidOutcome = await upsertDemoVideoResource({
      resourcesCol,
      topicId,
      videoDef: video,
      youtubeService,
      now,
    });
    if (vidOutcome === 'inserted') resourcesInserted += 1;
    else resourcesUpdated += 1;

    const noteOutcome = await upsertDemoNoteOrLink({
      resourcesCol,
      filter: { topicId, type: 'note', title: note.title },
      docFields: {
        topicId,
        type: 'note',
        title: note.title,
        description: note.description,
        language: 'en',
        isFree: true,
        published: true,
        verifiedAt: now,
        metadataExpiresAt: null,
        sortOrder: 2,
        note: { content: note.content },
      },
      now,
    });
    if (noteOutcome === 'inserted') resourcesInserted += 1;
    else resourcesUpdated += 1;

    const linkOutcome = await upsertDemoNoteOrLink({
      resourcesCol,
      filter: { topicId, type: 'link', 'link.url': link.url },
      docFields: {
        topicId,
        type: 'link',
        title: link.title,
        description: link.description,
        language: 'en',
        isFree: true,
        published: true,
        verifiedAt: now,
        metadataExpiresAt: null,
        sortOrder: 3,
        link: { url: link.url, providerName: link.providerName },
      },
      now,
    });
    if (linkOutcome === 'inserted') resourcesInserted += 1;
    else resourcesUpdated += 1;
  }

  const careerDocs = await careersCol.find({}).toArray();
  const careersBySlug = new Map(careerDocs.map((c) => [c.slug, c]));

  let interviewInserted = 0;
  let interviewUpdated = 0;

  for (const item of DEMO_INTERVIEW_ITEMS) {
    const career = careersBySlug.get(item.careerSlug);
    if (!career) {
      throw new Error(`Demo interview item references unknown career "${item.careerSlug}"`);
    }
    const outcome = await upsertDemoInterviewItem({
      interviewCol,
      careerId: career._id,
      item,
      now,
    });
    if (outcome === 'inserted') interviewInserted += 1;
    else interviewUpdated += 1;
  }

  const operator = createRoadmapOperatorService({ db, getNow: () => now });
  const careerStatuses = [];

  for (const careerSlug of LAUNCH_ROADMAPS.map((r) => r.careerSlug)) {
    const career = careersBySlug.get(careerSlug);
    const v1Roadmap = await roadmapsCol.findOne({ careerId: career._id, version: 1 });
    if (v1Roadmap && !v1Roadmap.reviewedAt) {
      await operator.reviewRoadmapVersion({ careerSlug, version: 1, now });
    }
    let publishedAction = 'already-published';
    if (!career.publishedRoadmapId) {
      await operator.publishReviewedRoadmap({ careerSlug, version: 1 });
      publishedAction = 'published-v1';
    }
    careerStatuses.push({ careerSlug, publishedAction });
  }

  return {
    catalog: catalogResult,
    roadmapsCount: roadmapResult.roadmapsCount,
    resourcesInserted,
    resourcesUpdated,
    interviewInserted,
    interviewUpdated,
    careerStatuses,
  };
}
