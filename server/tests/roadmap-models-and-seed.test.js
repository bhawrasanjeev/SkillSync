import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { MongoClient, ObjectId } from 'mongodb';
import { ENROLLMENTS_COLLECTION, ensureEnrollmentsCollection } from '../src/models/enrollmentModel.js';
import { ROADMAPS_COLLECTION, ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import { TOPIC_PROGRESS_COLLECTION, ensureTopicProgressCollection } from '../src/models/topicProgressModel.js';
import { createDiscoveryRepository } from '../src/repositories/discoveryRepository.js';
import { getCurriculumBundle, PLANNED_ROADMAP_TOPIC_MAP } from '../src/seeds/curriculum.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { LAUNCH_ROADMAPS } from '../src/seeds/roadmap.data.js';
import { seedLaunchRoadmaps } from '../src/seeds/roadmapRunner.js';
import { evaluateCareersCatalog } from '../src/services/publicationEligibilityService.js';
import { validateRoadmapGraph } from '../src/validators/roadmapGraphValidator.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27028;

async function waitForPort(port, host = '127.0.0.1', retries = 40) {
  for (let i = 0; i < retries; i++) {
    const ready = await new Promise((resolve) => {
      const socket = net.createConnection({ port, host });
      socket.once('connect', () => {
        socket.end();
        resolve(true);
      });
      socket.once('error', () => resolve(false));
    });
    if (ready) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Temporary test mongod did not listen on port ${port}`);
}

describe('06A roadmap graph validator (unit)', () => {
  const curriculum = getCurriculumBundle();
  const topicsById = new Map(curriculum.topics.map((t) => [t._id, t]));

  it('validates all four launch roadmaps, canonical memberships, capstone reachability, and durations', () => {
    const durations = {};
    for (const def of LAUNCH_ROADMAPS) {
      const res = validateRoadmapGraph({
        nodes: def.nodes,
        edges: def.edges,
        topicsById,
        expectedRequiredTopicIds: PLANNED_ROADMAP_TOPIC_MAP[def.careerSlug],
        requireCapstoneReachability: true,
      });
      assert.equal(res.valid, true);
      durations[def.careerSlug] = {
        requiredTopicCount: res.requiredTopicCount,
        totalRequiredMinutes: res.totalRequiredMinutes,
        estimatedHours: res.estimatedHours,
      };
    }

    assert.deepEqual(durations, {
      'full-stack-developer': { requiredTopicCount: 10, totalRequiredMinutes: 7260, estimatedHours: 121 },
      'genai-llm-engineer': { requiredTopicCount: 9, totalRequiredMinutes: 5700, estimatedHours: 95 },
      'devops-engineer': { requiredTopicCount: 9, totalRequiredMinutes: 5100, estimatedHours: 85 },
      'data-analyst': { requiredTopicCount: 8, totalRequiredMinutes: 5220, estimatedHours: 87 },
    });
  });

  it('rejects duplicate nodes, duplicate topics, missing topics, bad edges, self-loops, cycles, bad displayOrder, and disconnected nodes', () => {
    const base = {
      nodes: [
        { nodeId: 'n1', topicId: 'git-basics', requirement: 'required', displayOrder: 1 },
        { nodeId: 'n2', topicId: 'http-api-basics', requirement: 'required', displayOrder: 2 },
        { nodeId: 'n3', topicId: 'full-stack-project', requirement: 'required', displayOrder: 3 },
      ],
      edges: [
        { fromNodeId: 'n1', toNodeId: 'n2' },
        { fromNodeId: 'n2', toNodeId: 'n3' },
      ],
    };

    // Duplicate nodeId
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: [
            ...base.nodes,
            { nodeId: 'n1', topicId: 'docker-basics', requirement: 'required', displayOrder: 4 },
          ],
          edges: base.edges,
          topicsById,
        }),
      /Duplicate nodeId/,
    );

    // Duplicate canonical topicId
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: [
            ...base.nodes,
            { nodeId: 'n4', topicId: 'git-basics', requirement: 'optional', displayOrder: 4 },
          ],
          edges: base.edges,
          topicsById,
        }),
      /Duplicate canonical topicId/,
    );

    // Missing canonical topic ref
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: [
            base.nodes[0],
            { nodeId: 'n2', topicId: 'non-existent-topic', requirement: 'required', displayOrder: 2 },
            base.nodes[2],
          ],
          edges: base.edges,
          topicsById,
        }),
      /missing canonical topic/,
    );

    // Invalid requirement classification
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: [
            { nodeId: 'n1', topicId: 'git-basics', requirement: 'bonus', displayOrder: 1 },
            base.nodes[1],
          ],
          edges: [{ fromNodeId: 'n1', toNodeId: 'n2' }],
          topicsById,
        }),
      /requirement "bonus" is invalid/,
    );

    // Unknown edge endpoint
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: base.nodes,
          edges: [...base.edges, { fromNodeId: 'n1', toNodeId: 'ghost-node' }],
          topicsById,
        }),
      /unknown node endpoint/,
    );

    // Self-referencing edge
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: base.nodes,
          edges: [...base.edges, { fromNodeId: 'n1', toNodeId: 'n1' }],
          topicsById,
        }),
      /self-referencing edge/,
    );

    // Duplicate edge
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: base.nodes,
          edges: [...base.edges, { fromNodeId: 'n1', toNodeId: 'n2' }],
          topicsById,
        }),
      /Duplicate edge/,
    );

    // Cycle detection
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: base.nodes,
          edges: [...base.edges, { fromNodeId: 'n3', toNodeId: 'n1' }],
          topicsById,
        }),
      /contains a cycle/,
    );

    // Acyclic edge pointing backwards against displayOrder
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: [
            { nodeId: 'n1', topicId: 'git-basics', requirement: 'required', displayOrder: 2 },
            { nodeId: 'n2', topicId: 'http-api-basics', requirement: 'required', displayOrder: 1 },
            base.nodes[2],
          ],
          edges: base.edges,
          topicsById,
        }),
      /displayOrder violation/,
    );

    // Disconnected required node cannot reach capstone
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: base.nodes,
          edges: [{ fromNodeId: 'n2', toNodeId: 'n3' }],
          topicsById,
          requireCapstoneReachability: true,
        }),
      /disconnected or cannot reach capstone/,
    );

    // Non-positive topic learning estimate
    const badEstimateTopics = new Map(topicsById);
    badEstimateTopics.set('git-basics', { _id: 'git-basics', estimatedMinutes: 0 });
    assert.throws(
      () =>
        validateRoadmapGraph({
          nodes: base.nodes,
          edges: base.edges,
          topicsById: badEstimateTopics,
        }),
      /positive integer estimatedMinutes/,
    );
  });
});

describe('06A roadmaps & topicProgress models, indexes, and idempotent seed runner', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-06a-mongod-'));
    mongodProc = spawn(
      MONGOD_BIN,
      ['--dbpath', dbDir, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    await waitForPort(TEST_PORT);

    client = new MongoClient(`mongodb://127.0.0.1:${TEST_PORT}/skillsync_06a_test`, {
      serverSelectionTimeoutMS: 5000,
    });
    await client.connect();
    db = client.db();

    await seedCurriculumCatalog({ db, bundle: getCurriculumBundle() });
    await ensureRoadmapsCollection(db);
    await ensureTopicProgressCollection(db);
    await ensureEnrollmentsCollection(db);
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('enforces roadmaps and topicProgress native $jsonSchema and unique/lookup indexes', async () => {
    const roadmapIndexes = await db.collection(ROADMAPS_COLLECTION).indexes();
    assert.equal(roadmapIndexes.find((i) => i.name === 'uniq_roadmaps_career_version')?.unique, true);
    assert.ok(roadmapIndexes.find((i) => i.name === 'idx_roadmaps_nodes_topic'));

    const progressIndexes = await db.collection(TOPIC_PROGRESS_COLLECTION).indexes();
    assert.equal(progressIndexes.find((i) => i.name === 'uniq_topic_progress_user_topic')?.unique, true);

    // Reject redundant roadmap active/published/manuallyUnpublished flags
    await assert.rejects(() =>
      db.collection(ROADMAPS_COLLECTION).insertOne({
        careerId: new ObjectId(),
        version: 1,
        active: true,
        nodes: [{ nodeId: 'n1', topicId: 'git-basics', requirement: 'required', displayOrder: 1 }],
        edges: [],
        reviewedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    // Reject topicProgress containing careerId or progress percentages
    await assert.rejects(() =>
      db.collection(TOPIC_PROGRESS_COLLECTION).insertOne({
        userId: new ObjectId(),
        careerId: new ObjectId(),
        topicId: 'git-basics',
        completedAt: new Date(),
      }),
    );

    // Enforce unique (userId, topicId) in topicProgress
    const sampleUserId = new ObjectId();
    await db.collection(TOPIC_PROGRESS_COLLECTION).insertOne({
      userId: sampleUserId,
      topicId: 'git-basics',
      completedAt: new Date(),
    });
    await assert.rejects(() =>
      db.collection(TOPIC_PROGRESS_COLLECTION).insertOne({
        userId: sampleUserId,
        topicId: 'git-basics',
        completedAt: new Date(),
      }),
    );
    await db.collection(TOPIC_PROGRESS_COLLECTION).deleteMany({ userId: sampleUserId });
  });

  it('seeds all 4 draft roadmaps idempotently without writing fake progress or exposing student visibility', async () => {
    const userId = new ObjectId();
    const fullStackCareer = await db.collection('careers').findOne({ slug: 'full-stack-developer' });

    // Pre-existing enrollment, progress, and resource records must remain untouched
    await db.collection(ENROLLMENTS_COLLECTION).insertOne({
      userId,
      careerId: fullStackCareer._id,
      active: true,
      enrolledAt: new Date(),
      unenrolledAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection(TOPIC_PROGRESS_COLLECTION).insertOne({
      userId,
      topicId: 'git-basics',
      completedAt: new Date(),
    });
    await db.collection('resources').insertOne({
      topicId: 'git-basics',
      type: 'link',
      title: 'Existing curated Git resource',
      description: null,
      language: 'en',
      isFree: true,
      verifiedAt: new Date(),
      published: true,
      sortOrder: 0,
      link: { url: 'https://git-scm.com/docs', providerName: 'Git Docs' },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const first = await seedLaunchRoadmaps({ db });
    assert.equal(first.roadmapsCount, 4);
    assert.equal(await db.collection(ROADMAPS_COLLECTION).countDocuments(), 4);

    // Every seeded roadmap is an unreviewed draft; all careers remain unpublished
    const roadmaps = await db.collection(ROADMAPS_COLLECTION).find({}).toArray();
    for (const r of roadmaps) {
      assert.equal(r.version, 1);
      assert.equal(r.reviewedAt, null);
      assert.equal(r.active, undefined);
      assert.equal(r.published, undefined);
      assert.equal(r.manuallyUnpublished, undefined);
    }
    const careers = await db.collection('careers').find({}).toArray();
    assert.equal(careers.every((c) => c.publishedRoadmapId === null), true);

    // No artificial student progress rows created; existing student/resource state intact
    assert.equal(await db.collection(TOPIC_PROGRESS_COLLECTION).countDocuments(), 1);
    assert.equal(await db.collection(ENROLLMENTS_COLLECTION).countDocuments(), 1);
    assert.equal(await db.collection('resources').countDocuments(), 1);

    // Verify drafted roadmaps remain completely inaccessible to students via eligibility evaluator
    const discoveryRepo = createDiscoveryRepository(db);
    const categories = await discoveryRepo.listCategories();
    const categoriesById = new Map(categories.map((c) => [String(c._id), c]));
    const evaluations = await evaluateCareersCatalog({ careers, categoriesById, discoveryRepo });
    assert.equal(evaluations.every((e) => e.eligible === false), true);

    // Idempotent second run changes nothing
    const second = await seedLaunchRoadmaps({ db });
    assert.equal(second.roadmapsCount, 4);
    assert.equal(second.summaries.every((s) => s.action === 'unchanged_draft'), true);
    assert.equal(await db.collection(ROADMAPS_COLLECTION).countDocuments(), 4);
  });

  it('preserves reviewed roadmaps on identical rerun and rejects mutations to reviewed versions', async () => {
    const fsCareer = await db.collection('careers').findOne({ slug: 'full-stack-developer' });
    const reviewedDate = new Date();
    const reviewedRoadmap = await db
      .collection(ROADMAPS_COLLECTION)
      .findOne({ careerId: fsCareer._id, version: 1 });

    await db
      .collection(ROADMAPS_COLLECTION)
      .updateOne({ _id: reviewedRoadmap._id }, { $set: { reviewedAt: reviewedDate } });
    await db
      .collection('careers')
      .updateOne({ _id: fsCareer._id }, { $set: { publishedRoadmapId: reviewedRoadmap._id } });

    // Identical rerun leaves reviewed roadmap and publishedRoadmapId intact
    const rerun = await seedLaunchRoadmaps({ db });
    const fsSummary = rerun.summaries.find((s) => s.careerSlug === 'full-stack-developer');
    assert.equal(fsSummary.action, 'unchanged_reviewed');

    const fsCareerAfter = await db.collection('careers').findOne({ _id: fsCareer._id });
    assert.equal(String(fsCareerAfter.publishedRoadmapId), String(reviewedRoadmap._id));

    // Attempting to alter a reviewed roadmap version must fail closed without overwriting
    const modifiedRoadmaps = LAUNCH_ROADMAPS.map((item) =>
      item.careerSlug === 'full-stack-developer'
        ? {
            ...item,
            edges: item.edges.filter(
              (e) => !(e.fromNodeId === 'fs-git' && e.toNodeId === 'fs-http-api'),
            ),
          }
        : item,
    );

    await assert.rejects(
      () => seedLaunchRoadmaps({ db, roadmapsData: modifiedRoadmaps }),
      /Incompatible change rejected for reviewed roadmap v1/,
    );

    const unchangedDoc = await db
      .collection(ROADMAPS_COLLECTION)
      .findOne({ _id: reviewedRoadmap._id });
    assert.equal(unchangedDoc.edges.length, reviewedRoadmap.edges.length);
  });
});
