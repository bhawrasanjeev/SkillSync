import { CAREERS_COLLECTION } from '../models/careerModel.js';
import {
  createRoadmapRepository,
  ensureRoadmapsCollection,
} from '../models/roadmapModel.js';
import { TOPICS_COLLECTION } from '../models/topicModel.js';
import { ensureTopicProgressCollection } from '../models/topicProgressModel.js';
import { validateRoadmapGraph } from '../validators/roadmapGraphValidator.js';
import { PLANNED_ROADMAP_TOPIC_MAP } from './curriculum.data.js';
import { LAUNCH_ROADMAPS } from './roadmap.data.js';

function normalizeGraphSnapshot(nodes, edges) {
  const sortedNodes = [...nodes]
    .map((n) => ({
      nodeId: n.nodeId,
      topicId: n.topicId,
      requirement: n.requirement,
      displayOrder: n.displayOrder,
      x: n.x ?? null,
      y: n.y ?? null,
      groupLabel: n.groupLabel ?? null,
    }))
    .sort((a, b) => a.nodeId.localeCompare(b.nodeId));

  const sortedEdges = [...edges]
    .map((e) => ({ fromNodeId: e.fromNodeId, toNodeId: e.toNodeId }))
    .sort((a, b) =>
      `${a.fromNodeId}->${a.toNodeId}`.localeCompare(`${b.fromNodeId}->${b.toNodeId}`),
    );

  return JSON.stringify({ nodes: sortedNodes, edges: sortedEdges });
}

/**
 * Validate and idempotently seed unreviewed draft roadmaps (reviewedAt: null).
 * Preserves reviewed versions, careers.publishedRoadmapId, enrollments, topicProgress, and resources.
 */
export async function seedLaunchRoadmaps({
  db,
  roadmapsData = LAUNCH_ROADMAPS,
  expectedTopicMap = PLANNED_ROADMAP_TOPIC_MAP,
  now = new Date(),
}) {
  if (!Array.isArray(roadmapsData) || roadmapsData.length === 0) {
    throw new Error('roadmapsData must be a non-empty array.');
  }

  const careerDocs = await db.collection(CAREERS_COLLECTION).find({}).toArray();
  const careersBySlug = new Map(careerDocs.map((c) => [c.slug, c]));

  const topicDocs = await db.collection(TOPICS_COLLECTION).find({}).toArray();
  const topicsById = new Map(topicDocs.map((t) => [t._id, t]));

  const seenCareerVersionKeys = new Set();
  const preparedEntries = [];

  for (let idx = 0; idx < roadmapsData.length; idx++) {
    const def = roadmapsData[idx];
    if (!def || typeof def !== 'object') {
      throw new Error(`roadmapsData[${idx}] must be an object.`);
    }

    const { careerSlug, version, nodes, edges } = def;
    if (typeof careerSlug !== 'string' || !careersBySlug.has(careerSlug)) {
      throw new Error(`roadmapsData[${idx}] references unknown careerSlug "${careerSlug}".`);
    }
    if (!Number.isInteger(version) || version < 1) {
      throw new Error(`roadmapsData[${idx}].version must be a positive integer.`);
    }

    const dedupeKey = `${careerSlug}@${version}`;
    if (seenCareerVersionKeys.has(dedupeKey)) {
      throw new Error(`Duplicate roadmap seed definition for "${dedupeKey}".`);
    }
    seenCareerVersionKeys.add(dedupeKey);

    const expectedRequired = expectedTopicMap?.[careerSlug] || null;
    const validation = validateRoadmapGraph({
      nodes,
      edges,
      topicsById,
      expectedRequiredTopicIds: expectedRequired,
      requireCapstoneReachability: true,
    });

    preparedEntries.push({
      career: careersBySlug.get(careerSlug),
      careerSlug,
      version,
      nodes,
      edges,
      validation,
    });
  }

  await ensureRoadmapsCollection(db);
  await ensureTopicProgressCollection(db);

  const roadmapRepo = createRoadmapRepository(db);

  // Pre-check immutability across all existing reviewed versions before performing any write
  const plannedWrites = [];
  for (const entry of preparedEntries) {
    const existing = await roadmapRepo.findByCareerAndVersion(entry.career._id, entry.version);
    if (existing) {
      const sameGraph =
        normalizeGraphSnapshot(existing.nodes, existing.edges) ===
        normalizeGraphSnapshot(entry.nodes, entry.edges);

      if (existing.reviewedAt !== null) {
        if (!sameGraph) {
          throw new Error(
            `Incompatible change rejected for reviewed roadmap v${entry.version} of "${entry.careerSlug}". Author a new version instead.`,
          );
        }
        plannedWrites.push({ action: 'unchanged_reviewed', entry });
      } else {
        plannedWrites.push({ action: sameGraph ? 'unchanged_draft' : 'update_draft', entry });
      }
    } else {
      plannedWrites.push({ action: 'insert_draft', entry });
    }
  }

  const summaries = [];
  for (const { action, entry } of plannedWrites) {
    if (action === 'insert_draft') {
      await roadmapRepo.insertDraft({
        careerId: entry.career._id,
        version: entry.version,
        nodes: entry.nodes,
        edges: entry.edges,
        now,
      });
    } else if (action === 'update_draft') {
      await roadmapRepo.updateDraft({
        careerId: entry.career._id,
        version: entry.version,
        nodes: entry.nodes,
        edges: entry.edges,
        now,
      });
    }

    summaries.push({
      careerSlug: entry.careerSlug,
      version: entry.version,
      action,
      requiredTopicCount: entry.validation.requiredTopicCount,
      totalRequiredMinutes: entry.validation.totalRequiredMinutes,
      estimatedHours: entry.validation.estimatedHours,
    });
  }

  return {
    roadmapsCount: preparedEntries.length,
    summaries,
  };
}
