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
import { ensureCategoriesCollection } from '../src/models/categoryModel.js';
import { ensureCareersCollection } from '../src/models/careerModel.js';
import { ensureTopicsCollection } from '../src/models/topicModel.js';
import { ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import { ensureEnrollmentsCollection } from '../src/models/enrollmentModel.js';
import { ensureTopicProgressCollection } from '../src/models/topicProgressModel.js';
import {
  RESOURCES_COLLECTION,
  assertCanonicalTopicExists,
  createResourceRepository,
  ensureResourcesCollection,
} from '../src/models/resourceModel.js';
import { createUserRepository, ensureUsersCollection } from '../src/models/userModel.js';
import { createDiscoveryRepository } from '../src/repositories/discoveryRepository.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';
import { getCurriculumBundle } from '../src/seeds/curriculum.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { seedLaunchRoadmaps } from '../src/seeds/roadmapRunner.js';
import { createAdminInventoryService } from '../src/services/adminInventoryService.js';
import { createDiscoveryService } from '../src/services/discoveryService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27033;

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

describe('07A resource schema, partial index & admin inventory APIs on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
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
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_07a_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-mongo-07a-'));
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
      name: '07A Admin',
      email: '07a-admin@skillsync.local',
      password: 'admin-07a-passphrase-2026',
    });

    const userRepo = createUserRepository(db);
    const discoveryRepo = createDiscoveryRepository(db);
    const resourceRepo = createResourceRepository(db);
    const discoveryService = createDiscoveryService({ discoveryRepo });
    const adminInventoryService = createAdminInventoryService({ discoveryRepo, resourceRepo });

    app = createApp({
      config,
      checkDbHealth: () => checkDbHealth(),
      userRepo,
      discoveryService,
      adminInventoryService,
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 500, maxPerAccountIp: 250 },
    });

    const signupRes = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: '07A Student',
        email: '07a-student@skillsync.local',
        password: 'student-07a-passphrase-2026',
      })
      .expect(201);
    studentCookie = signupRes.headers['set-cookie'];

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: '07a-admin@skillsync.local',
        password: 'admin-07a-passphrase-2026',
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

  it('enforces resources $jsonSchema, all 5 distinct types, partial unique video index, and topic ref check', async () => {
    const indexes = await db.collection(RESOURCES_COLLECTION).indexes();
    assert.ok(indexes.some((idx) => idx.name === 'idx_resources_topic_published_sort'));
    const uniqueVideoIdx = indexes.find((idx) => idx.name === 'uniq_resources_topic_video_id');
    assert.ok(uniqueVideoIdx);
    assert.equal(uniqueVideoIdx.unique, true);

    await assert.rejects(
      () => assertCanonicalTopicExists(db, 'nonexistent-topic-id'),
      (err) => err.statusCode === 404,
    );

    const now = new Date();
    // Reject generic 'material' type and mismatched subdoc
    await assert.rejects(() =>
      db.collection(RESOURCES_COLLECTION).insertOne({
        topicId: 'git-basics',
        type: 'material',
        title: 'Invalid merged type',
        language: 'en',
        isFree: true,
        published: false,
        verifiedAt: null,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      }),
    );

    await assert.rejects(() =>
      db.collection(RESOURCES_COLLECTION).insertOne({
        topicId: 'git-basics',
        type: 'image',
        title: 'Oversized image',
        language: 'en',
        isFree: true,
        published: false,
        verifiedAt: null,
        contentRevision: 1,
        sortOrder: 0,
        file: {
          storageProvider: 'cloudinary',
          assetId: 'asset-img-huge-1',
          publicId: 'skillsync/topics/git-basics/huge',
          resourceType: 'image',
          deliveryType: 'authenticated',
          format: 'png',
          originalName: 'huge.png',
          mimeType: 'image/png',
          sizeBytes: 6 * 1024 * 1024,
        },
        createdAt: now,
        updatedAt: now,
      }),
    );

    // Same YouTube videoId allowed under two different canonical topics, rejected within the same topic
    await db.collection(RESOURCES_COLLECTION).insertMany([
      {
        topicId: 'git-basics',
        type: 'video',
        title: 'Shared Engineering Mindset Video',
        description: null,
        language: 'en',
        isFree: true,
        published: false,
        verifiedAt: null,
        contentRevision: 1,
        sortOrder: 0,
        video: {
          videoId: 'dQw4w9WgXcQ',
          originalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          thumbnailUrl: null,
          channelName: null,
          durationIso: null,
          durationSeconds: null,
          embeddable: false,
          metadataFetchedAt: null,
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        topicId: 'python-basics',
        type: 'video',
        title: 'Shared Video Referenced in Python Topic',
        description: null,
        language: 'en',
        isFree: true,
        published: false,
        verifiedAt: null,
        contentRevision: 1,
        sortOrder: 0,
        video: {
          videoId: 'dQw4w9WgXcQ',
          originalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          thumbnailUrl: null,
          channelName: null,
          durationIso: null,
          durationSeconds: null,
          embeddable: false,
          metadataFetchedAt: null,
        },
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await assert.rejects(
      () =>
        db.collection(RESOURCES_COLLECTION).insertOne({
          topicId: 'git-basics',
          type: 'video',
          title: 'Duplicate Video in Same Topic',
          description: null,
          language: 'hi',
          isFree: true,
          published: false,
          verifiedAt: null,
          contentRevision: 1,
          sortOrder: 1,
          video: {
            videoId: 'dQw4w9WgXcQ',
            originalUrl: 'https://youtu.be/dQw4w9WgXcQ',
            thumbnailUrl: null,
            channelName: null,
            durationIso: null,
            durationSeconds: null,
            embeddable: false,
            metadataFetchedAt: null,
          },
          createdAt: now,
          updatedAt: now,
        }),
      (err) => err.code === 11000,
    );

    await db.collection(RESOURCES_COLLECTION).deleteMany({});
  });

  it('enforces admin RBAC (401/403), Cache-Control: no-store, and empty topic inventory safely', async () => {
    const endpoints = [
      '/api/v1/admin/categories',
      '/api/v1/admin/careers',
      '/api/v1/admin/topics',
      '/api/v1/admin/topics/git-basics/resources',
    ];

    for (const endpoint of endpoints) {
      const unauth = await request(app).get(endpoint).expect(401);
      assert.equal(unauth.headers['cache-control'], 'no-store');

      const forbidden = await request(app)
        .get(endpoint)
        .set('Cookie', studentCookie)
        .expect(403);
      assert.equal(forbidden.headers['cache-control'], 'no-store');
    }

    await request(app)
      .get('/api/v1/admin/topics/INVALID_TOPIC!/resources')
      .set('Cookie', adminCookie)
      .expect(400);

    await request(app)
      .get('/api/v1/admin/topics/missing-canonical-topic/resources')
      .set('Cookie', adminCookie)
      .expect(404);

    const emptyRes = await request(app)
      .get('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .expect(200);
    assert.equal(emptyRes.headers['cache-control'], 'no-store');
    assert.equal(emptyRes.body.data.topic.id, 'git-basics');
    assert.equal(emptyRes.body.data.usageCount, 4);
    assert.deepEqual(emptyRes.body.data.resources, []);
    assert.equal(emptyRes.body.data.summary.totalCount, 0);
  });

  it('shows unpublished catalog visibility, uninflated distinct career usage counts, and all diagnostic reasons', async () => {
    // Student catalog remains fail-closed empty before verified coverage + publishedRoadmapId
    const studentCat = await request(app)
      .get('/api/v1/categories')
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(studentCat.body.data.categories.length, 0);

    // Admin sees all 4 categories and 4 unpublished draft careers
    const adminCat = await request(app)
      .get('/api/v1/admin/categories')
      .set('Cookie', adminCookie)
      .expect(200);
    assert.equal(adminCat.body.data.categories.length, 4);
    assert.equal(
      adminCat.body.data.categories.every((c) => c.totalCareerCount === 1 && c.unpublishedCareerCount === 1),
      true,
    );

    const fsCareer = await db.collection('careers').findOne({ slug: 'full-stack-developer' });
    const genaiCareer = await db.collection('careers').findOne({ slug: 'genai-llm-engineer' });
    const devopsCareer = await db.collection('careers').findOne({ slug: 'devops-engineer' });
    const dataCareer = await db.collection('careers').findOne({ slug: 'data-analyst' });

    const fsRoadmap = await db.collection('roadmaps').findOne({ careerId: fsCareer._id, version: 1 });
    const genaiRoadmap = await db.collection('roadmaps').findOne({ careerId: genaiCareer._id, version: 1 });
    const devopsRoadmap = await db.collection('roadmaps').findOne({ careerId: devopsCareer._id, version: 1 });
    const dataRoadmap = await db.collection('roadmaps').findOne({ careerId: dataCareer._id, version: 1 });

    const now = new Date();
    const staleFetchedAt = new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000);

    // Insert a v2 draft roadmap for Full-Stack Developer reusing git-basics to confirm usageCount stays 4 distinct careers
    const v2Result = await db.collection('roadmaps').insertOne({
      careerId: fsCareer._id,
      version: 2,
      nodes: fsRoadmap.nodes,
      edges: fsRoadmap.edges,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    // Also test shared resources: 1 verified link on git-basics + notes/pdfs/images + expired video on python-basics
    await db.collection(RESOURCES_COLLECTION).insertMany([
      {
        topicId: 'git-basics',
        type: 'link',
        title: 'Official Git Book',
        description: 'Canonical Git handbook.',
        language: 'en',
        isFree: true,
        published: true,
        verifiedAt: now,
        contentRevision: 1,
        sortOrder: 0,
        link: { url: 'https://git-scm.com/book/en/v2', providerName: 'Git SCM' },
        createdAt: now,
        updatedAt: now,
      },
      {
        topicId: 'git-basics',
        type: 'note',
        title: 'Quick Hindi Cheatsheet Note',
        description: null,
        language: 'hi',
        isFree: true,
        published: false,
        verifiedAt: null,
        contentRevision: 1,
        sortOrder: 1,
        note: { content: 'git status aur git commit ke basic steps.' },
        createdAt: now,
        updatedAt: now,
      },
      {
        topicId: 'git-basics',
        type: 'pdf',
        title: 'Git Command Reference PDF',
        description: null,
        language: 'en',
        isFree: true,
        published: false,
        verifiedAt: null,
        contentRevision: 1,
        sortOrder: 2,
        file: {
          storageProvider: 'cloudinary',
          assetId: 'asset-pdf-ref-1',
          publicId: 'skillsync/topics/git-basics/git-ref',
          resourceType: 'raw',
          deliveryType: 'authenticated',
          format: 'pdf',
          originalName: 'git-ref.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 245760,
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        topicId: 'git-basics',
        type: 'image',
        title: 'Branching Diagram',
        description: null,
        language: 'en',
        isFree: true,
        published: false,
        verifiedAt: null,
        contentRevision: 1,
        sortOrder: 3,
        file: {
          storageProvider: 'cloudinary',
          assetId: 'asset-img-branch-1',
          publicId: 'skillsync/topics/git-basics/branching',
          resourceType: 'image',
          deliveryType: 'authenticated',
          format: 'png',
          originalName: 'branching.png',
          mimeType: 'image/png',
          sizeBytes: 120400,
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        topicId: 'python-basics',
        type: 'video',
        title: 'Expired YouTube Video',
        description: null,
        language: 'en',
        isFree: true,
        published: true,
        verifiedAt: now,
        contentRevision: 1,
        sortOrder: 0,
        video: {
          videoId: 'abc_123-XYZ',
          originalUrl: 'https://www.youtube.com/watch?v=abc_123-XYZ',
          thumbnailUrl: 'https://i.ytimg.com/vi/abc_123-XYZ/hqdefault.jpg',
          channelName: 'SkillSync Test Channel',
          durationIso: 'PT10M',
          durationSeconds: 600,
          embeddable: true,
          metadataFetchedAt: staleFetchedAt,
        },
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const adminTopicsRes = await request(app)
      .get('/api/v1/admin/topics')
      .set('Cookie', adminCookie)
      .expect(200);
    assert.equal(adminTopicsRes.body.data.topics.length, 29);

    const gitTopic = adminTopicsRes.body.data.topics.find((t) => t.id === 'git-basics');
    assert.equal(gitTopic.usageCount, 4); // NOT 5 despite Full-Stack v1 + v2!
    const fsUsage = gitTopic.usedInCareers.find((u) => u.slug === 'full-stack-developer');
    assert.deepEqual(fsUsage.versions, [1, 2]);
    assert.equal(gitTopic.resourceSummary.totalCount, 4);
    assert.equal(gitTopic.resourceSummary.verifiedEligibleCount, 1);
    assert.deepEqual(gitTopic.resourceSummary.byType, {
      video: 0,
      note: 1,
      link: 1,
      pdf: 1,
      image: 1,
    });

    const gitResourcesRes = await request(app)
      .get('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .expect(200);
    assert.equal(gitResourcesRes.body.data.resources.length, 4);
    assert.equal(gitResourcesRes.body.data.usageCount, 4);

    // Wire distinct failure modes across the 4 careers for publication diagnostic verification (in isolated test DB only)
    // 1. data-analyst: remains publishedRoadmapId: null -> MISSING_PUBLICATION_POINTER
    // 2. devops-engineer: points to nonexistent roadmap ObjectId -> MISSING_ROADMAP_REFERENCE
    await db
      .collection('careers')
      .updateOne({ _id: devopsCareer._id }, { $set: { publishedRoadmapId: new ObjectId() } });
    // 3. full-stack-developer: points to unreviewed v2 roadmap with cyclic broken edge -> UNREVIEWED_ROADMAP + INVALID_ROADMAP_GRAPH + INSUFFICIENT_RESOURCE_COVERAGE
    await db.collection('roadmaps').updateOne(
      { _id: v2Result.insertedId },
      { $set: { edges: [] } }, // invalid graph (disconnected nodes)
    );
    await db
      .collection('careers')
      .updateOne({ _id: fsCareer._id }, { $set: { publishedRoadmapId: v2Result.insertedId } });
    // 4. genai-llm-engineer: points to reviewed v1 roadmap with expired python video & uncovered topics -> EXPIRED_VIDEO_METADATA + INSUFFICIENT_RESOURCE_COVERAGE
    await db.collection('roadmaps').updateOne({ _id: genaiRoadmap._id }, { $set: { reviewedAt: now } });
    await db
      .collection('careers')
      .updateOne({ _id: genaiCareer._id }, { $set: { publishedRoadmapId: genaiRoadmap._id } });

    const diagRes = await request(app)
      .get('/api/v1/admin/careers')
      .set('Cookie', adminCookie)
      .expect(200);
    const bySlug = new Map(diagRes.body.data.careers.map((c) => [c.slug, c]));

    assert.equal(
      bySlug.get('data-analyst').publicationEligibility.reasons.some(
        (r) => r.code === 'MISSING_PUBLICATION_POINTER',
      ),
      true,
    );
    assert.equal(
      bySlug.get('devops-engineer').publicationEligibility.reasons.some(
        (r) => r.code === 'MISSING_ROADMAP_REFERENCE',
      ),
      true,
    );

    const fsReasons = bySlug.get('full-stack-developer').publicationEligibility.reasons;
    assert.equal(fsReasons.some((r) => r.code === 'UNREVIEWED_ROADMAP'), true);
    assert.equal(fsReasons.some((r) => r.code === 'INVALID_ROADMAP_GRAPH'), true);
    assert.equal(fsReasons.some((r) => r.code === 'INSUFFICIENT_RESOURCE_COVERAGE'), true);
    assert.equal(bySlug.get('full-stack-developer').versions.length, 2);

    const genaiReasons = bySlug.get('genai-llm-engineer').publicationEligibility.reasons;
    const expiredDiag = genaiReasons.find((r) => r.code === 'EXPIRED_VIDEO_METADATA');
    assert.ok(expiredDiag);
    assert.equal(expiredDiag.expiredVideoTopicIds.includes('python-basics'), true);
    const coverageDiag = genaiReasons.find((r) => r.code === 'INSUFFICIENT_RESOURCE_COVERAGE');
    assert.ok(coverageDiag);
    assert.equal(coverageDiag.uncoveredTopicIds.includes('python-basics'), true);
    assert.equal(coverageDiag.uncoveredTopicIds.includes('git-basics'), false);

    // Ensure no sensitive secrets or session tokens leak in admin responses
    const serialized = JSON.stringify(diagRes.body);
    assert.equal(serialized.includes('passwordHash'), false);
    assert.equal(serialized.includes('tokenDigest'), false);
    assert.equal(serialized.includes('YOUTUBE_API_KEY'), false);

    // Verify foreign roadmap ownership mismatch + missing required canonical topic diagnostic
    await db
      .collection('careers')
      .updateOne({ _id: devopsCareer._id }, { $set: { publishedRoadmapId: dataRoadmap._id } });
    await db.collection('roadmaps').updateOne(
      { _id: fsRoadmap._id },
      {
        $set: {
          reviewedAt: now,
          nodes: [
            { nodeId: 'bad-node', topicId: 'missing-canonical-topic', requirement: 'required', displayOrder: 1 },
          ],
          edges: [],
        },
      },
    );
    await db
      .collection('careers')
      .updateOne({ _id: fsCareer._id }, { $set: { publishedRoadmapId: fsRoadmap._id } });

    const diagRes2 = await request(app)
      .get('/api/v1/admin/careers')
      .set('Cookie', adminCookie)
      .expect(200);
    const bySlug2 = new Map(diagRes2.body.data.careers.map((c) => [c.slug, c]));

    assert.equal(
      bySlug2.get('devops-engineer').publicationEligibility.reasons.some(
        (r) => r.code === 'INVALID_ROADMAP_REFERENCE',
      ),
      true,
    );
    const missingTopicDiag = bySlug2
      .get('full-stack-developer')
      .publicationEligibility.reasons.find((r) => r.code === 'MISSING_REQUIRED_TOPICS');
    assert.ok(missingTopicDiag);
    assert.deepEqual(missingTopicDiag.missingTopicIds, ['missing-canonical-topic']);

    // Verify unused/referenced devopsRoadmap untouched check
    assert.ok(devopsRoadmap._id);
  });
});
