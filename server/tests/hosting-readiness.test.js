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
import { CAREERS_COLLECTION, ensureCareersCollection } from '../src/models/careerModel.js';
import { CATEGORIES_COLLECTION, ensureCategoriesCollection } from '../src/models/categoryModel.js';
import { ENROLLMENTS_COLLECTION, ensureEnrollmentsCollection } from '../src/models/enrollmentModel.js';
import {
  INTERVIEW_ITEMS_COLLECTION,
  ensureInterviewItemsCollection,
} from '../src/models/interviewItemModel.js';
import { RESOURCES_COLLECTION, ensureResourcesCollection } from '../src/models/resourceModel.js';
import { ROADMAPS_COLLECTION, ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import {
  TOPIC_PROGRESS_COLLECTION,
  ensureTopicProgressCollection,
} from '../src/models/topicProgressModel.js';
import { TOPICS_COLLECTION, ensureTopicsCollection } from '../src/models/topicModel.js';
import { USERS_COLLECTION, ensureUsersCollection } from '../src/models/userModel.js';
import { runContentTransfer } from '../src/seeds/transferContentToAtlas.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27041;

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

describe('Hosting proxy IP resolution and Express configuration', () => {
  it('detects single trusted proxy IP cleanly without falling for spoofed X-Forwarded-For headers', async () => {
    const config = {
      nodeEnv: 'production',
      port: 10000,
      mongodbUri: 'mongodb://127.0.0.1:27017/unused',
      clientOrigin: 'https://skillsync-demo.vercel.app',
      dbConnectTimeoutMs: 15000,
      sessionCookieName: 'skillsync_session',
      trustProxy: 1,
    };

    const userRepo = {
      findByEmail: async () => null,
      findAndRefreshSession: async () => null,
    };

    const app = createApp({
      config,
      checkDbHealth: async () => true,
      userRepo,
      rateLimitOptions: {
        windowMs: 60000,
        maxPerAccountAndIp: 2,
        maxPerIp: 5,
      },
    });

    assert.equal(app.get('trust proxy'), 1);

    // Direct Render case: attacker prepends 198.51.100.99, Render LB appends 203.0.113.5
    // Only 1 rightmost hop is trusted so rate limiter keys against 203.0.113.5, never 198.51.100.99.
    const r1 = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .set('X-Forwarded-For', '198.51.100.99, 203.0.113.5')
      .send({ email: 'student@example.com', password: 'password123' });
    assert.equal(r1.status, 401);

    const r2 = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .set('X-Forwarded-For', '203.0.113.99, 203.0.113.5')
      .send({ email: 'student@example.com', password: 'password123' });
    assert.equal(r2.status, 401);

    // 3rd attempt from same rightmost Render client IP triggers 429 despite spoofed left header
    const r3 = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .set('X-Forwarded-For', '192.0.2.44, 203.0.113.5')
      .send({ email: 'student@example.com', password: 'password123' });
    assert.equal(r3.status, 429);

    // Vercel-proxied case: different edge POP IP works normally without ERR_ERL validation errors
    const v1 = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .set('X-Forwarded-For', '203.0.113.5, 76.76.21.1')
      .send({ email: 'student@example.com', password: 'password123' });
    assert.equal(v1.status, 401);
  });
});

describe('MongoDB Atlas content-only transfer script on isolated databases', { skip: !MONGOD_AVAILABLE }, () => {
  let tmpDir;
  let mongodProc;
  let client;
  const sourceUri = `mongodb://127.0.0.1:${TEST_PORT}/skillsync_source_test`;
  const targetUri = `mongodb://127.0.0.1:${TEST_PORT}/skillsync_dest_test`;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-transfer-'));
    mongodProc = spawn(
      MONGOD_BIN,
      ['--dbpath', tmpDir, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
      { stdio: 'ignore' },
    );
    await waitForPort(TEST_PORT);
    client = new MongoClient(sourceUri);
    await client.connect();

    const sourceDb = client.db('skillsync_source_test');
    await ensureCategoriesCollection(sourceDb);
    await ensureTopicsCollection(sourceDb);
    await ensureCareersCollection(sourceDb);
    await ensureRoadmapsCollection(sourceDb);
    await ensureResourcesCollection(sourceDb);
    await ensureInterviewItemsCollection(sourceDb);
    await ensureUsersCollection(sourceDb);
    await ensureEnrollmentsCollection(sourceDb);
    await ensureTopicProgressCollection(sourceDb);

    const now = new Date('2026-12-01T10:00:00.000Z');
    const expires = new Date('2026-12-31T10:00:00.000Z');
    const catId = new ObjectId();
    const careerId = new ObjectId();
    const roadmapId = new ObjectId();
    const userId = new ObjectId();

    await sourceDb.collection(CATEGORIES_COLLECTION).insertOne({
      _id: catId,
      slug: 'web-development',
      name: 'Web Development',
      description: 'Build web apps',
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    });

    await sourceDb.collection(TOPICS_COLLECTION).insertOne({
      _id: 'git-basics',
      title: 'Git & GitHub Fundamentals',
      scopeSummary: 'Core Git repository and branching fundamentals.',
      description: 'Learn Git branching, commits, pull requests, and collaboration workflows.',
      level: 'Beginner',
      estimatedMinutes: 360,
      createdAt: now,
      updatedAt: now,
    });

    await sourceDb.collection(ROADMAPS_COLLECTION).insertOne({
      _id: roadmapId,
      careerId,
      version: 1,
      nodes: [
        {
          nodeId: 'fs-git',
          topicId: 'git-basics',
          requirement: 'required',
          displayOrder: 1,
          x: 120,
          y: 80,
          groupLabel: 'Foundations',
        },
      ],
      edges: [],
      reviewedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await sourceDb.collection(CAREERS_COLLECTION).insertOne({
      _id: careerId,
      categoryId: catId,
      slug: 'full-stack-developer',
      title: 'Full-Stack Developer',
      description: 'Build end-to-end modern web applications.',
      onboarding: {
        prerequisites: ['Basic computer literacy'],
        requiredTools: ['Git CLI'],
        howToFollow: 'Follow each step sequentially or jump to topics you want to review.',
      },
      publishedRoadmapId: roadmapId,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    });

    await sourceDb.collection(RESOURCES_COLLECTION).insertMany([
      {
        _id: new ObjectId(),
        topicId: 'git-basics',
        type: 'video',
        title: 'Git Hindi Lecture',
        description: 'Hindi Git walkthrough',
        language: 'hi',
        isFree: true,
        published: true,
        verifiedAt: now,
        metadataExpiresAt: expires,
        sortOrder: 1,
        contentRevision: 1,
        video: {
          videoId: 'AB3J8ufDYHQ',
          originalUrl: 'https://www.youtube.com/watch?v=AB3J8ufDYHQ',
          thumbnailUrl: 'https://i.ytimg.com/vi/AB3J8ufDYHQ/hqdefault.jpg',
          channelName: 'CodeWithHarry',
          durationIso: 'PT1H10M',
          durationSeconds: 4200,
          embeddable: true,
          metadataFetchedAt: now,
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new ObjectId(),
        topicId: 'git-basics',
        type: 'pdf',
        title: 'Git Hub cheat sheet',
        description: 'Uploaded PDF cheat sheet',
        language: 'en',
        isFree: true,
        published: true,
        verifiedAt: now,
        metadataExpiresAt: null,
        sortOrder: 2,
        contentRevision: 1,
        file: {
          storageProvider: 'cloudinary',
          assetId: 'asset-git-pdf-1',
          publicId: 'skillsync/development/topics/git-basics/git-sheet-uuid.pdf',
          resourceType: 'raw',
          deliveryType: 'authenticated',
          format: 'pdf',
          originalName: 'Git_Hub_cheat_sheet.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 245760,
        },
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await sourceDb.collection(INTERVIEW_ITEMS_COLLECTION).insertOne({
      _id: new ObjectId(),
      careerId,
      kind: 'qa',
      question: 'What is git rebase vs git merge?',
      answer: 'Merge creates a merge commit; rebase replays commits onto a new base.',
      explanation: null,
      published: true,
      sortOrder: 1,
      contentRevision: 1,
      createdAt: now,
      updatedAt: now,
    });

    // Seed PII & progress collections on source to verify they are NEVER copied
    await sourceDb.collection(USERS_COLLECTION).insertOne({
      _id: userId,
      name: 'Local Sensitive User',
      normalizedEmail: 'private.local@example.com',
      passwordHash: null,
      googleSub: 'google-sub-secret-123',
      role: 'student',
      sessions: [],
      createdAt: now,
      updatedAt: now,
    });

    await sourceDb.collection(ENROLLMENTS_COLLECTION).insertOne({
      _id: new ObjectId(),
      userId,
      careerId,
      active: true,
      enrolledAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await sourceDb.collection(TOPIC_PROGRESS_COLLECTION).insertOne({
      _id: new ObjectId(),
      userId,
      topicId: 'git-basics',
      completedAt: now,
    });
  });

  after(async () => {
    await client?.close();
    if (mongodProc) {
      mongodProc.kill('SIGTERM');
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports dry-run without writing, preserves BSON types & PDFs on execute, excludes user PII, and blocks overwrite', async () => {
    const destDb = client.db('skillsync_dest_test');

    // Reject identical source and destination database
    await assert.rejects(
      runContentTransfer({ sourceUri, targetUri: sourceUri, execute: false }),
      /exact same database/,
    );

    // Dry-run reads counts and makes zero writes to destination
    const drySummary = await runContentTransfer({
      sourceUri,
      targetUri,
      execute: false,
    });
    assert.equal(drySummary.mode, 'dry-run');
    assert.equal(drySummary.sourceCounts.categories, 1);
    assert.equal(drySummary.sourceCounts.topics, 1);
    assert.equal(drySummary.sourceCounts.roadmaps, 1);
    assert.equal(drySummary.sourceCounts.careers, 1);
    assert.equal(drySummary.sourceCounts.resources, 2);
    assert.equal(drySummary.sourceCounts.interviewItems, 1);
    assert.equal(drySummary.pdfResourceCount, 1);
    assert.equal(drySummary.publishedCareerCount, 1);
    assert.deepEqual(drySummary.excludedCollections, ['users', 'enrollments', 'topicProgress']);
    assert.equal((await destDb.listCollections().toArray()).length, 0);

    // Execute transfers ONLY the 6 content collections cleanly
    const execSummary = await runContentTransfer({
      sourceUri,
      targetUri,
      execute: true,
    });
    assert.equal(execSummary.mode, 'execute');
    assert.equal(execSummary.destinationAfterCounts.resources, 2);

    const copiedPdf = await destDb.collection(RESOURCES_COLLECTION).findOne({ type: 'pdf' });
    assert.equal(
      copiedPdf.file.publicId,
      'skillsync/development/topics/git-basics/git-sheet-uuid.pdf',
    );
    assert.ok(copiedPdf.verifiedAt instanceof Date);

    const copiedCareer = await destDb.collection(CAREERS_COLLECTION).findOne({ slug: 'full-stack-developer' });
    const copiedRoadmap = await destDb.collection(ROADMAPS_COLLECTION).findOne({ _id: copiedCareer.publishedRoadmapId });
    assert.ok(copiedRoadmap);
    assert.ok(copiedRoadmap.reviewedAt instanceof Date);

    // PII collections are completely absent on destination
    assert.equal(await destDb.collection(USERS_COLLECTION).countDocuments(), 0);
    assert.equal(await destDb.collection(ENROLLMENTS_COLLECTION).countDocuments(), 0);
    assert.equal(await destDb.collection(TOPIC_PROGRESS_COLLECTION).countDocuments(), 0);

    // Re-running fails closed to prevent overwriting existing destination data
    await assert.rejects(
      runContentTransfer({ sourceUri, targetUri, execute: true }),
      /already contains content/,
    );
  });
});
