import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { checkDbHealth } from '../src/config/db.js';
import { ensureCareersCollection } from '../src/models/careerModel.js';
import { ensureCategoriesCollection } from '../src/models/categoryModel.js';
import { ensureEnrollmentsCollection } from '../src/models/enrollmentModel.js';
import {
  RESOURCES_COLLECTION,
  createResourceRepository,
  ensureResourcesCollection,
} from '../src/models/resourceModel.js';
import { ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import { ensureTopicsCollection } from '../src/models/topicModel.js';
import {
  TOPIC_PROGRESS_COLLECTION,
  createTopicProgressRepository,
  ensureTopicProgressCollection,
} from '../src/models/topicProgressModel.js';
import { createEnrollmentRepository } from '../src/models/enrollmentModel.js';
import { createUserRepository, ensureUsersCollection } from '../src/models/userModel.js';
import { createDiscoveryRepository } from '../src/repositories/discoveryRepository.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';
import { PLANNED_ROADMAP_TOPIC_MAP, getCurriculumBundle } from '../src/seeds/curriculum.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { seedLaunchRoadmaps } from '../src/seeds/roadmapRunner.js';
import { createAdminInventoryService } from '../src/services/adminInventoryService.js';
import { createAdminResourceService } from '../src/services/adminResourceService.js';
import { createDiscoveryService } from '../src/services/discoveryService.js';
import { createEnrollmentService } from '../src/services/enrollmentService.js';
import { createProgressService } from '../src/services/progressService.js';
import { createRoadmapOperatorService } from '../src/services/roadmapOperatorService.js';
import { createRoadmapService } from '../src/services/roadmapService.js';
import { createYouTubeMaintenanceService } from '../src/services/youtubeMaintenanceService.js';
import { createYouTubeService } from '../src/services/youtubeService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27034;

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

describe('07B resource CRUD, verification, YouTube maintenance & operator publication on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;
  let app;
  let studentCookie;
  let adminCookie;
  let currentNow;
  let youtubeBehavior;
  let resourceRepo;
  let youtubeService;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_07b_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    currentNow = new Date('2026-12-05T12:00:00Z');
    youtubeBehavior = { mode: 'ok', videoMap: new Map() };

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-mongo-07b-'));
    mongodProc = spawn(
      MONGOD_BIN,
      ['--dbpath', dbDir, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
      { stdio: 'ignore' },
    );

    await waitForPort(TEST_PORT);
    client = new MongoClient(config.mongodbUri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db();

    await ensureUsersCollection(db);
    await ensureCategoriesCollection(db);
    await ensureTopicsCollection(db);
    await ensureCareersCollection(db);
    await ensureRoadmapsCollection(db);
    await ensureEnrollmentsCollection(db);
    await ensureTopicProgressCollection(db);
    await ensureResourcesCollection(db);

    await seedCurriculumCatalog({ db, bundle: getCurriculumBundle() });
    await seedLaunchRoadmaps({ db });
    await seedAdmin({
      db,
      name: '07B Admin',
      email: '07b-admin@skillsync.local',
      password: 'admin-07b-passphrase-2026',
    });

    const userRepo = createUserRepository(db);
    const discoveryRepo = createDiscoveryRepository(db);
    const enrollmentRepo = createEnrollmentRepository(db);
    const topicProgressRepo = createTopicProgressRepository(db);
    resourceRepo = createResourceRepository(db);

    youtubeService = createYouTubeService({
      apiKey: 'mock-07b-api-key',
      getNow: () => currentNow,
      fetchImpl: async (url) => {
        const parsed = new URL(url);
        const videoId = parsed.searchParams.get('id');

        if (youtubeBehavior.mode === 'timeout') {
          const e = new Error('Timed out');
          e.name = 'TimeoutError';
          throw e;
        }
        if (youtubeBehavior.mode === 'quota') {
          return new Response(
            JSON.stringify({ error: { errors: [{ reason: 'quotaExceeded' }] } }),
            { status: 403 },
          );
        }
        if (youtubeBehavior.mode === 'deleted' || youtubeBehavior.deletedIds?.has(videoId)) {
          return new Response(JSON.stringify({ items: [] }), { status: 200 });
        }

        const override = youtubeBehavior.videoMap.get(videoId) || {};
        return new Response(
          JSON.stringify({
            items: [
              {
                id: videoId,
                snippet: {
                  title: override.title || `Mock Video ${videoId}`,
                  channelTitle: override.channelName || 'Mock Channel',
                  thumbnails: {
                    high: { url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` },
                  },
                },
                contentDetails: { duration: override.durationIso || 'PT10M15S' },
                status: {
                  privacyStatus: 'public',
                  uploadStatus: 'processed',
                  embeddable: override.embeddable !== undefined ? override.embeddable : true,
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const discoveryService = createDiscoveryService({ discoveryRepo, getNow: () => currentNow });
    const enrollmentService = createEnrollmentService({
      enrollmentRepo,
      discoveryRepo,
      topicProgressRepo,
      getNow: () => currentNow,
    });
    const roadmapService = createRoadmapService({
      discoveryRepo,
      enrollmentRepo,
      topicProgressRepo,
      getNow: () => currentNow,
    });
    const progressService = createProgressService({
      topicProgressRepo,
      enrollmentRepo,
      discoveryRepo,
      getNow: () => currentNow,
    });
    const adminInventoryService = createAdminInventoryService({
      discoveryRepo,
      resourceRepo,
      getNow: () => currentNow,
    });
    const adminResourceService = createAdminResourceService({
      resourceRepo,
      youtubeService,
      getNow: () => currentNow,
    });

    app = createApp({
      config,
      checkDbHealth: () => checkDbHealth(),
      userRepo,
      discoveryService,
      enrollmentService,
      roadmapService,
      progressService,
      adminInventoryService,
      adminResourceService,
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 500, maxPerAccountIp: 250 },
      youtubePreviewRateOptions: { windowMs: 60_000, maxRequests: 10 },
      getNow: () => currentNow,
    });

    const signupRes = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: '07B Student',
        email: '07b-student@skillsync.local',
        password: 'student-07b-passphrase-2026',
      })
      .expect(201);
    studentCookie = signupRes.headers['set-cookie'];

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: '07b-admin@skillsync.local',
        password: 'admin-07b-passphrase-2026',
      })
      .expect(200);
    adminCookie = adminLoginRes.headers['set-cookie'];
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('enforces auth, RBAC, CSRF origin,Cache-Control, rejects PATCH publication route, and blocks unexpected/server-controlled fields', async () => {
    // 1. Ensure removed PATCH /careers/:id/publication endpoint does not exist
    const careerDoc = await db.collection('careers').findOne({ slug: 'data-analyst' });
    await request(app)
      .patch(`/api/v1/admin/careers/${careerDoc._id}/publication`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ action: 'publish' })
      .expect(404);

    // 2. Unauthenticated, student 403, and CSRF origin rejection on write endpoints
    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Origin', config.clientOrigin)
      .send({ type: 'note', title: 'Test', language: 'en', isFree: true, note: { content: 'abc' } })
      .expect(401);

    const forbidden = await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({ type: 'note', title: 'Test', language: 'en', isFree: true, note: { content: 'abc' } })
      .expect(403);
    assert.equal(forbidden.headers['cache-control'], 'no-store');

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', 'https://evil.example')
      .send({ type: 'note', title: 'Test', language: 'en', isFree: true, note: { content: 'abc' } })
      .expect(403);

    // 3. Reject pdf/image creation in 07B & unexpected/server-controlled fields
    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        type: 'pdf',
        title: 'PDF Upload Not Yet Supported',
        language: 'en',
        isFree: true,
        file: {
          storageProvider: 'cloudinary',
          assetId: 'asset-test-pdf-1',
          publicId: 'skillsync/topics/git-basics/test',
          resourceType: 'raw',
          deliveryType: 'authenticated',
          format: 'pdf',
          originalName: 'test.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
        },
      })
      .expect(400);

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        type: 'link',
        title: 'Spoofed Verified Link',
        language: 'en',
        isFree: true,
        verifiedAt: new Date().toISOString(),
        link: { url: 'https://git-scm.com/doc', providerName: 'Git' },
      })
      .expect(400);

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        type: 'video',
        title: 'Client Forged Video Metadata',
        language: 'en',
        isFree: true,
        video: {
          originalUrl: 'https://youtu.be/dQw4w9WgXcQ',
          embeddable: true,
          channelName: 'Forged Channel',
        },
      })
      .expect(400);
  });

  it('supports YouTube preview without DB write, CRUD lifecycle, verification concurrency, duplicate 409, and cross-topic sharing', async () => {
    // Preview YouTube video without creating a resource
    const previewRes = await request(app)
      .post('/api/v1/admin/videos/metadata')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ originalUrl: 'https://youtu.be/dQw4w9WgXcQ' })
      .expect(200);
    assert.equal(previewRes.body.data.preview.videoId, 'dQw4w9WgXcQ');
    assert.equal(await db.collection(RESOURCES_COLLECTION).countDocuments({}), 0);

    // Reject non-embeddable video creation
    youtubeBehavior.videoMap.set('badEmbed_01', { embeddable: false });
    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        type: 'video',
        title: 'Blocked Video',
        language: 'en',
        isFree: true,
        video: { originalUrl: 'https://www.youtube.com/watch?v=badEmbed_01' },
      })
      .expect(422);

    // Create legitimate educational JSX plain-text note & video under git-basics
    const createNoteRes = await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        type: 'note',
        title: 'Git & Semantic UI Notes',
        language: 'en',
        isFree: true,
        sortOrder: 1,
        note: { content: 'Commit clean UI like <button type="button">Save</button> incrementally.' },
      })
      .expect(201);
    const noteId = createNoteRes.body.data.resource.id;
    assert.equal(createNoteRes.body.data.resource.verifiedAt, null);
    assert.equal(createNoteRes.body.data.resource.published, false);
    assert.equal(createNoteRes.body.data.resource.contentRevision, 1);

    // Cannot publish unverified resource
    await request(app)
      .patch(`/api/v1/admin/resources/${noteId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ published: true })
      .expect(400);

    // Cannot change immutable type or topicId
    await request(app)
      .patch(`/api/v1/admin/resources/${noteId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ type: 'link' })
      .expect(400);

    // Verify revision 1 via POST /verify -> succeeds 200; stale revision fails 409
    await request(app)
      .post(`/api/v1/admin/resources/${noteId}/verify`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 99 })
      .expect(409);

    const verifiedNoteRes = await request(app)
      .post(`/api/v1/admin/resources/${noteId}/verify`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 1 })
      .expect(200);
    assert.ok(verifiedNoteRes.body.data.resource.verifiedAt);

    // Publish verified resource -> 200
    await request(app)
      .patch(`/api/v1/admin/resources/${noteId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ published: true })
      .expect(200);

    // Harmless sortOrder update preserves verifiedAt & published & revision
    const sortUpdateRes = await request(app)
      .patch(`/api/v1/admin/resources/${noteId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ sortOrder: 4 })
      .expect(200);
    assert.ok(sortUpdateRes.body.data.resource.verifiedAt);
    assert.equal(sortUpdateRes.body.data.resource.published, true);
    assert.equal(sortUpdateRes.body.data.resource.contentRevision, 1);

    // Concurrency test: content edit races against stale verify on revision 1
    const [editOutcome, staleVerifyOutcome] = await Promise.all([
      request(app)
        .patch(`/api/v1/admin/resources/${noteId}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ note: { content: 'Updated note text requiring fresh admin review.' } }),
      request(app)
        .post(`/api/v1/admin/resources/${noteId}/verify`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ contentRevision: 1 }),
    ]);

    assert.equal(editOutcome.status, 200);
    assert.equal(editOutcome.body.data.resource.verifiedAt, null);
    assert.equal(editOutcome.body.data.resource.published, false);
    assert.equal(editOutcome.body.data.resource.contentRevision, 2);
    // Notice if verify ran slightly before edit in event loop it returned 200 before edit reset verifiedAt to null;
    // either way final state in DB MUST have verifiedAt === null for revision 2!
    assert.ok([200, 409].includes(staleVerifyOutcome.status));
    const finalNote = await request(app)
      .get('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .expect(200);
    const storedNote = finalNote.body.data.resources.find((r) => r.id === noteId);
    assert.equal(storedNote.verifiedAt, null);
    assert.equal(storedNote.published, false);
    assert.equal(storedNote.contentRevision, 2);

    // Create video resource in git-basics, reject duplicate in git-basics (409), allow reuse in python-basics (201)
    const createVid1 = await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        type: 'video',
        title: 'Git Video Lesson',
        language: 'en',
        isFree: true,
        video: { originalUrl: 'https://www.youtube.com/watch?v=vidShare001' },
      })
      .expect(201);
    const vid1Id = createVid1.body.data.resource.id;
    assert.equal(createVid1.body.data.resource.video.channelName, 'Mock Channel');

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        type: 'video',
        title: 'Duplicate Git Video',
        language: 'hi',
        isFree: true,
        video: { originalUrl: 'https://youtu.be/vidShare001' },
      })
      .expect(409);

    const createVid2 = await request(app)
      .post('/api/v1/admin/topics/python-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        type: 'video',
        title: 'Shared Video Under Python Topic',
        language: 'en',
        isFree: true,
        video: { originalUrl: 'https://www.youtube.com/watch?v=vidShare001' },
      })
      .expect(201);

    // Cleanup test resources created above cleanly via DELETE -> 204
    await request(app)
      .delete(`/api/v1/admin/resources/${noteId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(204);
    await request(app)
      .delete(`/api/v1/admin/resources/${vid1Id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(204);
    await request(app)
      .delete(`/api/v1/admin/resources/${createVid2.body.data.resource.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(204);
    await request(app)
      .delete(`/api/v1/admin/resources/${vid1Id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(404);
  });

  it('validates explicit operator review/publish/unpublish, auto-hide & restore, topicProgress preservation, and YouTube maintenance cleanup', async () => {
    const operator = createRoadmapOperatorService({ db, getNow: () => currentNow });

    // Cannot publish unreviewed v1 Data Analyst draft
    await assert.rejects(
      () => operator.publishReviewedRoadmap({ careerSlug: 'data-analyst', version: 1 }),
      (err) => err.code === 'PUBLICATION_INELIGIBLE',
    );

    // Explicit review validates graph without changing nodes/edges or setting publishedRoadmapId
    const reviewRes = await operator.reviewRoadmapVersion({ careerSlug: 'data-analyst', version: 1 });
    assert.equal(reviewRes.version, 1);
    const careerBefore = await db.collection('careers').findOne({ slug: 'data-analyst' });
    assert.equal(careerBefore.publishedRoadmapId, null);

    // Still cannot publish because required Data Analyst topics lack verified free resources
    await assert.rejects(
      () => operator.publishReviewedRoadmap({ careerSlug: 'data-analyst', version: 1 }),
      (err) => err.code === 'PUBLICATION_INELIGIBLE',
    );

    // Populate verified free resources for all 8 Data Analyst topics cleanly via API
    // Use a YouTube video for 'sql-basics' so we can also test 30-day metadata refresh + expiration clearing!
    const createdByTopic = new Map();
    for (const topicId of PLANNED_ROADMAP_TOPIC_MAP['data-analyst']) {
      const payload =
        topicId === 'sql-basics'
          ? {
              type: 'video',
              title: 'SQL Basics Video Course',
              language: 'en',
              isFree: true,
              video: { originalUrl: 'https://www.youtube.com/watch?v=sqlVideo001' },
            }
          : {
              type: 'link',
              title: `Guide for ${topicId}`,
              language: 'en',
              isFree: true,
              link: { url: `https://example.org/learn/${topicId}`, providerName: 'Example Docs' },
            };

      const created = await request(app)
        .post(`/api/v1/admin/topics/${topicId}/resources`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send(payload)
        .expect(201);
      const resId = created.body.data.resource.id;
      await request(app)
        .post(`/api/v1/admin/resources/${resId}/verify`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ contentRevision: 1 })
        .expect(200);
      await request(app)
        .patch(`/api/v1/admin/resources/${resId}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ published: true })
        .expect(200);
      createdByTopic.set(topicId, resId);
    }

    // Explicit publication succeeds once reviewed + covered
    await operator.publishReviewedRoadmap({ careerSlug: 'data-analyst', version: 1 });

    // Also review GenAI so shared git-basics resource check spans both careers cleanly
    await request(app)
      .get('/api/v1/categories')
      .set('Cookie', studentCookie)
      .expect(200)
      .then((res) => {
        assert.equal(res.body.data.categories.length, 1);
        assert.equal(res.body.data.categories[0].slug, 'data-science-and-analytics');
      });

    // Student enrolls in Data Analyst & marks git-basics complete
    const daCareer = await db.collection('careers').findOne({ slug: 'data-analyst' });
    await request(app)
      .put(`/api/v1/me/enrollments/${daCareer._id}`)
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .expect(200);
    await request(app)
      .put('/api/v1/me/progress/git-basics')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .expect(200);

    // Editing shared git-basics title resets its verification -> auto-hides Data Analyst cleanly without deleting topicProgress!
    const gitResId = createdByTopic.get('git-basics');
    await request(app)
      .patch(`/api/v1/admin/resources/${gitResId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ title: 'Updated Shared Git Guide' })
      .expect(200);

    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentCookie)
      .expect(404);
    assert.equal(await db.collection(TOPIC_PROGRESS_COLLECTION).countDocuments({ topicId: 'git-basics' }), 1);

    // Re-verifying & republishing shared git-basics automatically restores Data Analyst because publishedRoadmapId is still assigned!
    await request(app)
      .post(`/api/v1/admin/resources/${gitResId}/verify`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2 })
      .expect(200);
    await request(app)
      .patch(`/api/v1/admin/resources/${gitResId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ published: true })
      .expect(200);
    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentCookie)
      .expect(200);

    const reloginBoth = async () => {
      const sRes = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', config.clientOrigin)
        .send({ email: '07b-student@skillsync.local', password: 'student-07b-passphrase-2026' })
        .expect(200);
      studentCookie = sRes.headers['set-cookie'];

      const aRes = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', config.clientOrigin)
        .send({ email: '07b-admin@skillsync.local', password: 'admin-07b-passphrase-2026' })
        .expect(200);
      adminCookie = aRes.headers['set-cookie'];
    };

    // Maintenance refresh at +26 days: refreshes sql-basics metadata, preserves verifiedAt!
    const maintenance = createYouTubeMaintenanceService({
      resourceRepo,
      youtubeService,
      getNow: () => currentNow,
    });
    currentNow = new Date('2026-12-31T12:00:00Z');
    await reloginBoth();
    youtubeBehavior.videoMap.set('sqlVideo001', { title: 'SQL Basics Refreshed', durationIso: 'PT12M' });
    const refreshResult = await maintenance.runMaintenance({ batchSize: 10, now: currentNow });
    assert.equal(refreshResult.refreshed, 1);

    // Data Analyst remains visible because metadata refreshed cleanly
    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentCookie)
      .expect(200);

    // Advance +36 days past refresh AND mark sqlVideo001 unavailable -> expired metadata is DELETED/cleared and career hides fail-closed!
    currentNow = new Date('2027-02-05T12:00:00Z');
    await reloginBoth();
    youtubeBehavior.deletedIds = new Set(['sqlVideo001']);
    const clearResult = await maintenance.runMaintenance({ batchSize: 10, now: currentNow });
    assert.equal(clearResult.clearedExpired, 1);

    const clearedSqlDoc = await resourceRepo.listByTopicId('sql-basics');
    assert.equal(clearedSqlDoc[0].video.thumbnailUrl, null);
    assert.equal(clearedSqlDoc[0].video.channelName, null);
    assert.equal(clearedSqlDoc[0].video.durationSeconds, null);
    assert.equal(clearedSqlDoc[0].video.embeddable, false);
    assert.equal(clearedSqlDoc[0].video.metadataFetchedAt, null);
    assert.equal(clearedSqlDoc[0].metadataExpiresAt, null);

    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentCookie)
      .expect(404);

    // Now test concurrent admin edit protection on maintenance: reset deletedIds, save new note/link or edit sql-basics
    youtubeBehavior.deletedIds = new Set();
    const sqlResId = createdByTopic.get('sql-basics');
    // Refresh manually by pointing sql-basics to a fresh working video & re-verifying/publishing
    await request(app)
      .patch(`/api/v1/admin/resources/${sqlResId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ video: { originalUrl: 'https://www.youtube.com/watch?v=sqlVideo002' } })
      .expect(200);
    await request(app)
      .post(`/api/v1/admin/resources/${sqlResId}/verify`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2 })
      .expect(200);
    await request(app)
      .patch(`/api/v1/admin/resources/${sqlResId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ published: true })
      .expect(200);

    // Verify maintenance concurrent edit protection:
    // Admin changes video URL to sqlVideo003 while maintenance attempts update against sqlVideo002 / old revision
    const staleSqlSnapshot = (await resourceRepo.listByTopicId('sql-basics'))[0];
    await request(app)
      .patch(`/api/v1/admin/resources/${sqlResId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ video: { originalUrl: 'https://www.youtube.com/watch?v=sqlVideo003' } })
      .expect(200);

    const staleRepoStub = {
      listVideosNeedingMaintenance: async () => [staleSqlSnapshot],
      updateByIdIfRevisionMatches: (args) => resourceRepo.updateByIdIfRevisionMatches(args),
    };
    const raceMaintenance = createYouTubeMaintenanceService({
      resourceRepo: staleRepoStub,
      youtubeService,
      getNow: () => currentNow,
    });
    const raceSummary = await raceMaintenance.runMaintenance({ batchSize: 10, now: currentNow });
    assert.equal(raceSummary.skippedConcurrentEdits, 1);
    const untouchedSql = (await resourceRepo.listByTopicId('sql-basics'))[0];
    assert.equal(untouchedSql.video.videoId, 'sqlVideo003');

    await request(app)
      .post(`/api/v1/admin/resources/${sqlResId}/verify`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 3 })
      .expect(200);
    await request(app)
      .patch(`/api/v1/admin/resources/${sqlResId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ published: true })
      .expect(200);
    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentCookie)
      .expect(200);

    // Verify YouTube preview endpoint enforces rate limiting (test 2 used 1 slot out of max 10 in window)
    for (let i = 0; i < 9; i++) {
      await request(app)
        .post('/api/v1/admin/videos/metadata')
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ originalUrl: 'https://youtu.be/dQw4w9WgXcQ' })
        .expect(200);
    }
    await request(app)
      .post('/api/v1/admin/videos/metadata')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ originalUrl: 'https://youtu.be/dQw4w9WgXcQ' })
      .expect(429);

    // Manual unpublication clears publishedRoadmapId & prevents automatic republication even with valid resources
    await operator.unpublishCareer({ careerSlug: 'data-analyst' });
    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentCookie)
      .expect(404);

    // Enrolling user + completed progress remain preserved safely
    const enrollRes = await request(app)
      .get('/api/v1/me/enrollments')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(enrollRes.body.data.enrollments[0].available, false);
    assert.equal(await db.collection(TOPIC_PROGRESS_COLLECTION).countDocuments({ topicId: 'git-basics' }), 1);
  });
});
