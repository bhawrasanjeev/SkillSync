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
import { ensureUsersCollection, createUserRepository } from '../src/models/userModel.js';
import { ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import { createDiscoveryRepository } from '../src/repositories/discoveryRepository.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';
import { getCurriculumBundle, PLANNED_ROADMAP_TOPIC_MAP } from '../src/seeds/curriculum.data.js';
import { getLaunchRoadmapBySlug } from '../src/seeds/roadmap.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { createDiscoveryService } from '../src/services/discoveryService.js';
import {
  collectEligibleCoveredTopicIds,
  evaluateCareerEligibility,
  isResourceEligibleForPublication,
} from '../src/services/publicationEligibilityService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27024;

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

describe('05B pure fail-closed publication eligibility rules', () => {
  const categoryId = new ObjectId();
  const careerId = new ObjectId();
  const roadmapId = new ObjectId();

  const category = { _id: categoryId, slug: 'web-development', name: 'Web Development' };
  const career = {
    _id: careerId,
    categoryId,
    slug: 'full-stack-developer',
    title: 'Full-Stack Developer',
    publishedRoadmapId: roadmapId,
  };
  const roadmap = {
    _id: roadmapId,
    careerId,
    version: 1,
    reviewedAt: new Date('2026-12-01T00:00:00Z'),
    nodes: [
      { nodeId: 'n1', topicId: 'git-basics', requirement: 'required', displayOrder: 1 },
      { nodeId: 'n2', topicId: 'http-api-basics', requirement: 'required', displayOrder: 2 },
      { nodeId: 'n3', topicId: 'docker-basics', requirement: 'optional', displayOrder: 3 },
    ],
    edges: [
      { fromNodeId: 'n1', toNodeId: 'n2' },
      { fromNodeId: 'n2', toNodeId: 'n3' },
    ],
  };
  const topicsById = new Map([
    ['git-basics', { _id: 'git-basics', estimatedMinutes: 360 }],
    ['http-api-basics', { _id: 'http-api-basics', estimatedMinutes: 360 }],
    ['docker-basics', { _id: 'docker-basics', estimatedMinutes: 540 }],
  ]);
  const coveredTopicIds = new Set(['git-basics', 'http-api-basics']);
  const fixedNow = new Date('2026-12-05T12:00:00Z');

  it('approves fully valid published careers and counts distinct required topics', () => {
    const res = evaluateCareerEligibility({
      career,
      category,
      roadmap,
      topicsById,
      coveredTopicIds,
      now: fixedNow,
    });
    assert.equal(res.eligible, true);
    assert.equal(res.requiredTopicCount, 2);
    assert.equal(res.totalMinutes, 720);
    assert.equal(res.estimatedHours, 12);
  });

  it('fails closed on null roadmap, ownership mismatch, unreviewed roadmap, invalid graph, missing topics, and uncovered resources', () => {
    assert.equal(
      evaluateCareerEligibility({
        career: { ...career, publishedRoadmapId: null },
        category,
        roadmap,
        topicsById,
        coveredTopicIds,
        now: fixedNow,
      }).reason,
      'CAREER_NOT_PUBLISHED',
    );

    assert.equal(
      evaluateCareerEligibility({
        career,
        category,
        roadmap: null,
        topicsById,
        coveredTopicIds,
        now: fixedNow,
      }).reason,
      'MISSING_ROADMAP_REFERENCE',
    );

    assert.equal(
      evaluateCareerEligibility({
        career,
        category,
        roadmap: { ...roadmap, careerId: new ObjectId() },
        topicsById,
        coveredTopicIds,
        now: fixedNow,
      }).reason,
      'ROADMAP_OWNERSHIP_MISMATCH',
    );

    // Boolean reviewed: true alone without reviewedAt MUST fail closed
    assert.equal(
      evaluateCareerEligibility({
        career,
        category,
        roadmap: {
          _id: roadmapId,
          careerId,
          version: 1,
          reviewed: true,
          reviewedAt: null,
          nodes: roadmap.nodes,
          edges: roadmap.edges,
        },
        topicsById,
        coveredTopicIds,
        now: fixedNow,
      }).reason,
      'ROADMAP_NOT_REVIEWED',
    );

    // Disconnected or cyclic graph fails closed via shared graph validator
    assert.equal(
      evaluateCareerEligibility({
        career,
        category,
        roadmap: {
          ...roadmap,
          edges: [],
        },
        topicsById,
        coveredTopicIds,
        now: fixedNow,
      }).reason,
      'INVALID_ROADMAP_GRAPH',
    );

    const missingTopicMap = new Map(topicsById);
    missingTopicMap.delete('http-api-basics');
    assert.equal(
      evaluateCareerEligibility({
        career,
        category,
        roadmap,
        topicsById: missingTopicMap,
        coveredTopicIds,
        now: fixedNow,
      }).reason,
      'INVALID_ROADMAP_GRAPH',
    );

    assert.equal(
      evaluateCareerEligibility({
        career,
        category,
        roadmap,
        topicsById,
        coveredTopicIds: new Set(['git-basics']),
        now: fixedNow,
      }).reason,
      'INSUFFICIENT_RESOURCE_COVERAGE',
    );
  });

  it('enforces verifiedAt timestamp contract and 30-day video provider metadata freshness', () => {
    const now = new Date('2026-12-05T12:00:00Z');
    const freshDate = new Date('2026-11-20T12:00:00Z');
    const staleDate = new Date('2026-11-01T12:00:00Z'); // 34 days old

    assert.equal(
      isResourceEligibleForPublication(
        { topicId: 'git-basics', type: 'link', published: true, isFree: true, verified: true, verifiedAt: null },
        now,
      ),
      false,
    );

    assert.equal(
      isResourceEligibleForPublication(
        {
          topicId: 'git-basics',
          type: 'video',
          published: true,
          isFree: true,
          verifiedAt: freshDate,
          video: { embeddable: true, metadataFetchedAt: staleDate },
        },
        now,
      ),
      false,
    );

    assert.equal(
      isResourceEligibleForPublication(
        {
          topicId: 'git-basics',
          type: 'video',
          published: true,
          isFree: true,
          verifiedAt: freshDate,
          video: { embeddable: false, metadataFetchedAt: freshDate },
        },
        now,
      ),
      false,
    );

    const covered = collectEligibleCoveredTopicIds(
      [
        {
          topicId: 'git-basics',
          type: 'video',
          published: true,
          isFree: true,
          verifiedAt: freshDate,
          video: { embeddable: true, metadataFetchedAt: freshDate },
        },
        {
          topicId: 'http-api-basics',
          type: 'link',
          published: true,
          isFree: true,
          verifiedAt: freshDate,
          metadataExpiresAt: new Date('2026-12-04T00:00:00Z'),
        },
      ],
      now,
    );

    assert.equal(covered.has('git-basics'), true);
    assert.equal(covered.has('http-api-basics'), false);
  });
});

describe('05B authenticated career discovery APIs on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;
  let app;
  let studentCookie;
  let adminCookie;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_05b_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-05b-mongod-'));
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
    await seedCurriculumCatalog({ db, bundle: getCurriculumBundle() });

    await seedAdmin({
      db,
      name: 'Discovery Test Admin',
      email: 'discovery-admin@skillsync.local',
      password: 'admin-discovery-passphrase-2026',
    });

    const userRepo = createUserRepository(db);
    const discoveryRepo = createDiscoveryRepository(db);
    const discoveryService = createDiscoveryService({ discoveryRepo });

    app = createApp({
      config,
      checkDbHealth: () => checkDbHealth(client),
      userRepo,
      discoveryService,
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 200, maxPerAccountIp: 50 },
    });

    const signupRes = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: 'Discovery Student',
        email: 'discovery-student@skillsync.local',
        password: 'student-discovery-passphrase-2026',
      })
      .expect(201);
    studentCookie = signupRes.headers['set-cookie'][0].split(';')[0];

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: 'discovery-admin@skillsync.local',
        password: 'admin-discovery-passphrase-2026',
      })
      .expect(200);
    adminCookie = adminLoginRes.headers['set-cookie'][0].split(';')[0];
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('rejects unauthenticated requests (401) and non-student roles (403)', async () => {
    await request(app).get('/api/v1/categories').expect(401);
    await request(app).get('/api/v1/categories/web-development/careers').expect(401);
    await request(app).get('/api/v1/careers/full-stack-developer').expect(401);

    const adminCatRes = await request(app)
      .get('/api/v1/categories')
      .set('Cookie', adminCookie)
      .expect(403);
    assert.equal(adminCatRes.body.error.code, 'FORBIDDEN');

    await request(app)
      .get('/api/v1/categories/web-development/careers')
      .set('Cookie', adminCookie)
      .expect(403);
    await request(app)
      .get('/api/v1/careers/full-stack-developer')
      .set('Cookie', adminCookie)
      .expect(403);
  });

  it('hides all seeded unpublished careers and empty categories fail-closed before roadmap/resource fixtures exist', async () => {
    const res = await request(app)
      .get('/api/v1/categories')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.deepEqual(res.body.data.categories, []);

    await request(app)
      .get('/api/v1/categories/web-development/careers')
      .set('Cookie', studentCookie)
      .expect(404);
    await request(app)
      .get('/api/v1/careers/full-stack-developer')
      .set('Cookie', studentCookie)
      .expect(404);
  });

  it('validates invalid slugs (400) and nonexistent slugs (404)', async () => {
    const badCat = await request(app)
      .get('/api/v1/categories/INVALID_SLUG!/careers')
      .set('Cookie', studentCookie)
      .expect(400);
    assert.equal(badCat.body.error.code, 'VALIDATION_ERROR');

    const badCareer = await request(app)
      .get('/api/v1/careers/BAD_CAREER')
      .set('Cookie', studentCookie)
      .expect(400);
    assert.equal(badCareer.body.error.code, 'VALIDATION_ERROR');

    await request(app)
      .get('/api/v1/categories/non-existent-category/careers')
      .set('Cookie', studentCookie)
      .expect(404);
    await request(app)
      .get('/api/v1/careers/non-existent-career')
      .set('Cookie', studentCookie)
      .expect(404);
  });

  it('exposes only fully eligible careers, hides categories without eligible careers, and calculates runtime duration', async () => {
    const fsCareer = await db.collection('careers').findOne({ slug: 'full-stack-developer' });
    const genaiCareer = await db.collection('careers').findOne({ slug: 'genai-llm-engineer' });
    const devopsCareer = await db.collection('careers').findOne({ slug: 'devops-engineer' });

    const fsRoadmapId = new ObjectId();
    const genaiRoadmapId = new ObjectId();
    const missingRoadmapId = new ObjectId();

    const fsLaunch = getLaunchRoadmapBySlug('full-stack-developer');
    const genaiLaunch = getLaunchRoadmapBySlug('genai-llm-engineer');
    const reviewedAt = new Date();

    await ensureRoadmapsCollection(db);
    await db.collection('roadmaps').insertMany([
      {
        _id: fsRoadmapId,
        careerId: fsCareer._id,
        version: 1,
        nodes: fsLaunch.nodes,
        edges: fsLaunch.edges,
        reviewedAt,
        createdAt: reviewedAt,
        updatedAt: reviewedAt,
      },
      {
        _id: genaiRoadmapId,
        careerId: genaiCareer._id,
        version: 1,
        nodes: genaiLaunch.nodes,
        edges: genaiLaunch.edges,
        reviewedAt,
        createdAt: reviewedAt,
        updatedAt: reviewedAt,
      },
    ]);

    await db
      .collection('careers')
      .updateOne({ _id: fsCareer._id }, { $set: { publishedRoadmapId: fsRoadmapId } });
    await db
      .collection('careers')
      .updateOne({ _id: genaiCareer._id }, { $set: { publishedRoadmapId: genaiRoadmapId } });
    // devops points to a missing roadmap document
    await db
      .collection('careers')
      .updateOne({ _id: devopsCareer._id }, { $set: { publishedRoadmapId: missingRoadmapId } });

    // Verified, published, free resources for ALL 10 Full-Stack topics
    // GenAI intentionally gives 'rag-project' an unverified/no-timestamp resource so coverage fails closed
    const fsResources = PLANNED_ROADMAP_TOPIC_MAP['full-stack-developer'].map((topicId) => ({
      topicId,
      type: 'link',
      title: `Verified free guide for ${topicId}`,
      description: null,
      language: 'en',
      isFree: true,
      verifiedAt: reviewedAt,
      published: true,
      sortOrder: 0,
      link: { url: `https://developer.mozilla.org/en-US/docs/${topicId}`, providerName: 'MDN' },
      createdAt: reviewedAt,
      updatedAt: reviewedAt,
    }));
    await db.collection('resources').insertMany([
      ...fsResources,
      // Give GenAI's rag-project only an unverified (verifiedAt: null) resource so coverage fails closed
      {
        topicId: 'rag-project',
        type: 'link',
        title: 'Unverified draft guide',
        description: null,
        language: 'en',
        isFree: true,
        verifiedAt: null,
        published: true,
        sortOrder: 0,
        link: { url: 'https://example.org/rag-project-draft', providerName: 'Example' },
        createdAt: reviewedAt,
        updatedAt: reviewedAt,
      },
    ]);

    // 1. Only Web Development is visible; AI (insufficient coverage), DevOps (missing roadmap), Data (null roadmap) are hidden
    const catRes = await request(app)
      .get('/api/v1/categories')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(catRes.body.data.categories.length, 1);
    assert.equal(catRes.body.data.categories[0].slug, 'web-development');
    assert.equal(catRes.body.data.categories[0].careerCount, 1);

    // 2. Category careers listing returns Full-Stack Developer with derived 121h / 10 required topics
    const catCareersRes = await request(app)
      .get('/api/v1/categories/web-development/careers')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(catCareersRes.body.data.category.slug, 'web-development');
    assert.equal(catCareersRes.body.data.careers.length, 1);
    assert.deepEqual(
      {
        slug: catCareersRes.body.data.careers[0].slug,
        requiredTopicCount: catCareersRes.body.data.careers[0].requiredTopicCount,
        estimatedMinutes: catCareersRes.body.data.careers[0].estimatedMinutes,
        estimatedHours: catCareersRes.body.data.careers[0].estimatedHours,
      },
      {
        slug: 'full-stack-developer',
        requiredTopicCount: 10,
        estimatedMinutes: 7260,
        estimatedHours: 121,
      },
    );

    // 3. Career overview returns full onboarding and derived duration
    const overviewRes = await request(app)
      .get('/api/v1/careers/full-stack-developer')
      .set('Cookie', studentCookie)
      .expect(200);
    const { career } = overviewRes.body.data;
    assert.equal(career.slug, 'full-stack-developer');
    assert.equal(career.category.slug, 'web-development');
    assert.equal(career.estimatedHours, 121);
    assert.equal(career.requiredTopicCount, 10);
    assert.ok(career.onboarding.prerequisites.length >= 1);
    assert.ok(career.onboarding.requiredTools.length >= 1);
    assert.ok(career.onboarding.howToFollow.length >= 10);
    assert.equal(career.publishedRoadmapId, undefined);

    // 4. Ineligible categories & careers fail closed with 404
    await request(app)
      .get('/api/v1/categories/artificial-intelligence/careers')
      .set('Cookie', studentCookie)
      .expect(404);
    await request(app)
      .get('/api/v1/careers/genai-llm-engineer')
      .set('Cookie', studentCookie)
      .expect(404);
    await request(app)
      .get('/api/v1/careers/devops-engineer')
      .set('Cookie', studentCookie)
      .expect(404);
    await request(app)
      .get('/api/v1/careers/data-analyst')
      .set('Cookie', studentCookie)
      .expect(404);
  });
});
