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
import { ensureCareersCollection } from '../src/models/careerModel.js';
import { ensureCategoriesCollection } from '../src/models/categoryModel.js';
import { createEnrollmentRepository, ensureEnrollmentsCollection } from '../src/models/enrollmentModel.js';
import {
  INTERVIEW_ITEMS_COLLECTION,
  computeQuizRevision,
  createInterviewItemRepository,
  ensureInterviewItemsCollection,
} from '../src/models/interviewItemModel.js';
import { ensureResourcesCollection } from '../src/models/resourceModel.js';
import { ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import { ensureTopicsCollection } from '../src/models/topicModel.js';
import { createTopicProgressRepository, ensureTopicProgressCollection } from '../src/models/topicProgressModel.js';
import { createUserRepository, ensureUsersCollection } from '../src/models/userModel.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';
import { getCurriculumBundle } from '../src/seeds/curriculum.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { createAdminInterviewService } from '../src/services/adminInterviewService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27037;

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

describe('09A interviewItems schema, validators, admin CRUD APIs & quizRevision on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;
  let app;
  let adminCookie;
  let studentCookie;
  let studentDoc;
  let unpublishedCareer;
  let secondCareer;
  let enrollmentRepo;
  let topicProgressRepo;
  let currentNow;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_09a_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    currentNow = new Date('2026-12-06T11:00:00Z');
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-mongo-09a-'));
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
    await ensureInterviewItemsCollection(db);

    await seedCurriculumCatalog({ db, bundle: getCurriculumBundle() });

    const userRepo = createUserRepository(db);
    await seedAdmin({
      db,
      name: 'Interview Admin',
      email: 'interview-admin@skillsync.local',
      password: 'admin-strong-interview-passphrase-2026',
      now: currentNow,
    });

    const interviewItemRepo = createInterviewItemRepository(db);
    enrollmentRepo = createEnrollmentRepository(db);
    topicProgressRepo = createTopicProgressRepository(db);

    app = createApp({
      config,
      checkDbHealth: () => checkDbHealth(),
      userRepo,
      adminInterviewService: createAdminInterviewService({
        interviewItemRepo,
        getNow: () => currentNow,
      }),
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 200, maxPerAccountIp: 100 },
      getNow: () => currentNow,
    });

    const signupRes = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: 'Interview Student',
        email: 'interview-student@skillsync.local',
        password: 'student-strong-interview-passphrase-2026',
      });
    assert.equal(signupRes.status, 201);
    studentCookie = signupRes.headers['set-cookie'];
    studentDoc = await db
      .collection('users')
      .findOne({ normalizedEmail: 'interview-student@skillsync.local' });

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: 'interview-admin@skillsync.local',
        password: 'admin-strong-interview-passphrase-2026',
      });
    assert.equal(adminLoginRes.status, 200);
    adminCookie = adminLoginRes.headers['set-cookie'];

    unpublishedCareer = await db.collection('careers').findOne({ slug: 'full-stack-developer' });
    secondCareer = await db.collection('careers').findOne({ slug: 'data-analyst' });
    assert.equal(unpublishedCareer.publishedRoadmapId, null);

    // Seed student enrollment and topicProgress to verify complete isolation during admin CRUD
    await enrollmentRepo.activateEnrollment({
      userId: studentDoc._id,
      careerId: unpublishedCareer._id,
      now: currentNow,
    });
    await topicProgressRepo.markTopicCompleted({
      userId: studentDoc._id,
      topicId: 'git-basics',
      now: currentNow,
    });
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('enforces native $jsonSchema validation and compound index on interviewItems without extra indexes', async () => {
    const indexes = await db.collection(INTERVIEW_ITEMS_COLLECTION).indexes();
    const indexNames = indexes.map((idx) => idx.name).sort();
    assert.deepEqual(indexNames, ['_id_', 'idx_interview_career_kind_pub_sort']);

    const compoundIdx = indexes.find((idx) => idx.name === 'idx_interview_career_kind_pub_sort');
    assert.deepEqual(compoundIdx.key, {
      careerId: 1,
      kind: 1,
      published: 1,
      sortOrder: 1,
      _id: 1,
    });

    // Reject MCQ containing QA answer field at DB schema level
    await assert.rejects(
      () =>
        db.collection(INTERVIEW_ITEMS_COLLECTION).insertOne({
          careerId: unpublishedCareer._id,
          kind: 'mcq',
          question: 'Valid schema test question?',
          options: ['Option A', 'Option B'],
          correctOptionIndex: 0,
          answer: 'Forbidden answer on MCQ',
          explanation: null,
          published: false,
          sortOrder: 0,
          contentRevision: 1,
          createdAt: currentNow,
          updatedAt: currentNow,
        }),
      (err) => err.code === 121,
    );

    // Reject QA containing MCQ options at DB schema level
    await assert.rejects(
      () =>
        db.collection(INTERVIEW_ITEMS_COLLECTION).insertOne({
          careerId: unpublishedCareer._id,
          kind: 'qa',
          question: 'Valid schema test QA question?',
          answer: 'Detailed plain-text answer.',
          options: ['A', 'B'],
          explanation: null,
          published: false,
          sortOrder: 0,
          contentRevision: 1,
          createdAt: currentNow,
          updatedAt: currentNow,
        }),
      (err) => err.code === 121,
    );

    // Reject duplicate options directly via uniqueItems in $jsonSchema
    await assert.rejects(
      () =>
        db.collection(INTERVIEW_ITEMS_COLLECTION).insertOne({
          careerId: unpublishedCareer._id,
          kind: 'mcq',
          question: 'Duplicate options test question?',
          options: ['Same', 'Same'],
          correctOptionIndex: 0,
          explanation: null,
          published: false,
          sortOrder: 0,
          contentRevision: 1,
          createdAt: currentNow,
          updatedAt: currentNow,
        }),
      (err) => err.code === 121,
    );

    // Reject correctOptionIndex within 0..5 yet >= actual options.length at DB validator level
    await assert.rejects(
      () =>
        db.collection(INTERVIEW_ITEMS_COLLECTION).insertOne({
          careerId: unpublishedCareer._id,
          kind: 'mcq',
          question: 'Out-of-bounds option index test question?',
          options: ['Option A', 'Option B'],
          correctOptionIndex: 2,
          explanation: null,
          published: false,
          sortOrder: 0,
          contentRevision: 1,
          createdAt: currentNow,
          updatedAt: currentNow,
        }),
      (err) => err.code === 121,
    );

    // Reject unexpected extra property in $jsonSchema
    await assert.rejects(
      () =>
        db.collection(INTERVIEW_ITEMS_COLLECTION).insertOne({
          careerId: unpublishedCareer._id,
          kind: 'qa',
          question: 'Extra field rejection test?',
          answer: 'Valid answer text here.',
          explanation: null,
          published: false,
          sortOrder: 0,
          contentRevision: 1,
          studentScore: 100,
          createdAt: currentNow,
          updatedAt: currentNow,
        }),
      (err) => err.code === 121,
    );
  });

  it('enforces 401 UNAUTHENTICATED, 403 FORBIDDEN, CSRF Origin checks, Cache-Control: no-store, and validation/404 boundaries', async () => {
    const careerId = String(unpublishedCareer._id);
    const fakeItemId = String(new ObjectId());

    const unauthGet = await request(app).get(`/api/v1/admin/careers/${careerId}/interview`);
    assert.equal(unauthGet.status, 401);
    assert.equal(unauthGet.body?.error?.code, 'UNAUTHENTICATED');
    assert.equal(unauthGet.headers['cache-control'], 'no-store');

    const studentGet = await request(app)
      .get(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', studentCookie);
    assert.equal(studentGet.status, 403);
    assert.equal(studentGet.body?.error?.code, 'FORBIDDEN');
    assert.equal(studentGet.headers['cache-control'], 'no-store');

    const csrfFail = await request(app)
      .post(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', adminCookie)
      .set('Origin', 'https://evil.example')
      .send({
        kind: 'qa',
        question: 'CSRF blocked question?',
        answer: 'Must never persist.',
      });
    assert.equal(csrfFail.status, 403);

    // Malformed IDs -> 400 VALIDATION_ERROR
    const badCareer = await request(app)
      .get('/api/v1/admin/careers/not-an-objectid/interview')
      .set('Cookie', adminCookie);
    assert.equal(badCareer.status, 400);

    // Nonexistent career -> 404 CAREER_NOT_FOUND
    const missingCareer = await request(app)
      .post(`/api/v1/admin/careers/${new ObjectId()}/interview`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        kind: 'qa',
        question: 'Valid question for missing career?',
        answer: 'Should return 404 career not found.',
      });
    assert.equal(missingCareer.status, 404);

    // Nonexistent item PATCH/DELETE -> 404 INTERVIEW_ITEM_NOT_FOUND
    const missingItemPatch = await request(app)
      .patch(`/api/v1/admin/interview/${fakeItemId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 1, question: 'Updated question missing item?' });
    assert.equal(missingItemPatch.status, 404);

    // Validation rejections: wrong options count, duplicate options, bad index, published on create, XSS
    const invalidBodies = [
      { kind: 'mcq', question: 'Too few?', options: ['Only one'], correctOptionIndex: 0 },
      {
        kind: 'mcq',
        question: 'Too many options test?',
        options: ['1', '2', '3', '4', '5', '6', '7'],
        correctOptionIndex: 0,
      },
      {
        kind: 'mcq',
        question: 'Duplicate trimmed options?',
        options: ['GET ', 'GET', 'POST'],
        correctOptionIndex: 0,
      },
      {
        kind: 'mcq',
        question: 'Empty option test?',
        options: ['Valid', '   '],
        correctOptionIndex: 0,
      },
      {
        kind: 'mcq',
        question: 'Index out of range?',
        options: ['Alpha', 'Beta'],
        correctOptionIndex: 2,
      },
      {
        kind: 'qa',
        question: 'Attempt publish on create?',
        answer: 'Should fail allowlist because published defaults false.',
        published: true,
      },
      {
        kind: 'qa',
        question: 'Script payload rejected?',
        answer: 'Look out <script>alert(1)</script>',
      },
      {
        kind: 'mcq',
        question: 'Cross-type answer field?',
        options: ['Yes', 'No'],
        correctOptionIndex: 0,
        answer: 'Not valid on MCQ',
      },
    ];

    for (const payload of invalidBodies) {
      const res = await request(app)
        .post(`/api/v1/admin/careers/${careerId}/interview`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send(payload);
      assert.equal(res.status, 400, `Expected 400 for payload: ${JSON.stringify(payload)}`);
    }
  });

  it('supports admin CRUD on unpublished careers, preserves code snippets, isolates quizRevision from Q&A/unpublished edits, and enforces concurrency 409', async () => {
    const careerId = String(unpublishedCareer._id);

    // 1. Initial empty inventory & deterministic baseline quizRevision
    const initialList = await request(app)
      .get(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', adminCookie);
    assert.equal(initialList.status, 200);
    assert.equal(initialList.body.data.items.length, 0);
    assert.equal(initialList.body.data.career.published, false);
    const emptyQuizRevision = initialList.body.data.quizRevision;
    assert.equal(emptyQuizRevision, computeQuizRevision([]));

    // 2. Create MCQ #1 (starts unpublished, starts contentRevision: 1) — does NOT change quizRevision
    const mcq1Res = await request(app)
      .post(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        kind: 'mcq',
        question: 'What does `const list: Array<string> = ["<header>"];` evaluate cleanly in TypeScript?',
        options: ['Valid generic array literal', 'Syntax error on angle brackets', 'Runtime DOM parse'],
        correctOptionIndex: 0,
        explanation: 'Generic syntax `<T>` and literal strings inside quotes are valid code.',
        sortOrder: 20,
      });
    assert.equal(mcq1Res.status, 201);
    const mcq1 = mcq1Res.body.data.item;
    assert.equal(mcq1.published, false);
    assert.equal(mcq1.contentRevision, 1);
    assert.equal(mcq1.options.length, 3);
    assert.equal(mcq1Res.body.data.quizRevision, emptyQuizRevision);

    // 3. Create Q&A item (no explanation -> explanation: null) — does NOT change quizRevision
    const qaRes = await request(app)
      .post(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        kind: 'qa',
        question: 'Explain the purpose of `React.Fragment` (`<>...</>`).',
        answer: 'Groups multiple JSX children cleanly without adding an extra DOM wrapper node.',
        sortOrder: 5,
      });
    assert.equal(qaRes.status, 201);
    const qaItem = qaRes.body.data.item;
    assert.equal(qaItem.published, false);
    assert.equal(qaItem.explanation, null);
    assert.equal(qaRes.body.data.quizRevision, emptyQuizRevision);

    // 4. Reject immutable careerId / kind edits & missing contentRevision -> 400
    const immutableAttempt = await request(app)
      .patch(`/api/v1/admin/interview/${mcq1.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 1, kind: 'qa', careerId: String(secondCareer._id) });
    assert.equal(immutableAttempt.status, 400);

    const missingRevAttempt = await request(app)
      .patch(`/api/v1/admin/interview/${mcq1.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ published: true });
    assert.equal(missingRevAttempt.status, 400);

    // Reject shrinking options below existing correctOptionIndex (set to index 2 first or check)
    const setIndex2 = await request(app)
      .patch(`/api/v1/admin/interview/${mcq1.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 1, correctOptionIndex: 2 });
    assert.equal(setIndex2.status, 200);
    assert.equal(setIndex2.body.data.item.contentRevision, 2);
    assert.equal(setIndex2.body.data.quizRevision, emptyQuizRevision); // still unpublished!

    const badShrink = await request(app)
      .patch(`/api/v1/admin/interview/${mcq1.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2, options: ['Only A', 'Only B'] });
    assert.equal(badShrink.status, 400);

    // 5. Publish MCQ #1 -> MUST invalidate quizRevision!
    const publishMcq1 = await request(app)
      .patch(`/api/v1/admin/interview/${mcq1.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2, published: true });
    assert.equal(publishMcq1.status, 200);
    assert.equal(publishMcq1.body.data.item.published, true);
    assert.equal(publishMcq1.body.data.item.contentRevision, 3);
    const revAfterPublishMcq1 = publishMcq1.body.data.quizRevision;
    assert.notEqual(revAfterPublishMcq1, emptyQuizRevision);

    // 6. Publish, edit, reorder & delete Q&A -> MUST NOT invalidate MCQ quizRevision!
    const publishQa = await request(app)
      .patch(`/api/v1/admin/interview/${qaItem.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        contentRevision: 1,
        published: true,
        sortOrder: 1,
        answer: 'Updated explanation of React Fragments and semantic HTML grouping.',
      });
    assert.equal(publishQa.status, 200);
    assert.equal(publishQa.body.data.quizRevision, revAfterPublishMcq1);

    // 7. Create & publish MCQ #2 -> MUST change quizRevision
    const mcq2Res = await request(app)
      .post(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({
        kind: 'mcq',
        question: 'Which HTTP status indicates an optimistic revision conflict?',
        options: ['404', '409', '429'],
        correctOptionIndex: 1,
        sortOrder: 10,
      });
    assert.equal(mcq2Res.status, 201);
    const mcq2Id = mcq2Res.body.data.item.id;
    assert.equal(mcq2Res.body.data.quizRevision, revAfterPublishMcq1);

    const publishMcq2 = await request(app)
      .patch(`/api/v1/admin/interview/${mcq2Id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 1, published: true });
    assert.equal(publishMcq2.status, 200);
    const revBothPublished = publishMcq2.body.data.quizRevision;
    assert.notEqual(revBothPublished, revAfterPublishMcq1);

    // Reorder published MCQ #2 -> MUST change quizRevision
    const reorderMcq2 = await request(app)
      .patch(`/api/v1/admin/interview/${mcq2Id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2, sortOrder: 30 });
    assert.equal(reorderMcq2.status, 200);
    const revReordered = reorderMcq2.body.data.quizRevision;
    assert.notEqual(revReordered, revBothPublished);

    // 8. Concurrent PATCH against contentRevision 3 on mcq1 -> 1 wins (200), 1 fails (409)!
    const [raceA, raceB] = await Promise.all([
      request(app)
        .patch(`/api/v1/admin/interview/${mcq1.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ contentRevision: 3, correctOptionIndex: 0 }),
      request(app)
        .patch(`/api/v1/admin/interview/${mcq1.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ contentRevision: 3, correctOptionIndex: 1 }),
    ]);
    const raceStatuses = [raceA.status, raceB.status].sort();
    assert.deepEqual(raceStatuses, [200, 409]);
    const winner = raceA.status === 200 ? raceA : raceB;
    const loser = raceA.status === 409 ? raceA : raceB;
    assert.equal(loser.body?.error?.code, 'REVISION_CONFLICT');
    assert.equal(winner.body.data.item.contentRevision, 4);
    assert.notEqual(winner.body.data.quizRevision, revReordered);

    // 9. Deterministic list order matches sortOrder ascending: qa (1) -> mcq1 (20) -> mcq2 (30)
    const orderedList = await request(app)
      .get(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', adminCookie);
    assert.equal(orderedList.status, 200);
    assert.deepEqual(
      orderedList.body.data.items.map((item) => item.id),
      [qaItem.id, mcq1.id, mcq2Id],
    );
    assert.deepEqual(orderedList.body.data.summary, {
      totalCount: 3,
      publishedCount: 3,
      mcqCount: 2,
      publishedMcqCount: 2,
      qaCount: 1,
      publishedQaCount: 1,
    });

    // 10. DELETE requires contentRevision -> missing 400, stale 409, valid 204 (changes quizRevision)
    const delNoRev = await request(app)
      .delete(`/api/v1/admin/interview/${mcq2Id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin);
    assert.equal(delNoRev.status, 400);

    const delStale = await request(app)
      .delete(`/api/v1/admin/interview/${mcq2Id}?contentRevision=1`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin);
    assert.equal(delStale.status, 409);
    assert.equal(delStale.body?.error?.code, 'REVISION_CONFLICT');

    const delValid = await request(app)
      .delete(`/api/v1/admin/interview/${mcq2Id}?contentRevision=3`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin);
    assert.equal(delValid.status, 204);

    // Deleting published MCQ #2 changes quizRevision!
    const listAfterDelete = await request(app)
      .get(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', adminCookie);
    assert.equal(listAfterDelete.status, 200);
    assert.notEqual(listAfterDelete.body.data.quizRevision, winner.body.data.quizRevision);

    // Deleting Q&A must NOT change quizRevision!
    const delQa = await request(app)
      .delete(`/api/v1/admin/interview/${qaItem.id}?contentRevision=2`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin);
    assert.equal(delQa.status, 204);

    const listAfterQaDelete = await request(app)
      .get(`/api/v1/admin/careers/${careerId}/interview`)
      .set('Cookie', adminCookie);
    assert.equal(
      listAfterQaDelete.body.data.quizRevision,
      listAfterDelete.body.data.quizRevision,
    );

    // Verify student enrollment and topicProgress remained completely untouched
    const activeEnrollments = await enrollmentRepo.listActiveByUserId(studentDoc._id);
    assert.equal(activeEnrollments.length, 1);
    assert.equal(String(activeEnrollments[0].careerId), String(unpublishedCareer._id));
    const completedTopics = await topicProgressRepo.listCompletedTopicIdsByUserId(studentDoc._id);
    assert.deepEqual(completedTopics, ['git-basics']);
  });
});
