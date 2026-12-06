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
  computeQuizRevision,
  createInterviewItemRepository,
  ensureInterviewItemsCollection,
} from '../src/models/interviewItemModel.js';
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
import { createAdminInterviewService } from '../src/services/adminInterviewService.js';
import { createRoadmapOperatorService } from '../src/services/roadmapOperatorService.js';
import { createStudentInterviewService } from '../src/services/studentInterviewService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27038;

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

describe('09B Student interview APIs, fail-closed eligibility, stateless grading & quizRevision on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;
  let app;
  let studentCookie;
  let adminCookie;
  let studentDoc;
  let enrolledCareer;
  let unenrolledEligibleCareer;
  let unpublishedCareer;
  let enrollmentRepo;
  let topicProgressRepo;
  let interviewItemRepo;
  let snapshotCallCount;
  let currentNow;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_09b_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    currentNow = new Date('2026-12-06T11:15:00Z');
    snapshotCallCount = 0;
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-mongo-09b-'));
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
    await seedLaunchRoadmaps({ db });

    const resourceRepo = createResourceRepository(db);
    const eligibleTopics = new Set([
      ...PLANNED_ROADMAP_TOPIC_MAP['data-analyst'],
      ...PLANNED_ROADMAP_TOPIC_MAP['full-stack-developer'],
    ]);
    for (const topicId of eligibleTopics) {
      await resourceRepo.create({
        topicId,
        type: 'link',
        title: `Official ${topicId} Docs`,
        description: `Verified reference for ${topicId}.`,
        language: 'en',
        isFree: true,
        published: true,
        verifiedAt: currentNow,
        contentRevision: 1,
        sortOrder: 1,
        link: { url: `https://example.org/${topicId}`, providerName: 'Docs' },
        createdAt: currentNow,
        updatedAt: currentNow,
      });
    }

    const operator = createRoadmapOperatorService({ db, getNow: () => currentNow });
    await operator.reviewRoadmapVersion({ careerSlug: 'data-analyst', version: 1 });
    await operator.publishReviewedRoadmap({ careerSlug: 'data-analyst', version: 1 });
    await operator.reviewRoadmapVersion({ careerSlug: 'full-stack-developer', version: 1 });
    await operator.publishReviewedRoadmap({ careerSlug: 'full-stack-developer', version: 1 });

    const userRepo = createUserRepository(db);
    await seedAdmin({
      db,
      name: 'Interview Admin',
      email: 'interview-admin-09b@skillsync.local',
      password: 'admin-strong-interview-passphrase-2026',
      now: currentNow,
    });

    const discoveryRepo = createDiscoveryRepository(db);
    const baseInterviewRepo = createInterviewItemRepository(db);
    interviewItemRepo = {
      ...baseInterviewRepo,
      async listPublishedMcqsByCareerId(careerId) {
        snapshotCallCount += 1;
        return baseInterviewRepo.listPublishedMcqsByCareerId(careerId);
      },
    };
    enrollmentRepo = createEnrollmentRepository(db);
    topicProgressRepo = createTopicProgressRepository(db);

    app = createApp({
      config,
      checkDbHealth: () => checkDbHealth(),
      userRepo,
      studentInterviewService: createStudentInterviewService({
        discoveryRepo,
        interviewItemRepo,
        getNow: () => currentNow,
      }),
      adminInterviewService: createAdminInterviewService({
        interviewItemRepo: baseInterviewRepo,
        getNow: () => currentNow,
      }),
      interviewGradeRateOptions: { windowMs: 60_000, maxRequests: 25 },
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 200, maxPerAccountIp: 100 },
      getNow: () => currentNow,
    });

    const signupRes = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: 'Quiz Student',
        email: 'student-09b@skillsync.local',
        password: 'student-strong-interview-passphrase-2026',
      });
    assert.equal(signupRes.status, 201);
    studentCookie = signupRes.headers['set-cookie'];
    studentDoc = await db
      .collection('users')
      .findOne({ normalizedEmail: 'student-09b@skillsync.local' });

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: 'interview-admin-09b@skillsync.local',
        password: 'admin-strong-interview-passphrase-2026',
      });
    assert.equal(adminLoginRes.status, 200);
    adminCookie = adminLoginRes.headers['set-cookie'];

    enrolledCareer = await db.collection('careers').findOne({ slug: 'data-analyst' });
    unenrolledEligibleCareer = await db.collection('careers').findOne({ slug: 'full-stack-developer' });
    unpublishedCareer = await db.collection('careers').findOne({ slug: 'devops-engineer' });

    await enrollmentRepo.activateEnrollment({
      userId: studentDoc._id,
      careerId: enrolledCareer._id,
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

  it('enforces auth (401), student role (403), Cache-Control: no-store, CSRF, fail-closed 404 on unpublished careers, and empty interview arrays safely', async () => {
    const unauth = await request(app).get('/api/v1/careers/data-analyst/interview');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.body?.error?.code, 'UNAUTHENTICATED');
    assert.equal(unauth.headers['cache-control'], 'no-store');

    const adminBlocked = await request(app)
      .get('/api/v1/careers/data-analyst/interview')
      .set('Cookie', adminCookie);
    assert.equal(adminBlocked.status, 403);
    assert.equal(adminBlocked.headers['cache-control'], 'no-store');

    const badSlug = await request(app)
      .get('/api/v1/careers/Bad_Slug/interview')
      .set('Cookie', studentCookie);
    assert.equal(badSlug.status, 400);

    const unpublishedGet = await request(app)
      .get(`/api/v1/careers/${unpublishedCareer.slug}/interview`)
      .set('Cookie', studentCookie);
    assert.equal(unpublishedGet.status, 404);

    const nonexistentGet = await request(app)
      .get('/api/v1/careers/no-such-career/interview')
      .set('Cookie', studentCookie);
    assert.equal(nonexistentGet.status, 404);

    // Unenrolled student CAN browse an eligible published career's interview page (empty initially)
    const emptyUnenrolled = await request(app)
      .get(`/api/v1/careers/${unenrolledEligibleCareer.slug}/interview`)
      .set('Cookie', studentCookie);
    assert.equal(emptyUnenrolled.status, 200);
    assert.equal(emptyUnenrolled.headers['cache-control'], 'no-store');
    assert.deepEqual(emptyUnenrolled.body.data.qaItems, []);
    assert.deepEqual(emptyUnenrolled.body.data.mcqs, []);
    assert.equal(emptyUnenrolled.body.data.quizRevision, computeQuizRevision([]));

    // Empty quiz submission returns safe zero counts without division by zero
    const emptyGrade = await request(app)
      .post(`/api/v1/careers/${unenrolledEligibleCareer.slug}/interview/grade`)
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({ quizRevision: emptyUnenrolled.body.data.quizRevision, answers: [] });
    assert.equal(emptyGrade.status, 200);
    assert.equal(emptyGrade.body.data.totalQuestions, 0);
    assert.equal(emptyGrade.body.data.percentage, 0);

    // CSRF rejection on grading endpoint
    const csrfGrade = await request(app)
      .post(`/api/v1/careers/${unenrolledEligibleCareer.slug}/interview/grade`)
      .set('Cookie', studentCookie)
      .set('Origin', 'https://malicious.example')
      .send({ quizRevision: emptyUnenrolled.body.data.quizRevision, answers: [] });
    assert.equal(csrfGrade.status, 403);
  });

  it('hides unpublished items and pre-submission MCQ answer keys, grades accurately using a single snapshot, rejects forged/invalid inputs, and leaves progress untouched', async () => {
    const careerId = String(enrolledCareer._id);
    const otherCareerId = String(unenrolledEligibleCareer._id);

    // Seed published Q&A, unpublished Q&A, 2 published MCQs, 1 unpublished MCQ, and 1 MCQ on sibling career
    const createItem = (targetCareerId, payload) =>
      request(app)
        .post(`/api/v1/admin/careers/${targetCareerId}/interview`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send(payload);

    const publishItem = (id, rev) =>
      request(app)
        .patch(`/api/v1/admin/interview/${id}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ contentRevision: rev, published: true });

    const qaPubRes = await createItem(careerId, {
      kind: 'qa',
      question: 'Explain SQL `GROUP BY` vs `HAVING` with `<T>` safety.',
      answer: 'GROUP BY aggregates rows; HAVING filters grouped aggregates cleanly.',
      explanation: 'Remember WHERE runs before grouping.',
      sortOrder: 1,
    });
    const qaPubId = qaPubRes.body.data.item.id;
    await publishItem(qaPubId, 1);

    await createItem(careerId, {
      kind: 'qa',
      question: 'Unpublished Q&A must stay invisible?',
      answer: 'SECRET_UNPUBLISHED_QA_ANSWER',
      sortOrder: 2,
    });

    const mcq1Create = await createItem(careerId, {
      kind: 'mcq',
      question: 'Which clause filters grouped rows in SQL?',
      options: ['WHERE', 'HAVING', 'ORDER BY'],
      correctOptionIndex: 1,
      explanation: 'HAVING filters aggregated groups after GROUP BY.',
      sortOrder: 10,
    });
    const mcq1Id = mcq1Create.body.data.item.id;
    await publishItem(mcq1Id, 1);

    const mcq2Create = await createItem(careerId, {
      kind: 'mcq',
      question: 'What does `COUNT(*)` return when no rows match a query?',
      options: ['NULL', '0', 'Throws error'],
      correctOptionIndex: 1,
      explanation: 'COUNT(*) returns integer 0 for an empty result set.',
      sortOrder: 20,
    });
    const mcq2Id = mcq2Create.body.data.item.id;
    await publishItem(mcq2Id, 1);

    const unpubMcqCreate = await createItem(careerId, {
      kind: 'mcq',
      question: 'Unpublished MCQ stays hidden?',
      options: ['Hidden', 'Visible'],
      correctOptionIndex: 0,
      sortOrder: 5,
    });
    const unpubMcqId = unpubMcqCreate.body.data.item.id;

    const crossMcqCreate = await createItem(otherCareerId, {
      kind: 'mcq',
      question: 'Sibling Full-Stack MCQ?',
      options: ['HTML', 'SQL'],
      correctOptionIndex: 0,
      sortOrder: 1,
    });
    const crossMcqId = crossMcqCreate.body.data.item.id;
    await publishItem(crossMcqId, 1);

    // 1. Pre-submission fetch: only published items, zero answer keys / explanations on MCQs
    const getRes = await request(app)
      .get('/api/v1/careers/data-analyst/interview')
      .set('Cookie', studentCookie);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.qaItems.length, 1);
    assert.equal(getRes.body.data.qaItems[0].id, qaPubId);
    assert.equal(getRes.body.data.mcqs.length, 2);
    assert.deepEqual(
      getRes.body.data.mcqs.map((m) => m.id),
      [mcq1Id, mcq2Id],
    );
    for (const mcq of getRes.body.data.mcqs) {
      assert.equal('correctOptionIndex' in mcq, false);
      assert.equal('correctAnswer' in mcq, false);
      assert.equal('explanation' in mcq, false);
      assert.equal('contentRevision' in mcq, false);
    }
    const { quizRevision } = getRes.body.data;

    // 2. Reject invalid / forged / incomplete / duplicate / cross-career grading submissions
    const badPayloads = [
      {
        quizRevision,
        answers: [{ questionId: mcq1Id, selectedOptionIndex: 1 }], // missing question 2
      },
      {
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq1Id, selectedOptionIndex: 0 }, // duplicate ID
        ],
      },
      {
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: crossMcqId, selectedOptionIndex: 0 }, // cross-career ID!
        ],
      },
      {
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: String(new ObjectId()), selectedOptionIndex: 0 }, // unknown ID
        ],
      },
      {
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 3 }, // index >= options.length (3 options: 0..2)
        ],
      },
      {
        quizRevision,
        score: 100, // forged extra key!
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 1 },
        ],
      },
    ];
    for (const badBody of badPayloads) {
      const badRes = await request(app)
        .post('/api/v1/careers/data-analyst/interview/grade')
        .set('Cookie', studentCookie)
        .set('Origin', config.clientOrigin)
        .send(badBody);
      assert.equal(badRes.status, 400, `Expected 400 for bad grade body: ${JSON.stringify(badBody)}`);
    }

    // 3. Single snapshot verification + repeatable 100%, 50%, 0% grading
    snapshotCallCount = 0;
    const fullPass = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 1 },
        ],
      });
    assert.equal(fullPass.status, 200);
    assert.equal(snapshotCallCount, 1, 'Expected single authoritative DB snapshot for revision check + grading');
    assert.equal(fullPass.body.data.totalQuestions, 2);
    assert.equal(fullPass.body.data.correctCount, 2);
    assert.equal(fullPass.body.data.incorrectCount, 0);
    assert.equal(fullPass.body.data.percentage, 100);
    assert.equal(fullPass.body.data.results[0].correctAnswer, 'HAVING');
    assert.equal(fullPass.body.data.results[0].isCorrect, true);
    assert.equal(
      fullPass.body.data.results[0].explanation,
      'HAVING filters aggregated groups after GROUP BY.',
    );

    const partialPass = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 0 }, // wrong
          { questionId: mcq2Id, selectedOptionIndex: 1 }, // right
        ],
      });
    assert.equal(partialPass.status, 200);
    assert.equal(partialPass.body.data.correctCount, 1);
    assert.equal(partialPass.body.data.incorrectCount, 1);
    assert.equal(partialPass.body.data.percentage, 50);
    assert.equal(partialPass.body.data.results[0].selectedAnswer, 'WHERE');
    assert.equal(partialPass.body.data.results[0].correctAnswer, 'HAVING');
    assert.equal(partialPass.body.data.results[0].isCorrect, false);

    const zeroPass = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 0 },
          { questionId: mcq2Id, selectedOptionIndex: 0 },
        ],
      });
    assert.equal(zeroPass.status, 200);
    assert.equal(zeroPass.body.data.correctCount, 0);
    assert.equal(zeroPass.body.data.incorrectCount, 2);
    assert.equal(zeroPass.body.data.percentage, 0);

    // 4. Unrelated Q&A edit & unpublished MCQ edit do NOT invalidate published quizRevision
    await request(app)
      .patch(`/api/v1/admin/interview/${qaPubId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2, answer: 'Edited Q&A answer leaves published MCQ quiz valid.' });

    await request(app)
      .patch(`/api/v1/admin/interview/${unpubMcqId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 1, question: 'Updated unpublished MCQ still hidden!' });

    const stillValidAfterUnrelated = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 1 },
        ],
      });
    assert.equal(stillValidAfterUnrelated.status, 200);

    // 5. Published MCQ changes (add/publish, edit, reorder, unpublish, delete) MUST yield 409 QUIZ_REVISION_CONFLICT
    // 5a) Edit published MCQ
    await request(app)
      .patch(`/api/v1/admin/interview/${mcq1Id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2, question: 'Updated: Which SQL clause filters grouped rows?' });

    const conflictAfterEdit = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 1 },
        ],
      });
    assert.equal(conflictAfterEdit.status, 409);
    assert.equal(conflictAfterEdit.body?.error?.code, 'QUIZ_REVISION_CONFLICT');

    // Refresh revision -> Reorder published MCQ -> must invalidate prior revision
    const revAfterEdit = (
      await request(app).get('/api/v1/careers/data-analyst/interview').set('Cookie', studentCookie)
    ).body.data.quizRevision;

    await request(app)
      .patch(`/api/v1/admin/interview/${mcq2Id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2, sortOrder: 1 });

    const conflictAfterReorder = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision: revAfterEdit,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 1 },
        ],
      });
    assert.equal(conflictAfterReorder.status, 409);

    // Refresh revision -> Publish another MCQ -> must invalidate prior revision
    const revAfterReorder = (
      await request(app).get('/api/v1/careers/data-analyst/interview').set('Cookie', studentCookie)
    ).body.data.quizRevision;

    await publishItem(unpubMcqId, 2);
    const conflictAfterAddPublish = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision: revAfterReorder,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 1 },
        ],
      });
    assert.equal(conflictAfterAddPublish.status, 409);

    // Refresh revision -> Unpublish MCQ -> must invalidate prior revision
    const revWithThree = (
      await request(app).get('/api/v1/careers/data-analyst/interview').set('Cookie', studentCookie)
    ).body.data.quizRevision;

    await request(app)
      .patch(`/api/v1/admin/interview/${unpubMcqId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 3, published: false });

    const conflictAfterUnpublish = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision: revWithThree,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 1 },
          { questionId: unpubMcqId, selectedOptionIndex: 0 },
        ],
      });
    assert.equal(conflictAfterUnpublish.status, 409);

    // Refresh revision -> Delete published MCQ -> must invalidate prior revision
    const revBeforeDelete = (
      await request(app).get('/api/v1/careers/data-analyst/interview').set('Cookie', studentCookie)
    ).body.data.quizRevision;

    await request(app)
      .delete(`/api/v1/admin/interview/${mcq2Id}?contentRevision=3`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin);

    const conflictAfterDelete = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({
        quizRevision: revBeforeDelete,
        answers: [
          { questionId: mcq1Id, selectedOptionIndex: 1 },
          { questionId: mcq2Id, selectedOptionIndex: 1 },
        ],
      });
    assert.equal(conflictAfterDelete.status, 409);

    // 6. Verify no extra attempt collections exist and enrollments/topicProgress stay completely untouched
    const collectionNames = (await db.listCollections().toArray()).map((c) => c.name).sort();
    assert.equal(collectionNames.some((n) => /attempt|history|score|analytics/i.test(n)), false);

    const activeEnrollments = await enrollmentRepo.listActiveByUserId(studentDoc._id);
    assert.equal(activeEnrollments.length, 1);
    assert.equal(String(activeEnrollments[0].careerId), careerId);

    const completedTopics = await topicProgressRepo.listCompletedTopicIdsByUserId(studentDoc._id);
    assert.deepEqual(completedTopics, ['git-basics']);

    // 7. Career becomes unavailable -> student interview GET & POST fail closed with 404
    await db
      .collection('careers')
      .updateOne({ _id: enrolledCareer._id }, { $set: { publishedRoadmapId: null } });

    const hiddenGet = await request(app)
      .get('/api/v1/careers/data-analyst/interview')
      .set('Cookie', studentCookie);
    assert.equal(hiddenGet.status, 404);

    const hiddenPost = await request(app)
      .post('/api/v1/careers/data-analyst/interview/grade')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .send({ quizRevision: revBeforeDelete, answers: [] });
    assert.equal(hiddenPost.status, 404);
  });

  it('enforces bounded rate limiting on POST /api/v1/careers/:slug/interview/grade', async () => {
    const tightApp = createApp({
      config,
      checkDbHealth: () => checkDbHealth(),
      userRepo: createUserRepository(db),
      studentInterviewService: createStudentInterviewService({
        discoveryRepo: createDiscoveryRepository(db),
        interviewItemRepo,
        getNow: () => currentNow,
      }),
      interviewGradeRateOptions: { windowMs: 60_000, maxRequests: 2 },
      getNow: () => currentNow,
    });

    const interviewRes = await request(tightApp)
      .get(`/api/v1/careers/${unenrolledEligibleCareer.slug}/interview`)
      .set('Cookie', studentCookie);
    assert.equal(interviewRes.status, 200);
    const { quizRevision, mcqs } = interviewRes.body.data;
    const answers = mcqs.map((q) => ({ questionId: q.id, selectedOptionIndex: 0 }));

    const sendAttempt = () =>
      request(tightApp)
        .post(`/api/v1/careers/${unenrolledEligibleCareer.slug}/interview/grade`)
        .set('Cookie', studentCookie)
        .set('Origin', config.clientOrigin)
        .send({ quizRevision, answers });

    const r1 = await sendAttempt();
    const r2 = await sendAttempt();
    const r3 = await sendAttempt();
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    assert.equal(r3.body?.error?.code, 'RATE_LIMITED');
  });
});
