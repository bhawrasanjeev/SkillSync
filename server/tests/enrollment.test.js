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
import {
  ENROLLMENTS_COLLECTION,
  ensureEnrollmentsCollection,
  createEnrollmentRepository,
} from '../src/models/enrollmentModel.js';
import { ensureUsersCollection, createUserRepository } from '../src/models/userModel.js';
import { ensureRoadmapsCollection } from '../src/models/roadmapModel.js';
import { createDiscoveryRepository } from '../src/repositories/discoveryRepository.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';
import { getCurriculumBundle, PLANNED_ROADMAP_TOPIC_MAP } from '../src/seeds/curriculum.data.js';
import { getLaunchRoadmapBySlug } from '../src/seeds/roadmap.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { createDiscoveryService } from '../src/services/discoveryService.js';
import { createEnrollmentService } from '../src/services/enrollmentService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27026;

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

describe('05C enrollment model, concurrency, isolation, and API contracts', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;
  let app;
  let studentACookie;
  let studentAId;
  let studentBCookie;
  let adminCookie;
  let fullStackCareer;
  let genaiCareer;
  let devopsCareer;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_05c_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-05c-mongod-'));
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
    await seedCurriculumCatalog({ db, bundle: getCurriculumBundle() });

    await seedAdmin({
      db,
      name: 'Enrollment Test Admin',
      email: 'enroll-admin@skillsync.local',
      password: 'admin-enroll-passphrase-2026',
    });

    fullStackCareer = await db.collection('careers').findOne({ slug: 'full-stack-developer' });
    genaiCareer = await db.collection('careers').findOne({ slug: 'genai-llm-engineer' });
    devopsCareer = await db.collection('careers').findOne({ slug: 'devops-engineer' });

    const verifiedAt = new Date();
    const publishedSlugs = ['full-stack-developer', 'genai-llm-engineer'];
    for (const career of [fullStackCareer, genaiCareer]) {
      const topicIds = PLANNED_ROADMAP_TOPIC_MAP[career.slug];
      const launchDef = getLaunchRoadmapBySlug(career.slug);
      const roadmapInsert = await db.collection('roadmaps').insertOne({
        careerId: career._id,
        version: 1,
        nodes: launchDef.nodes,
        edges: launchDef.edges,
        reviewedAt: verifiedAt,
        createdAt: verifiedAt,
        updatedAt: verifiedAt,
      });
      await db
        .collection('careers')
        .updateOne({ _id: career._id }, { $set: { publishedRoadmapId: roadmapInsert.insertedId } });

      for (const topicId of topicIds) {
        await db.collection('resources').updateOne(
          { topicId, title: `Verified Guide: ${topicId}` },
          {
            $setOnInsert: {
              topicId,
              type: 'link',
              title: `Verified Guide: ${topicId}`,
              description: null,
              language: 'en',
              isFree: true,
              verifiedAt,
              published: true,
              sortOrder: 0,
              link: { url: `https://example.org/guides/${topicId}`, providerName: 'SkillSync Guide' },
              createdAt: verifiedAt,
              updatedAt: verifiedAt,
            },
          },
          { upsert: true },
        );
      }
    }
    assert.equal(publishedSlugs.length, 2);

    const userRepo = createUserRepository(db);
    const discoveryRepo = createDiscoveryRepository(db);
    const enrollmentRepo = createEnrollmentRepository(db);
    const discoveryService = createDiscoveryService({ discoveryRepo });
    const enrollmentService = createEnrollmentService({ enrollmentRepo, discoveryRepo });

    app = createApp({
      config,
      checkDbHealth: () => checkDbHealth(client),
      userRepo,
      discoveryService,
      enrollmentService,
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 200, maxPerAccountIp: 100 },
    });

    const signupA = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: 'Student One',
        email: 'student-one@skillsync.local',
        password: 'student-one-passphrase-2026',
      })
      .expect(201);
    studentACookie = signupA.headers['set-cookie'][0].split(';')[0];
    studentAId = signupA.body.data.user.id;

    const signupB = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: 'Student Two',
        email: 'student-two@skillsync.local',
        password: 'student-two-passphrase-2026',
      })
      .expect(201);
    studentBCookie = signupB.headers['set-cookie'][0].split(';')[0];

    const loginAdmin = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: 'enroll-admin@skillsync.local',
        password: 'admin-enroll-passphrase-2026',
      })
      .expect(200);
    adminCookie = loginAdmin.headers['set-cookie'][0].split(';')[0];
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('enforces enrollments $jsonSchema and unique/single-active partial indexes', async () => {
    const indexes = await db.collection(ENROLLMENTS_COLLECTION).indexes();
    assert.equal(indexes.find((i) => i.name === 'uniq_enrollments_user_career')?.unique, true);
    assert.ok(indexes.find((i) => i.name === 'idx_enrollments_user_active'));
    const singleActiveIdx = indexes.find((i) => i.name === 'uniq_enrollments_user_single_active');
    assert.equal(singleActiveIdx?.unique, true);
    assert.deepEqual(singleActiveIdx?.partialFilterExpression, { active: true });

    await assert.rejects(() =>
      db.collection(ENROLLMENTS_COLLECTION).insertOne({
        userId: new ObjectId(),
        careerId: fullStackCareer._id,
        active: 'yes',
        enrolledAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );
  });

  it('rejects unauthenticated (401), wrong role (403), invalid IDs (400), and unpublished careers (404)', async () => {
    await request(app).get('/api/v1/me/enrollments').expect(401);
    await request(app)
      .put(`/api/v1/me/enrollments/${fullStackCareer._id}`)
      .set('Origin', config.clientOrigin)
      .expect(401);
    await request(app)
      .delete(`/api/v1/me/enrollments/${fullStackCareer._id}`)
      .set('Origin', config.clientOrigin)
      .expect(401);

    await request(app).get('/api/v1/me/enrollments').set('Cookie', adminCookie).expect(403);
    await request(app)
      .put(`/api/v1/me/enrollments/${fullStackCareer._id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(403);
    await request(app)
      .delete(`/api/v1/me/enrollments/${fullStackCareer._id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(403);

    await request(app)
      .put('/api/v1/me/enrollments/not-a-valid-id')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(400);
    await request(app)
      .put('/api/v1/me/enrollments/twelvechars1')
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(400);

    // Unpublished devops career and nonexistent ObjectId both fail closed with 404
    await request(app)
      .put(`/api/v1/me/enrollments/${devopsCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(404);
    await request(app)
      .put(`/api/v1/me/enrollments/${new ObjectId()}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(404);
  });

  it('handles concurrent enrollment without duplicates, enforces single active course with confirm-to-switch, soft-unenroll, and reactivation', async () => {
    // Seed a simulated topicProgress record to prove enrollment lifecycle never modifies or deletes progress
    await db.collection('topicProgress').insertOne({
      userId: new ObjectId(studentAId),
      topicId: 'git-basics',
      completedAt: new Date(),
    });

    // Fire 6 concurrent PUT enrollments for the same user & career
    const concurrentResults = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app)
          .put(`/api/v1/me/enrollments/${fullStackCareer._id}`)
          .set('Cookie', studentACookie)
          .set('Origin', config.clientOrigin),
      ),
    );
    for (const res of concurrentResults) {
      assert.equal(res.status, 200);
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.body.data.enrollment.slug, 'full-stack-developer');
      assert.equal(res.body.data.enrollment.active, true);
      assert.equal(res.body.data.switchedFromCareer, null);
    }

    const totalDocs = await db
      .collection(ENROLLMENTS_COLLECTION)
      .countDocuments({ userId: new ObjectId(studentAId), careerId: fullStackCareer._id });
    assert.equal(totalDocs, 1);

    const firstId = concurrentResults[0].body.data.enrollment.id;

    // Invalid body payload rejected with 400
    await request(app)
      .put(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .send({ replaceExisting: 'yes' })
      .expect(400);

    // Enrolling in a second career without replaceExisting returns 409 ACTIVE_ENROLLMENT_CONFLICT
    const conflictRes = await request(app)
      .put(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(409);
    assert.equal(conflictRes.body.error.code, 'ACTIVE_ENROLLMENT_CONFLICT');
    assert.equal(conflictRes.body.error.details.activeCareer.slug, 'full-stack-developer');

    // Confirm switching with replaceExisting: true deactivates Full-Stack and activates GenAI
    const genaiRes = await request(app)
      .put(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .send({ replaceExisting: true })
      .expect(200);
    assert.equal(genaiRes.body.data.enrollment.slug, 'genai-llm-engineer');
    assert.equal(genaiRes.body.data.switchedFromCareer.slug, 'full-stack-developer');

    const listRes = await request(app)
      .get('/api/v1/me/enrollments')
      .set('Cookie', studentACookie)
      .expect(200);
    assert.equal(listRes.body.data.enrollments.length, 1);
    assert.equal(listRes.body.data.enrollments[0].slug, 'genai-llm-engineer');

    const deactivatedFsDoc = await db
      .collection(ENROLLMENTS_COLLECTION)
      .findOne({ userId: new ObjectId(studentAId), careerId: fullStackCareer._id });
    assert.equal(deactivatedFsDoc.active, false);
    assert.ok(deactivatedFsDoc.unenrolledAt instanceof Date);

    // Cross-student isolation: Student B sees 0 enrollments and cannot deactivate Student A's enrollment
    const listBRes = await request(app)
      .get('/api/v1/me/enrollments')
      .set('Cookie', studentBCookie)
      .expect(200);
    assert.deepEqual(listBRes.body.data.enrollments, []);

    await request(app)
      .delete(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentBCookie)
      .set('Origin', config.clientOrigin)
      .expect(204);

    // Student A's active enrollment remains intact
    const listAAfterB = await request(app)
      .get('/api/v1/me/enrollments')
      .set('Cookie', studentACookie)
      .expect(200);
    assert.equal(listAAfterB.body.data.enrollments.length, 1);

    // Student A soft-unenrolls from GenAI (204 No Content, repeatable)
    await request(app)
      .delete(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(204);
    await request(app)
      .delete(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(204);

    // Re-enroll into Full-Stack reactivates the exact same original document _id without creating duplicates
    const reactivatedRes = await request(app)
      .put(`/api/v1/me/enrollments/${fullStackCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(200);
    assert.equal(reactivatedRes.body.data.enrollment.id, firstId);
    assert.equal(reactivatedRes.body.data.enrollment.active, true);
    assert.equal(
      await db
        .collection(ENROLLMENTS_COLLECTION)
        .countDocuments({ userId: new ObjectId(studentAId), careerId: fullStackCareer._id }),
      1,
    );

    // Verify topicProgress remained completely intact across all switches and unenrollments
    const progressDoc = await db
      .collection('topicProgress')
      .findOne({ userId: new ObjectId(studentAId), topicId: 'git-basics' });
    assert.ok(progressDoc);
  });

  it('keeps unavailable enrollment visible without leaking content and allows student switching or unenrollment', async () => {
    // Switch Student A to genaiCareer first
    await request(app)
      .put(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .send({ replaceExisting: true })
      .expect(200);

    // Clear publishedRoadmapId manually on genaiCareer to simulate temporary unpublication
    await db
      .collection('careers')
      .updateOne({ _id: genaiCareer._id }, { $set: { publishedRoadmapId: null } });

    const listRes = await request(app)
      .get('/api/v1/me/enrollments')
      .set('Cookie', studentACookie)
      .expect(200);

    const unavailableItem = listRes.body.data.enrollments.find(
      (item) => item.careerId === String(genaiCareer._id),
    );
    assert.ok(unavailableItem);
    assert.equal(unavailableItem.available, false);
    assert.equal(unavailableItem.requiredTopicCount, null);
    assert.equal(unavailableItem.estimatedMinutes, null);
    assert.equal(unavailableItem.estimatedHours, null);

    // Cannot newly re-enroll while unavailable (404), but CAN unenroll cleanly (204)
    await request(app)
      .put(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentBCookie)
      .set('Origin', config.clientOrigin)
      .expect(404);

    await request(app)
      .delete(`/api/v1/me/enrollments/${genaiCareer._id}`)
      .set('Cookie', studentACookie)
      .set('Origin', config.clientOrigin)
      .expect(204);

    const listAfterDelete = await request(app)
      .get('/api/v1/me/enrollments')
      .set('Cookie', studentACookie)
      .expect(200);
    assert.equal(
      listAfterDelete.body.data.enrollments.some((item) => item.careerId === String(genaiCareer._id)),
      false,
    );
  });
});
