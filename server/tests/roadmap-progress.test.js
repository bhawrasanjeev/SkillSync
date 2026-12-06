import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { MongoClient, ObjectId } from 'mongodb';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { checkDbHealth } from '../src/config/db.js';
import { createEnrollmentRepository, ensureEnrollmentsCollection } from '../src/models/enrollmentModel.js';
import { ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import {
  TOPIC_PROGRESS_COLLECTION,
  createTopicProgressRepository,
  ensureTopicProgressCollection,
} from '../src/models/topicProgressModel.js';
import { createUserRepository, ensureUsersCollection } from '../src/models/userModel.js';
import { createDiscoveryRepository } from '../src/repositories/discoveryRepository.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';
import { getCurriculumBundle } from '../src/seeds/curriculum.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { seedLaunchRoadmaps } from '../src/seeds/roadmapRunner.js';
import { createDiscoveryService } from '../src/services/discoveryService.js';
import { createEnrollmentService } from '../src/services/enrollmentService.js';
import {
  calculateRoadmapProgress,
  computeRequiredPercentage,
  createProgressService,
} from '../src/services/progressService.js';
import { createRoadmapService } from '../src/services/roadmapService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27030;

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

describe('06B progress calculation and Continue Learning unit rules', () => {
  it('never reports 100% unless every required topic is completed and ignores optional/recommended nodes', () => {
    assert.equal(computeRequiredPercentage(0, 10), 0);
    assert.equal(computeRequiredPercentage(1, 8), 13);
    assert.equal(computeRequiredPercentage(299, 300), 99);
    assert.equal(computeRequiredPercentage(300, 300), 100);

    const nodes = [
      { nodeId: 'n1', topicId: 'git-basics', requirement: 'required', displayOrder: 1 },
      { nodeId: 'n2', topicId: 'http-api-basics', requirement: 'recommended', displayOrder: 2 },
      { nodeId: 'n3', topicId: 'docker-basics', requirement: 'optional', displayOrder: 3 },
      { nodeId: 'n4', topicId: 'python-basics', requirement: 'required', displayOrder: 4 },
    ];
    const topicsById = new Map([
      ['git-basics', { _id: 'git-basics', title: 'Git & GitHub Fundamentals' }],
      ['python-basics', { _id: 'python-basics', title: 'Python Programming Basics' }],
    ]);

    // Marking recommended & optional complete keeps required progress at 0%
    const zeroState = calculateRoadmapProgress({
      nodes,
      completedTopicIds: new Set(['http-api-basics', 'docker-basics']),
      topicsById,
      careerSlug: 'genai-llm-engineer',
    });
    assert.deepEqual(zeroState.progress, { completedRequired: 0, totalRequired: 2, percentage: 0 });
    assert.deepEqual(zeroState.continueLearning, {
      type: 'topic',
      careerSlug: 'genai-llm-engineer',
      nodeId: 'n1',
      topicId: 'git-basics',
      title: 'Git & GitHub Fundamentals',
    });

    // Completing git-basics skips straight to python-basics (skipping incomplete/completed optional)
    const halfState = calculateRoadmapProgress({
      nodes,
      completedTopicIds: new Set(['git-basics']),
      topicsById,
      careerSlug: 'genai-llm-engineer',
    });
    assert.deepEqual(halfState.progress, { completedRequired: 1, totalRequired: 2, percentage: 50 });
    assert.equal(halfState.continueLearning.topicId, 'python-basics');

    // Completing both required topics resolves Continue Learning to roadmap overview
    const doneState = calculateRoadmapProgress({
      nodes,
      completedTopicIds: new Set(['git-basics', 'python-basics']),
      topicsById,
      careerSlug: 'genai-llm-engineer',
    });
    assert.deepEqual(doneState.progress, { completedRequired: 2, totalRequired: 2, percentage: 100 });
    assert.deepEqual(doneState.continueLearning, {
      type: 'roadmap',
      careerSlug: 'genai-llm-engineer',
      nodeId: null,
      topicId: null,
      title: null,
    });
  });
});

describe('06B roadmap read, manual progress mutations, and shared-topic sync on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;
  let app;
  let studentACookie;
  let studentAId;
  let studentBCookie;
  let adminCookie;
  let careersBySlug;
  let roadmapIdsBySlug;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_06b_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-06b-mongod-'));
    mongodProc = spawn(
      MONGOD_BIN,
      ['--dbpath', dbDir, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    await waitForPort(TEST_PORT);

    client = new MongoClient(config.mongodbUri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db();

    await ensureUsersCollection(db);
    await ensureEnrollmentsCollection(db);
    await ensureRoadmapsCollection(db);
    await ensureTopicProgressCollection(db);

    const curriculum = getCurriculumBundle();
    await seedCurriculumCatalog({ db, bundle: curriculum });
    await seedLaunchRoadmaps({ db });

    await seedAdmin({
      db,
      name: '06B Admin',
      email: '06b-admin@skillsync.local',
      password: 'admin-06b-passphrase-2026',
    });

    const verifiedAt = new Date();
    // Seed verified free resources for all 29 canonical topics and mark all 4 launch roadmaps reviewed/published
    await db.collection('resources').insertMany(
      curriculum.topics.map((topic) => ({
        topicId: topic._id,
        type: 'link',
        title: `Verified Guide for ${topic._id}`,
        description: null,
        language: 'en',
        isFree: true,
        verifiedAt,
        published: true,
        sortOrder: 0,
        link: { url: `https://example.org/topics/${topic._id}`, providerName: 'SkillSync Docs' },
        createdAt: verifiedAt,
        updatedAt: verifiedAt,
      })),
    );

    const allCareers = await db.collection('careers').find({}).toArray();
    careersBySlug = new Map(allCareers.map((c) => [c.slug, c]));
    roadmapIdsBySlug = new Map();

    for (const career of allCareers) {
      const roadmapDoc = await db.collection('roadmaps').findOne({ careerId: career._id, version: 1 });
      await db.collection('roadmaps').updateOne({ _id: roadmapDoc._id }, { $set: { reviewedAt: verifiedAt } });
      await db
        .collection('careers')
        .updateOne({ _id: career._id }, { $set: { publishedRoadmapId: roadmapDoc._id } });
      roadmapIdsBySlug.set(career.slug, roadmapDoc._id);
    }

    const userRepo = createUserRepository(db);
    const discoveryRepo = createDiscoveryRepository(db);
    const enrollmentRepo = createEnrollmentRepository(db);
    const topicProgressRepo = createTopicProgressRepository(db);

    const discoveryService = createDiscoveryService({ discoveryRepo });
    const enrollmentService = createEnrollmentService({
      enrollmentRepo,
      discoveryRepo,
      topicProgressRepo,
    });
    const roadmapService = createRoadmapService({
      discoveryRepo,
      enrollmentRepo,
      topicProgressRepo,
    });
    const progressService = createProgressService({
      topicProgressRepo,
      enrollmentRepo,
      discoveryRepo,
    });

    app = createApp({
      config,
      checkDbHealth: () => checkDbHealth(client),
      userRepo,
      discoveryService,
      enrollmentService,
      roadmapService,
      progressService,
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 300, maxPerAccountIp: 150 },
    });

    const s1 = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({ name: 'Student A', email: 'student-a@skillsync.local', password: 'student-a-passphrase-2026' })
      .expect(201);
    studentACookie = s1.headers['set-cookie'][0].split(';')[0];
    studentAId = s1.body.data.user.id;

    const s2 = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({ name: 'Student B', email: 'student-b@skillsync.local', password: 'student-b-passphrase-2026' })
      .expect(201);
    studentBCookie = s2.headers['set-cookie'][0].split(';')[0];

    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({ email: '06b-admin@skillsync.local', password: 'admin-06b-passphrase-2026' })
      .expect(200);
    adminCookie = adminLogin.headers['set-cookie'][0].split(';')[0];
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('enforces student RBAC, allows unenrolled browsing, validates slugs/topics, and rejects unauthorized mutations', async () => {
    await request(app).get('/api/v1/careers/full-stack-developer/roadmap').expect(401);
    await request(app)
      .put('/api/v1/me/progress/git-basics')
      .set('Origin', config.clientOrigin)
      .expect(401);

    await request(app)
      .get('/api/v1/careers/full-stack-developer/roadmap')
      .set('Cookie', adminCookie)
      .expect(403);
    await request(app)
      .put('/api/v1/me/progress/git-basics')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(403);

    await request(app)
      .get('/api/v1/careers/INVALID_SLUG/roadmap')
      .set('Cookie', studentACookie)
      .expect(400);
    await request(app)
      .get('/api/v1/careers/non-existent/roadmap')
      .set('Cookie', studentACookie)
      .expect(404);

    // Unenrolled browsing works with enrolled: false & canMutateProgress: false
    const browseRes = await request(app)
      .get('/api/v1/careers/full-stack-developer/roadmap')
      .set('Cookie', studentACookie)
      .expect(200);
    assert.equal(browseRes.headers['cache-control'], 'no-store');
    assert.equal(browseRes.body.data.roadmap.version, 1);
    assert.equal(browseRes.body.data.roadmap.nodes.length, 10);
    assert.equal(browseRes.body.data.roadmap.edges.length, 12);
    assert.equal(
      browseRes.body.data.roadmap.edges.some(
        (e) => e.fromNodeId === 'fs-javascript' && e.toNodeId === 'fs-express',
      ),
      true,
    );
    assert.deepEqual(browseRes.body.data.enrollment, { enrolled: false, canMutateProgress: false });
    assert.deepEqual(browseRes.body.data.progress, { completedRequired: 0, totalRequired: 10, percentage: 0 });
    assert.equal(browseRes.body.data.career.requiredTopicCount, 10);
    assert.equal(browseRes.body.data.career.estimatedHours, 121);
    assert.ok(browseRes.body.data.career.onboarding.prerequisites.length >= 1);
    assert.ok(browseRes.body.data.career.onboarding.requiredTools.length >= 1);
    assert.equal(browseRes.body.data.roadmap.nodes.every((n) => n.canMutateProgress === false), true);
    assert.equal(browseRes.body.data.career.publishedRoadmapId, undefined);
    assert.equal(browseRes.body.data.roadmap.reviewedAt, undefined);

    // Enrolling in GenAI grants per-node canMutateProgress on shared topics while browsing unenrolled Data Analyst
    await request(app)
      .put(`/api/v1/me/enrollments/${careersBySlug.get('genai-llm-engineer')._id}`)
      .set('Cookie', studentBCookie)
      .set('Origin', config.clientOrigin)
      .expect(200);

    const daBrowseByStudentB = await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentBCookie)
      .expect(200);
    assert.equal(daBrowseByStudentB.body.data.enrollment.enrolled, false);
    const pyNodeB = daBrowseByStudentB.body.data.roadmap.nodes.find((n) => n.topicId === 'python-basics');
    const gitNodeB = daBrowseByStudentB.body.data.roadmap.nodes.find((n) => n.topicId === 'git-basics');
    const sqlNodeB = daBrowseByStudentB.body.data.roadmap.nodes.find((n) => n.topicId === 'sql-basics');
    assert.equal(pyNodeB.canMutateProgress, true);
    assert.equal(gitNodeB.canMutateProgress, true);
    assert.equal(sqlNodeB.canMutateProgress, false);

    // Student B can mark shared python-basics from unenrolled Data Analyst context, not sql-basics
    await request(app)
      .put('/api/v1/me/progress/python-basics')
      .set('Cookie', studentBCookie)
      .set('Origin', config.clientOrigin)
      .expect(200);
    await request(app)
      .put('/api/v1/me/progress/sql-basics')
      .set('Cookie', studentBCookie)
      .set('Origin', config.clientOrigin)
      .expect(403);
    // Clean up Student B enrollment & progress so later isolation check remains at 0%
    await request(app)
      .delete('/api/v1/me/progress/python-basics')
      .set('Cookie', studentBCookie)
      .set('Origin', config.clientOrigin)
      .expect(204);
    await request(app)
      .delete(`/api/v1/me/enrollments/${careersBySlug.get('genai-llm-engineer')._id}`)
      .set('Cookie', studentBCookie)
      .set('Origin', config.clientOrigin)
      .expect(204);

    // Invalid / nonexistent topicId returns 400 / 404
    await request(app)
      .put('/api/v1/me/progress/INVALID_TOPIC!')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(400);
    await request(app)
      .put('/api/v1/me/progress/non-existent-topic')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(404);

    // Browsing alone must NOT authorize PUT or DELETE progress mutations (403)
    await request(app)
      .put('/api/v1/me/progress/git-basics')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(403);
    await request(app)
      .delete('/api/v1/me/progress/git-basics')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(403);
  });

  it('handles concurrent completion safely, supports out-of-order completion, and synchronizes shared topics across roadmaps', async () => {
    // Student A starts active course on GenAI / LLM Engineer
    await request(app)
      .put(`/api/v1/me/enrollments/${careersBySlug.get('genai-llm-engineer')._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .send({ replaceExisting: true })
      .expect(200);

    // Verify new DevOps dependency do-ci -> do-deploy is present even when browsing unenrolled DevOps
    const devopsMapRes = await request(app)
      .get('/api/v1/careers/devops-engineer/roadmap')
      .set('Cookie', studentACookie)
      .expect(200);
    assert.equal(
      devopsMapRes.body.data.roadmap.edges.some(
        (e) => e.fromNodeId === 'do-ci' && e.toNodeId === 'do-deploy',
      ),
      true,
    );

    // 1. Concurrent completion of python-basics preserves original completedAt and avoids duplicates
    const concurrentPut = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app)
          .put('/api/v1/me/progress/python-basics')
          .set('Cookie', studentACookie)
          .set('Origin', config.clientOrigin),
      ),
    );
    const firstCompletedAt = concurrentPut[0].body.data.progress.completedAt;
    for (const res of concurrentPut) {
      assert.equal(res.status, 200);
      assert.equal(res.body.data.progress.completedAt, firstCompletedAt);
    }
    assert.equal(
      await db
        .collection(TOPIC_PROGRESS_COLLECTION)
        .countDocuments({ userId: new ObjectId(studentAId), topicId: 'python-basics' }),
      1,
    );

    // Verify python-basics updates GenAI (1/9 = 11%, skips to git-basics) AND unenrolled Data Analyst (1/8 = 13%, pandas remains false)
    const genaiAfterPy = await request(app)
      .get('/api/v1/careers/genai-llm-engineer/roadmap')
      .set('Cookie', studentACookie)
      .expect(200);
    assert.deepEqual(genaiAfterPy.body.data.progress, { completedRequired: 1, totalRequired: 9, percentage: 11 });
    assert.equal(genaiAfterPy.body.data.continueLearning.topicId, 'git-basics');

    const daAfterPy = await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentACookie)
      .expect(200);
    assert.deepEqual(daAfterPy.body.data.progress, { completedRequired: 1, totalRequired: 8, percentage: 13 });
    assert.equal(
      daAfterPy.body.data.roadmap.nodes.find((n) => n.topicId === 'data-cleaning-pandas').completed,
      false,
    );

    // 2. Completing git-basics while active in GenAI syncs ALL FOUR roadmaps immediately
    await request(app)
      .put('/api/v1/me/progress/git-basics')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(200);

    const [fsAfterGit, genaiAfterGit, devopsAfterGit, daAfterGit] = await Promise.all([
      request(app).get('/api/v1/careers/full-stack-developer/roadmap').set('Cookie', studentACookie).expect(200),
      request(app).get('/api/v1/careers/genai-llm-engineer/roadmap').set('Cookie', studentACookie).expect(200),
      request(app).get('/api/v1/careers/devops-engineer/roadmap').set('Cookie', studentACookie).expect(200),
      request(app).get('/api/v1/careers/data-analyst/roadmap').set('Cookie', studentACookie).expect(200),
    ]);
    assert.deepEqual(fsAfterGit.body.data.progress, { completedRequired: 1, totalRequired: 10, percentage: 10 });
    assert.equal(fsAfterGit.body.data.continueLearning.topicId, 'web-html-css');
    assert.deepEqual(genaiAfterGit.body.data.progress, { completedRequired: 2, totalRequired: 9, percentage: 22 });
    assert.equal(genaiAfterGit.body.data.continueLearning.topicId, 'http-api-basics');
    assert.deepEqual(devopsAfterGit.body.data.progress, { completedRequired: 1, totalRequired: 9, percentage: 11 });
    assert.equal(devopsAfterGit.body.data.continueLearning.topicId, 'linux-shell-basics');
    assert.deepEqual(daAfterGit.body.data.progress, { completedRequired: 2, totalRequired: 8, percentage: 25 });
    assert.equal(daAfterGit.body.data.continueLearning.topicId, 'spreadsheet-analysis');

    // 3. Switch active course to Full-Stack Developer (preserves shared progress!) and complete docker-basics
    await request(app)
      .put(`/api/v1/me/enrollments/${careersBySlug.get('full-stack-developer')._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .send({ replaceExisting: true })
      .expect(200);

    await request(app)
      .put('/api/v1/me/progress/docker-basics')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(200);

    const [fsAfterDocker, devopsAfterDocker, genaiAfterDocker, daAfterDocker] = await Promise.all([
      request(app).get('/api/v1/careers/full-stack-developer/roadmap').set('Cookie', studentACookie).expect(200),
      request(app).get('/api/v1/careers/devops-engineer/roadmap').set('Cookie', studentACookie).expect(200),
      request(app).get('/api/v1/careers/genai-llm-engineer/roadmap').set('Cookie', studentACookie).expect(200),
      request(app).get('/api/v1/careers/data-analyst/roadmap').set('Cookie', studentACookie).expect(200),
    ]);
    assert.deepEqual(fsAfterDocker.body.data.progress, {
      completedRequired: 2,
      totalRequired: 10,
      percentage: 20,
    });
    assert.deepEqual(devopsAfterDocker.body.data.progress, {
      completedRequired: 2,
      totalRequired: 9,
      percentage: 22,
    });
    assert.equal(genaiAfterDocker.body.data.progress.completedRequired, 2);
    assert.equal(daAfterDocker.body.data.progress.completedRequired, 2);

    // 4. Out-of-order completion: mark capstone full-stack-project directly while prior nodes incomplete
    await request(app)
      .put('/api/v1/me/progress/full-stack-project')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(200);

    // Unmark docker-basics (204, repeatable)
    await request(app)
      .delete('/api/v1/me/progress/docker-basics')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(204);
    await request(app)
      .delete('/api/v1/me/progress/docker-basics')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(204);

    // 5. User isolation: Student B remains strictly at 0% on browse without interfering with Student A
    const studentBRoadmap = await request(app)
      .get('/api/v1/careers/full-stack-developer/roadmap')
      .set('Cookie', studentBCookie)
      .expect(200);
    assert.deepEqual(studentBRoadmap.body.data.progress, { completedRequired: 0, totalRequired: 10, percentage: 0 });
  });

  it('preserves progress during unenrollment/unavailability, blocks unavailable details, and reaches 100%', async () => {
    const daCareer = careersBySlug.get('data-analyst');

    // Switch Student A to Data Analyst; previously completed python-basics & git-basics stay preserved
    await request(app)
      .put(`/api/v1/me/enrollments/${daCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .send({ replaceExisting: true })
      .expect(200);

    // Temporarily clear publishedRoadmapId on Data Analyst
    await db
      .collection('careers')
      .updateOne({ _id: daCareer._id }, { $set: { publishedRoadmapId: null } });

    // Direct roadmap read -> 404; Enrollment summary shows available: false & progress: null
    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentACookie)
      .expect(404);

    const enrollmentsUnavailable = await request(app)
      .get('/api/v1/me/enrollments')
      .set('Cookie', studentACookie)
      .expect(200);
    const daUnavailable = enrollmentsUnavailable.body.data.enrollments.find(
      (e) => e.slug === 'data-analyst',
    );
    assert.equal(daUnavailable.available, false);
    assert.equal(daUnavailable.progress, null);
    assert.equal(daUnavailable.continueLearning, null);

    // Cannot mutate data-analyst-only topic while Data Analyst is unavailable (403)
    await request(app)
      .put('/api/v1/me/progress/spreadsheet-analysis')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(403);

    // Restore publication pointer; preserved progress resumes cleanly and reaches 100%
    await db
      .collection('careers')
      .updateOne({ _id: daCareer._id }, { $set: { publishedRoadmapId: roadmapIdsBySlug.get('data-analyst') } });

    for (const topicId of [
      'spreadsheet-analysis',
      'sql-basics',
      'data-cleaning-pandas',
      'descriptive-statistics',
      'data-visualization',
      'data-analysis-project',
    ]) {
      await request(app)
        .put(`/api/v1/me/progress/${topicId}`)
        .set('Cookie', studentACookie)
        .set('Origin', config.clientOrigin)
        .expect(200);
    }

    const daCompleteRes = await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentACookie)
      .expect(200);
    assert.deepEqual(daCompleteRes.body.data.progress, {
      completedRequired: 8,
      totalRequired: 8,
      percentage: 100,
    });
    assert.deepEqual(daCompleteRes.body.data.continueLearning, {
      type: 'roadmap',
      careerSlug: 'data-analyst',
      nodeId: null,
      topicId: null,
      title: null,
    });
  });
});
