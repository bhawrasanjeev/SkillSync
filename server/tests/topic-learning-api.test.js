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
import { createEnrollmentRepository, ensureEnrollmentsCollection } from '../src/models/enrollmentModel.js';
import { createResourceRepository, ensureResourcesCollection } from '../src/models/resourceModel.js';
import { ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import { ensureTopicsCollection } from '../src/models/topicModel.js';
import { createTopicProgressRepository, ensureTopicProgressCollection } from '../src/models/topicProgressModel.js';
import { createUserRepository, ensureUsersCollection } from '../src/models/userModel.js';
import { createDiscoveryRepository } from '../src/repositories/discoveryRepository.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';
import { getCurriculumBundle, PLANNED_ROADMAP_TOPIC_MAP } from '../src/seeds/curriculum.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { seedLaunchRoadmaps } from '../src/seeds/roadmapRunner.js';
import { createDiscoveryService } from '../src/services/discoveryService.js';
import { createEnrollmentService } from '../src/services/enrollmentService.js';
import { createProgressService } from '../src/services/progressService.js';
import { createRoadmapOperatorService } from '../src/services/roadmapOperatorService.js';
import { createRoadmapService } from '../src/services/roadmapService.js';
import { createTopicService } from '../src/services/topicService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27036;

async function waitForPort(port, host = '127.0.0.1', retries = 40) {
  for (let i = 0; i < retries; i += 1) {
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

describe('08A Student topic API, career context, authorization & hygiene projections on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;
  let app;
  let studentCookie;
  let adminCookie;
  let currentNow;
  let operator;
  let enrollmentRepo;
  let resourceRepo;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_08a_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    currentNow = new Date('2026-12-06T10:00:00Z');
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-mongo-08a-'));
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
      name: '08A Admin',
      email: '08a-admin@skillsync.local',
      password: 'admin-08a-passphrase-2026',
    });

    const userRepo = createUserRepository(db);
    const discoveryRepo = createDiscoveryRepository(db);
    enrollmentRepo = createEnrollmentRepository(db);
    const topicProgressRepo = createTopicProgressRepository(db);
    resourceRepo = createResourceRepository(db);
    operator = createRoadmapOperatorService({ db, getNow: () => currentNow });

    // Cover all Data Analyst (8) and Full-Stack Developer (10) topics with verified published free links
    const coveredSet = new Set([
      ...PLANNED_ROADMAP_TOPIC_MAP['data-analyst'],
      ...PLANNED_ROADMAP_TOPIC_MAP['full-stack-developer'],
    ]);
    for (const topicId of coveredSet) {
      await resourceRepo.create({
        topicId,
        type: 'link',
        title: `Verified Guide for ${topicId}`,
        description: `Core documentation for ${topicId}.`,
        language: 'en',
        isFree: true,
        published: true,
        verifiedAt: currentNow,
        contentRevision: 1,
        sortOrder: 10,
        link: {
          url: `https://example.org/docs/${topicId}`,
          providerName: 'Open Docs',
        },
        createdAt: currentNow,
        updatedAt: currentNow,
      });
    }

    // Add diverse resources under git-basics:
    // Eligible video (sortOrder 1), eligible PDF (sortOrder 2), eligible Note (sortOrder 3),
    // eligible Image (sortOrder 4), PLUS ineligible items (unverified, unpublished, paid, expired video)
    await resourceRepo.create({
      topicId: 'git-basics',
      type: 'video',
      title: 'Git Video Lecture',
      description: 'Official video walkthrough.',
      language: 'en',
      isFree: true,
      published: true,
      verifiedAt: currentNow,
      contentRevision: 1,
      metadataExpiresAt: new Date(currentNow.getTime() + 20 * 24 * 60 * 60 * 1000),
      sortOrder: 1,
      video: {
        videoId: 'gitVid00001',
        originalUrl: 'https://www.youtube.com/watch?v=gitVid00001',
        thumbnailUrl: 'https://i.ytimg.com/vi/gitVid00001/hqdefault.jpg',
        channelName: 'Git Channel',
        durationIso: 'PT10M00S',
        durationSeconds: 600,
        embeddable: true,
        metadataFetchedAt: currentNow,
      },
      createdAt: currentNow,
      updatedAt: currentNow,
    });

    await resourceRepo.create({
      topicId: 'git-basics',
      type: 'pdf',
      title: 'Git Cheat Sheet PDF',
      language: 'hi',
      isFree: true,
      published: true,
      verifiedAt: currentNow,
      contentRevision: 2,
      sortOrder: 2,
      file: {
        storageProvider: 'cloudinary',
        assetId: 'secret-cloudinary-asset-id-pdf',
        publicId: 'skillsync/test/topics/git-basics/secret-pdf-guid.pdf',
        resourceType: 'raw',
        deliveryType: 'authenticated',
        format: 'pdf',
        originalName: 'git-cheatsheet.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 12000,
      },
      createdAt: currentNow,
      updatedAt: currentNow,
    });

    await resourceRepo.create({
      topicId: 'git-basics',
      type: 'note',
      title: 'Git Commands Summary Note',
      language: 'en',
      isFree: true,
      published: true,
      verifiedAt: currentNow,
      contentRevision: 1,
      sortOrder: 3,
      note: { content: 'git status && git commit -m "init"' },
      createdAt: currentNow,
      updatedAt: currentNow,
    });

    await resourceRepo.create({
      topicId: 'git-basics',
      type: 'image',
      title: 'Git DAG Diagram',
      language: 'en',
      isFree: true,
      published: true,
      verifiedAt: currentNow,
      contentRevision: 1,
      sortOrder: 4,
      file: {
        storageProvider: 'cloudinary',
        assetId: 'secret-cloudinary-asset-id-img',
        publicId: 'skillsync/test/topics/git-basics/secret-img-guid',
        resourceType: 'image',
        deliveryType: 'authenticated',
        format: 'png',
        originalName: 'git-dag.png',
        mimeType: 'image/png',
        sizeBytes: 4096,
      },
      createdAt: currentNow,
      updatedAt: currentNow,
    });

    // Ineligible resources that MUST NEVER appear in student API responses
    await resourceRepo.create({
      topicId: 'git-basics',
      type: 'note',
      title: 'Unverified Draft Note',
      language: 'en',
      isFree: true,
      published: true,
      verifiedAt: null,
      contentRevision: 1,
      sortOrder: 0,
      note: { content: 'Hidden unverified' },
      createdAt: currentNow,
      updatedAt: currentNow,
    });
    await resourceRepo.create({
      topicId: 'git-basics',
      type: 'note',
      title: 'Unpublished Note',
      language: 'en',
      isFree: true,
      published: false,
      verifiedAt: currentNow,
      contentRevision: 1,
      sortOrder: 0,
      note: { content: 'Hidden unpublished' },
      createdAt: currentNow,
      updatedAt: currentNow,
    });
    await resourceRepo.create({
      topicId: 'git-basics',
      type: 'link',
      title: 'Paid Link',
      language: 'en',
      isFree: false,
      published: true,
      verifiedAt: currentNow,
      contentRevision: 1,
      sortOrder: 0,
      link: { url: 'https://paid.example.org/course', providerName: 'Paid' },
      createdAt: currentNow,
      updatedAt: currentNow,
    });
    await resourceRepo.create({
      topicId: 'git-basics',
      type: 'video',
      title: 'Expired Video Lecture',
      language: 'en',
      isFree: true,
      published: true,
      verifiedAt: currentNow,
      contentRevision: 1,
      metadataExpiresAt: new Date(currentNow.getTime() - 1000),
      sortOrder: 0,
      video: {
        videoId: 'expiredVid1',
        originalUrl: 'https://www.youtube.com/watch?v=expiredVid1',
        thumbnailUrl: 'https://i.ytimg.com/vi/expiredVid1/hqdefault.jpg',
        channelName: 'Old Channel',
        durationIso: 'PT5M',
        durationSeconds: 300,
        embeddable: true,
        metadataFetchedAt: new Date(currentNow.getTime() - 40 * 24 * 60 * 60 * 1000),
      },
      createdAt: currentNow,
      updatedAt: currentNow,
    });

    // Review & publish Data Analyst and Full-Stack Developer; leave DevOps & GenAI unpublished
    await operator.reviewRoadmapVersion({ careerSlug: 'data-analyst', version: 1 });
    await operator.publishReviewedRoadmap({ careerSlug: 'data-analyst', version: 1 });
    await operator.reviewRoadmapVersion({ careerSlug: 'full-stack-developer', version: 1 });
    await operator.publishReviewedRoadmap({ careerSlug: 'full-stack-developer', version: 1 });

    app = createApp({
      config,
      checkDbHealth: () => checkDbHealth(),
      userRepo,
      discoveryService: createDiscoveryService({ discoveryRepo, getNow: () => currentNow }),
      enrollmentService: createEnrollmentService({
        enrollmentRepo,
        discoveryRepo,
        topicProgressRepo,
        getNow: () => currentNow,
      }),
      roadmapService: createRoadmapService({
        discoveryRepo,
        enrollmentRepo,
        topicProgressRepo,
        getNow: () => currentNow,
      }),
      progressService: createProgressService({
        topicProgressRepo,
        enrollmentRepo,
        discoveryRepo,
        getNow: () => currentNow,
      }),
      topicService: createTopicService({
        discoveryRepo,
        enrollmentRepo,
        topicProgressRepo,
        resourceRepo,
        getNow: () => currentNow,
      }),
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 500, maxPerAccountIp: 250 },
      getNow: () => currentNow,
    });

    const signupRes = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: '08A Student',
        email: '08a-student@skillsync.local',
        password: 'student-08a-passphrase-2026',
      })
      .expect(201);
    studentCookie = signupRes.headers['set-cookie'];

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: '08a-admin@skillsync.local',
        password: 'admin-08a-passphrase-2026',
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

  it('enforces auth (401 UNAUTHENTICATED), student RBAC (403), Cache-Control, CSP/Referrer-Policy headers, validation (400), and fail-closed topic eligibility (404)', async () => {
    const unauthRes = await request(app).get('/api/v1/topics/git-basics').expect(401);
    assert.equal(unauthRes.body?.error?.code, 'UNAUTHENTICATED');
    assert.equal(unauthRes.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    const csp = unauthRes.headers['content-security-policy'] || '';
    assert.match(csp, /script-src[^;]*https:\/\/www\.youtube\.com/);
    assert.match(csp, /frame-src[^;]*https:\/\/www\.youtube-nocookie\.com/);
    assert.match(csp, /img-src[^;]*https:\/\/i\.ytimg\.com/);

    const adminRes = await request(app)
      .get('/api/v1/topics/git-basics')
      .set('Cookie', adminCookie)
      .expect(403);
    assert.equal(adminRes.headers['cache-control'], 'no-store');

    await request(app)
      .get('/api/v1/topics/BAD_TOPIC!')
      .set('Cookie', studentCookie)
      .expect(400);

    await request(app)
      .get('/api/v1/topics/nonexistent-topic-id')
      .set('Cookie', studentCookie)
      .expect(404);

    // Topic belonging solely to unpublished DevOps roadmap must return 404 fail-closed
    await request(app)
      .get('/api/v1/topics/kubernetes-basics')
      .set('Cookie', studentCookie)
      .expect(404);
  });

  it('allows unenrolled browsing, filters/sorts resources deterministically, and never leaks provider secrets', async () => {
    const res = await request(app)
      .get('/api/v1/topics/git-basics')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(res.headers['cache-control'], 'no-store');

    const data = res.body.data;
    assert.equal(data.topic.id, 'git-basics');
    assert.equal(data.progress.completed, false);
    assert.equal(data.progress.canMutateProgress, false);
    assert.equal(data.contextFallbackApplied, false);

    // Deterministic default context selects lowest sortOrder / alphabetical eligible career (Data Analyst)
    assert.equal(data.careerContext.slug, 'data-analyst');
    assert.equal(data.eligibleCareerContexts.length, 2);

    // Only the 5 eligible resources returned in deterministic sortOrder order
    assert.deepEqual(
      data.resources.map((r) => `${r.sortOrder}:${r.type}`),
      ['1:video', '2:pdf', '3:note', '4:image', '10:link'],
    );
    assert.deepEqual(
      data.resources.map((r) => r.title),
      [
        'Git Video Lecture',
        'Git Cheat Sheet PDF',
        'Git Commands Summary Note',
        'Git DAG Diagram',
        'Verified Guide for git-basics',
      ],
    );

    const pdfDto = data.resources.find((r) => r.type === 'pdf');
    assert.match(pdfDto.file.fileUrl, /^\/api\/v1\/resources\/[0-9a-f]{24}\/file$/);

    const rawJson = JSON.stringify(data);
    for (const forbidden of [
      'secret-cloudinary-asset-id',
      'secret-pdf-guid',
      'secret-img-guid',
      'storageProvider',
      'publicId',
      'assetId',
      'deliveryType',
      'contentRevision',
      'verifiedAt',
      'api.cloudinary.com',
      'Unverified Draft Note',
      'Unpublished Note',
      'Paid Link',
      'Expired Video Lecture',
      'DevOps Engineer',
      'GenAI',
    ]) {
      assert.equal(rawJson.includes(forbidden), false, `Leaked forbidden string: ${forbidden}`);
    }
  });

  it('supports career context validation, deterministic fallback, shared progress mutation permissions, and survives sibling career unpublication', async () => {
    const daCareer = await db.collection('careers').findOne({ slug: 'data-analyst' });
    await request(app)
      .put(`/api/v1/me/enrollments/${daCareer._id}`)
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .expect(200);

    // Browsing Full-Stack career context while enrolled ONLY in Data Analyst enables mutation for shared git-basics
    const sharedCtxRes = await request(app)
      .get('/api/v1/topics/git-basics?career=full-stack-developer')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(sharedCtxRes.body.data.careerContext.slug, 'full-stack-developer');
    assert.equal(sharedCtxRes.body.data.careerContext.enrolled, false);
    assert.equal(sharedCtxRes.body.data.progress.canMutateProgress, true);
    assert.equal(sharedCtxRes.body.data.navigation.previousTopic, null); // git-basics is step 1 in Full-Stack
    assert.ok(sharedCtxRes.body.data.navigation.nextTopic);

    // Middle topic in Full-Stack returns both previousTopic and nextTopic cleanly
    const middleTopicRes = await request(app)
      .get('/api/v1/topics/http-api-basics?career=full-stack-developer')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.ok(middleTopicRes.body.data.navigation.previousTopic);
    assert.ok(middleTopicRes.body.data.navigation.nextTopic);

    // Topic unique to Full-Stack remains read-only (canMutateProgress: false) when unenrolled in Full-Stack
    const reactRes = await request(app)
      .get('/api/v1/topics/react-fundamentals?career=full-stack-developer')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(reactRes.body.data.progress.canMutateProgress, false);

    // Malformed or irrelevant ?career= falls back deterministically without exposing unavailable careers
    const invalidCtxRes = await request(app)
      .get('/api/v1/topics/sql-basics?career=devops-engineer')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(invalidCtxRes.body.data.contextFallbackApplied, true);
    assert.equal(invalidCtxRes.body.data.careerContext.slug, 'data-analyst');

    // Mark git-basics complete via progress API and verify GET /topics/git-basics returns completed state & completedAt
    await request(app)
      .put('/api/v1/me/progress/git-basics')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .expect(200);

    const completedRes = await request(app)
      .get('/api/v1/topics/git-basics?career=data-analyst')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(completedRes.body.data.progress.completed, true);
    assert.ok(completedRes.body.data.progress.completedAt);

    // Unpublish Full-Stack -> git-basics remains accessible via Data Analyst context; Full-Stack excluded cleanly
    await operator.unpublishCareer({ careerSlug: 'full-stack-developer' });
    const postUnpubSharedRes = await request(app)
      .get('/api/v1/topics/git-basics?career=full-stack-developer')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(postUnpubSharedRes.body.data.contextFallbackApplied, true);
    assert.equal(postUnpubSharedRes.body.data.careerContext.slug, 'data-analyst');
    assert.deepEqual(
      postUnpubSharedRes.body.data.eligibleCareerContexts.map((c) => c.slug),
      ['data-analyst'],
    );
    assert.equal(postUnpubSharedRes.body.data.progress.completed, true);

    await request(app)
      .get('/api/v1/topics/react-fundamentals')
      .set('Cookie', studentCookie)
      .expect(404);
  });
});
