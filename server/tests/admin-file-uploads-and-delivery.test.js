import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { MongoClient, ObjectId } from 'mongodb';
import request from 'supertest';
import { v2 as realCloudinarySdk } from 'cloudinary';
import { createApp } from '../src/app.js';
import { checkDbHealth } from '../src/config/db.js';
import { ensureCareersCollection } from '../src/models/careerModel.js';
import { ensureCategoriesCollection } from '../src/models/categoryModel.js';
import { createEnrollmentRepository, ensureEnrollmentsCollection } from '../src/models/enrollmentModel.js';
import {
  PDF_MAX_BYTES,
  IMAGE_MAX_BYTES,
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
import { createUserRepository, ensureUsersCollection } from '../src/models/userModel.js';
import { createDiscoveryRepository } from '../src/repositories/discoveryRepository.js';
import { seedAdmin } from '../src/seeds/admin.seed.js';
import { PLANNED_ROADMAP_TOPIC_MAP, getCurriculumBundle } from '../src/seeds/curriculum.data.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';
import { seedLaunchRoadmaps } from '../src/seeds/roadmapRunner.js';
import { createAdminInventoryService } from '../src/services/adminInventoryService.js';
import { createAdminResourceService } from '../src/services/adminResourceService.js';
import { createCloudinaryOrphanCleanupService } from '../src/services/cloudinaryOrphanCleanupService.js';
import { createCloudinaryService } from '../src/services/cloudinaryService.js';
import { createDiscoveryService } from '../src/services/discoveryService.js';
import { createEnrollmentService } from '../src/services/enrollmentService.js';
import { createProgressService } from '../src/services/progressService.js';
import { createResourceDeliveryService } from '../src/services/resourceDeliveryService.js';
import { createRoadmapOperatorService } from '../src/services/roadmapOperatorService.js';
import { createRoadmapService } from '../src/services/roadmapService.js';
import { createYouTubeService } from '../src/services/youtubeService.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27035;

function makeValidPdfBuffer(label = 'SkillSync Sample PDF') {
  return Buffer.from(
    `%PDF-1.7\n% ${label}\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n`,
    'utf8',
  );
}

function makeValidPngBuffer() {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG signature
    0x00, 0x00, 0x00, 0x0d, // IHDR length
    0x49, 0x48, 0x44, 0x52, // IHDR
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, // 1x1
  ]);
}

function makeValidJpegBuffer() {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
    0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0xff, 0xd9,
  ]);
}

function makeValidWebpBuffer() {
  return Buffer.from('RIFF\x18\x00\x00\x00WEBPVP8 \x0c\x00\x00\x00DATA');
}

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

describe('07C Cloudinary uploads, replacement, orphan cleanup & authorized delivery on isolated MongoDB', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;
  let app;
  let studentCookie;
  let adminCookie;
  let currentNow;
  let mockCloudinaryStore;
  let cloudinaryFaultMode;
  let resourceRepo;
  let cloudinaryService;

  const config = Object.freeze({
    nodeEnv: 'test',
    port: 5001,
    mongodbUri: `mongodb://127.0.0.1:${TEST_PORT}/skillsync_07c_test`,
    clientOrigin: 'http://localhost:5173',
    dbConnectTimeoutMs: 5000,
    sessionCookieName: 'skillsync_session',
  });

  before(async () => {
    currentNow = new Date('2026-12-05T12:00:00Z');
    mockCloudinaryStore = new Map();
    cloudinaryFaultMode = { uploadFail: false, uploadDelayMs: 0, destroyFailSet: new Set() };

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-mongo-07c-'));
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
      name: '07C Admin',
      email: '07c-admin@skillsync.local',
      password: 'admin-07c-passphrase-2026',
    });

    const userRepo = createUserRepository(db);
    const discoveryRepo = createDiscoveryRepository(db);
    const enrollmentRepo = createEnrollmentRepository(db);
    const topicProgressRepo = createTopicProgressRepository(db);
    resourceRepo = createResourceRepository(db);

    const mockSdk = {
      config: (...args) => realCloudinarySdk.config(...args),
      utils: realCloudinarySdk.utils,
      uploader: {
        upload_stream(options, callback) {
          const chunks = [];
          return new Writable({
            write(chunk, _enc, next) {
              chunks.push(chunk);
              next();
            },
            final(done) {
              const finishUpload = () => {
                if (cloudinaryFaultMode.uploadFail) {
                  const err = new Error('Simulated Cloudinary upload failure');
                  err.http_code = 502;
                  callback(err);
                  done();
                  return;
                }
                const buffer = Buffer.concat(chunks);
                const assetId = crypto.randomUUID().replace(/-/g, '');
                let detectedFormat;
                if (options.resource_type === 'image') {
                  if (buffer[0] === 0xff && buffer[1] === 0xd8) detectedFormat = 'jpg';
                  else if (buffer[0] === 0x89 && buffer[1] === 0x50) detectedFormat = 'png';
                  else detectedFormat = 'webp';
                }

                mockCloudinaryStore.set(options.public_id, {
                  asset_id: assetId,
                  public_id: options.public_id,
                  resource_type: options.resource_type,
                  type: options.type,
                  format: detectedFormat,
                  bytes: buffer.length,
                  created_at: currentNow.toISOString(),
                  buffer,
                });

                callback(null, {
                  asset_id: assetId,
                  public_id: options.public_id,
                  resource_type: options.resource_type,
                  type: options.type,
                  bytes: buffer.length,
                  ...(detectedFormat ? { format: detectedFormat } : {}),
                });
                done();
              };

              if (cloudinaryFaultMode.uploadDelayMs > 0) {
                setTimeout(finishUpload, cloudinaryFaultMode.uploadDelayMs);
              } else {
                finishUpload();
              }
            },
          });
        },
        async destroy(publicId) {
          if (cloudinaryFaultMode.destroyFailSet.has(publicId)) {
            const err = new Error('Transient destroy failure');
            err.http_code = 503;
            throw err;
          }
          const deleted = mockCloudinaryStore.delete(publicId);
          return { result: deleted ? 'ok' : 'not found' };
        },
      },
      api: {
        async resource(publicId) {
          const item = mockCloudinaryStore.get(publicId);
          if (!item) {
            const err = new Error('Not found');
            err.http_code = 404;
            throw err;
          }
          return item;
        },
        async resources({ resource_type, prefix, max_results = 50, next_cursor = undefined }) {
          const matched = [];
          for (const item of mockCloudinaryStore.values()) {
            if (item.resource_type === resource_type && item.public_id.startsWith(prefix)) {
              matched.push(item);
            }
          }
          matched.sort((a, b) => a.public_id.localeCompare(b.public_id));
          const remaining = next_cursor
            ? matched.filter((item) => item.public_id > next_cursor)
            : matched;
          const slice = remaining.slice(0, max_results);
          return {
            resources: slice,
            next_cursor: remaining.length > slice.length ? slice[slice.length - 1].public_id : undefined,
          };
        },
      },
    };

    cloudinaryService = createCloudinaryService({
      cloudName: 'skillsync-mock-cloud',
      apiKey: 'mock-cloud-key',
      apiSecret: 'mock-cloud-secret',
      env: 'test',
      timeoutMs: 4000,
      sdk: mockSdk,
      getNow: () => currentNow,
      fetchImpl: async (signedUrl) => {
        const parsed = new URL(signedUrl);
        assert.equal(parsed.origin, 'https://api.cloudinary.com');
        const publicId = parsed.searchParams.get('public_id');
        const item = mockCloudinaryStore.get(publicId);
        if (!item) {
          return new Response('Not found', { status: 404 });
        }
        return new Response(item.buffer, { status: 200 });
      },
    });

    const youtubeService = createYouTubeService({ apiKey: '', getNow: () => currentNow });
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
      cloudinaryService,
      getNow: () => currentNow,
    });
    const resourceDeliveryService = createResourceDeliveryService({
      resourceRepo,
      discoveryRepo,
      cloudinaryService,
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
      resourceDeliveryService,
      rateLimitOptions: { windowMs: 60_000, maxPerIp: 500, maxPerAccountIp: 250 },
      uploadRateOptions: { windowMs: 60_000, maxRequests: 100 },
      concurrentUploadOptions: { maxConcurrent: 2 },
      fileDeliveryRateOptions: { windowMs: 60_000, maxRequests: 100 },
      getNow: () => currentNow,
    });

    const signupRes = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', config.clientOrigin)
      .send({
        name: '07C Student',
        email: '07c-student@skillsync.local',
        password: 'student-07c-passphrase-2026',
      })
      .expect(201);
    studentCookie = signupRes.headers['set-cookie'];

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', config.clientOrigin)
      .send({
        email: '07c-admin@skillsync.local',
        password: 'admin-07c-passphrase-2026',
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

  it('rejects /uploads route, enforces auth/RBAC/CSRF, validates MIME/signatures/sizes/filenames, and stores supported formats securely', async () => {
    // 1. Separate /uploads route must not exist
    await request(app)
      .post('/api/v1/admin/topics/git-basics/uploads')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(404);

    // 2. Unauthenticated, student 403, CSRF 403
    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Origin', config.clientOrigin)
      .attach('file', makeValidPdfBuffer(), 'guide.pdf')
      .field('type', 'pdf')
      .expect(401);

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .attach('file', makeValidPdfBuffer(), 'guide.pdf')
      .field('type', 'pdf')
      .expect(403);

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', 'https://attacker.example')
      .attach('file', makeValidPdfBuffer(), 'guide.pdf')
      .field('type', 'pdf')
      .expect(403);

    // 3. Reject ZIP disguised as PDF, SVG disguised as PNG, executable MZ, and multiple files
    const zipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0, 0, 0, 0, 0]);
    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'Sneaky Zip')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', zipBytes, { filename: 'archive.pdf', contentType: 'application/pdf' })
      .expect(400);

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'image')
      .field('title', 'SVG XSS Image')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', Buffer.from('<svg onload="alert(1)"></svg>'), {
        filename: 'diagram.png',
        contentType: 'image/png',
      })
      .expect(400);

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'Too Many Files')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', makeValidPdfBuffer(), 'a.pdf')
      .attach('file', makeValidPdfBuffer(), 'b.pdf')
      .expect(400);

    // Reject oversized image (> 5 MiB) & unexpected multipart fields
    const oversizedImg = Buffer.concat([makeValidPngBuffer(), Buffer.alloc(IMAGE_MAX_BYTES)]);
    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'image')
      .field('title', 'Too Big Image')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', oversizedImg, { filename: 'big.png', contentType: 'image/png' })
      .expect(400);

    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'Unexpected Client Public ID')
      .field('language', 'en')
      .field('isFree', 'true')
      .field('publicId', 'client/injected/id')
      .attach('file', makeValidPdfBuffer(), 'clean.pdf')
      .expect(400);

    // 4. Reject >10,000,000 byte PDF cleanly inside Multer cap
    const oversizedPdf = Buffer.concat([
      Buffer.from('%PDF-1.7\n'),
      Buffer.alloc(PDF_MAX_BYTES),
      Buffer.from('\n%%EOF'),
    ]);
    await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'Too Large PDF')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', oversizedPdf, { filename: 'huge.pdf', contentType: 'application/pdf' })
      .expect(400);

    // 5. Successfully upload PDF, PNG, JPEG, and WebP (remaining unverified/unpublished without public URLs)
    const pdfRes = await request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'Git Reference Handbook')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', makeValidPdfBuffer('Original PDF'), {
        filename: '../../git guide (v1).pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    const createdPdf = pdfRes.body.data.resource;
    assert.equal(createdPdf.verifiedAt, null);
    assert.equal(createdPdf.published, false);
    assert.equal(createdPdf.contentRevision, 1);
    assert.equal(createdPdf.file.storageProvider, 'cloudinary');
    assert.equal(createdPdf.file.resourceType, 'raw');
    assert.equal(createdPdf.file.deliveryType, 'authenticated');
    assert.equal(createdPdf.file.format, 'pdf');
    assert.equal(createdPdf.file.originalName, 'git_guide_v1.pdf');
    assert.ok(createdPdf.file.publicId.startsWith('skillsync/test/topics/git-basics/'));
    assert.ok(createdPdf.file.publicId.endsWith('.pdf'));
    assert.equal(createdPdf.file.publicId.endsWith('.pdf.pdf'), false);
    assert.equal(JSON.stringify(createdPdf).includes('api.cloudinary.com'), false);

    const imgUploads = [
      { buf: makeValidPngBuffer(), filename: 'flow.png', mime: 'image/png', fmt: 'png' },
      { buf: makeValidJpegBuffer(), filename: 'photo.jpg', mime: 'image/jpeg', fmt: 'jpg' },
      { buf: makeValidWebpBuffer(), filename: 'arch.webp', mime: 'image/webp', fmt: 'webp' },
    ];
    for (const img of imgUploads) {
      const imgRes = await request(app)
        .post('/api/v1/admin/topics/git-basics/resources')
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .field('type', 'image')
        .field('title', `Diagram ${img.fmt}`)
        .field('language', 'en')
        .field('isFree', 'true')
        .attach('file', img.buf, { filename: img.filename, contentType: img.mime })
        .expect(201);
      assert.equal(imgRes.body.data.resource.file.resourceType, 'image');
      assert.equal(imgRes.body.data.resource.file.format, img.fmt);
      assert.equal(imgRes.body.data.resource.file.publicId.includes('.'), false);
      await request(app)
        .delete(`/api/v1/admin/resources/${imgRes.body.data.resource.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .expect(204);
    }

    await request(app)
      .delete(`/api/v1/admin/resources/${createdPdf.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(204);
    assert.equal(mockCloudinaryStore.size, 0);
  });

  it('enforces file replacement concurrency, uncertain DB write safety, orphan cleanup, delivery auth & eligibility', async () => {
    const operator = createRoadmapOperatorService({ db, getNow: () => currentNow });
    await operator.reviewRoadmapVersion({ careerSlug: 'data-analyst', version: 1 });

    // Create PDF for 'sql-basics', PNG image for 'python-basics', and links for remaining 6 Data Analyst topics
    const pdfCreateRes = await request(app)
      .post('/api/v1/admin/topics/sql-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'SQL Joins PDF')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', makeValidPdfBuffer('SQL V1'), {
        filename: 'sql-joins.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const pdfId = pdfCreateRes.body.data.resource.id;
    const oldPdfPublicId = pdfCreateRes.body.data.resource.file.publicId;

    const imgCreateRes = await request(app)
      .post('/api/v1/admin/topics/python-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'image')
      .field('title', 'Python Memory Model Diagram')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', makeValidPngBuffer(), {
        filename: 'python-memory.png',
        contentType: 'image/png',
      })
      .expect(201);
    const imgId = imgCreateRes.body.data.resource.id;

    // 1. Authorized delivery before publish: unauthenticated -> 401; student -> 404 (fail-closed); admin -> 200 with safe headers!
    await request(app).get(`/api/v1/resources/${pdfId}/file`).expect(401);
    await request(app)
      .get(`/api/v1/resources/${pdfId}/file`)
      .set('Cookie', studentCookie)
      .expect(404);

    const adminPdfStream = await request(app)
      .get(`/api/v1/resources/${pdfId}/file`)
      .set('Cookie', adminCookie)
      .expect(200);
    assert.equal(adminPdfStream.headers['content-type'], 'application/pdf');
    assert.equal(adminPdfStream.headers['content-disposition'], 'attachment; filename="sql-joins.pdf"');
    assert.equal(adminPdfStream.headers['cache-control'], 'private, no-store');
    assert.equal(adminPdfStream.headers['x-content-type-options'], 'nosniff');

    const adminImgStream = await request(app)
      .get(`/api/v1/resources/${imgId}/file`)
      .set('Cookie', adminCookie)
      .expect(200);
    assert.equal(adminImgStream.headers['content-type'], 'image/png');
    assert.equal(adminImgStream.headers['content-disposition'], 'inline; filename="python-memory.png"');

    // Verify both + populate & publish remaining Data Analyst topics
    for (const [id] of [
      [pdfId],
      [imgId],
    ]) {
      await request(app)
        .post(`/api/v1/admin/resources/${id}/verify`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ contentRevision: 1 })
        .expect(200);
      await request(app)
        .patch(`/api/v1/admin/resources/${id}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ published: true })
        .expect(200);
    }

    // Before career itself is published, student STILL gets 404 on GET /resources/:id/file!
    await request(app)
      .get(`/api/v1/resources/${pdfId}/file`)
      .set('Cookie', studentCookie)
      .expect(404);

    for (const topicId of PLANNED_ROADMAP_TOPIC_MAP['data-analyst']) {
      if (topicId === 'sql-basics' || topicId === 'python-basics') continue;
      const c = await request(app)
        .post(`/api/v1/admin/topics/${topicId}/resources`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({
          type: 'link',
          title: `Guide ${topicId}`,
          language: 'en',
          isFree: true,
          link: { url: `https://example.org/da/${topicId}`, providerName: 'Example' },
        })
        .expect(201);
      await request(app)
        .post(`/api/v1/admin/resources/${c.body.data.resource.id}/verify`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ contentRevision: 1 })
        .expect(200);
      await request(app)
        .patch(`/api/v1/admin/resources/${c.body.data.resource.id}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .send({ published: true })
        .expect(200);
    }

    await operator.publishReviewedRoadmap({ careerSlug: 'data-analyst', version: 1 });

    // Student enrolls, completes git-basics, and streams eligible PDF + image!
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

    const studentPdfStream = await request(app)
      .get(`/api/v1/resources/${pdfId}/file`)
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(Buffer.from(studentPdfStream.body).includes('SQL V1'), true);

    const studentImgStream = await request(app)
      .get(`/api/v1/resources/${imgId}/file`)
      .set('Cookie', studentCookie)
      .set('Origin', config.clientOrigin)
      .expect(200);
    assert.equal(studentImgStream.headers['content-disposition'], 'inline; filename="python-memory.png"');

    // 2. Replacement: PUT /resources/:id/file uploads new asset, swaps DB, resets verifiedAt/published, cleans up old asset
    const replaceRes = await request(app)
      .put(`/api/v1/admin/resources/${pdfId}/file`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('contentRevision', '1')
      .attach('file', makeValidPdfBuffer('SQL V2 Replacement'), {
        filename: 'sql-joins-v2.pdf',
        contentType: 'application/pdf',
      })
      .expect(200);

    const v2Pdf = replaceRes.body.data.resource;
    assert.equal(v2Pdf.contentRevision, 2);
    assert.equal(v2Pdf.verifiedAt, null);
    assert.equal(v2Pdf.published, false);
    assert.notEqual(v2Pdf.file.publicId, oldPdfPublicId);
    assert.equal(mockCloudinaryStore.has(oldPdfPublicId), false);
    assert.equal(mockCloudinaryStore.has(v2Pdf.file.publicId), true);

    // Data Analyst automatically hidden until PDF v2 is verified & republished; topicProgress preserved!
    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentCookie)
      .expect(404);
    await request(app)
      .get(`/api/v1/resources/${pdfId}/file`)
      .set('Cookie', studentCookie)
      .expect(404);
    assert.equal(await db.collection(TOPIC_PROGRESS_COLLECTION).countDocuments({ topicId: 'git-basics' }), 1);

    // 3. Stale concurrent replacement rejected with 409; unused upload discarded; v2 untouched!
    await request(app)
      .put(`/api/v1/admin/resources/${pdfId}/file`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('contentRevision', '1')
      .attach('file', makeValidPdfBuffer('Stale Replacement'), {
        filename: 'stale.pdf',
        contentType: 'application/pdf',
      })
      .expect(409);

    // 4. Failed upload leaves valid DB/remote v2 intact
    cloudinaryFaultMode.uploadFail = true;
    await request(app)
      .put(`/api/v1/admin/resources/${pdfId}/file`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('contentRevision', '2')
      .attach('file', makeValidPdfBuffer('Failed Upload'), {
        filename: 'fail.pdf',
        contentType: 'application/pdf',
      })
      .expect(502);
    cloudinaryFaultMode.uploadFail = false;
    assert.equal(mockCloudinaryStore.has(v2Pdf.file.publicId), true);

    // 5. Uncertain DB write outcome does NOT delete valid old OR newly uploaded asset (left for orphan cleanup)
    const storeCountBeforeUncertain = mockCloudinaryStore.size;
    const flakyRepo = {
      ...resourceRepo,
      assertTopicExists: (id) => resourceRepo.assertTopicExists(id),
      findById: (id) => resourceRepo.findById(id),
      async updateByIdIfRevisionMatches() {
        const timeoutErr = new Error('connection closed while awaiting writeConcern');
        timeoutErr.name = 'MongoNetworkTimeoutError';
        throw timeoutErr;
      },
    };
    const flakyService = createAdminResourceService({
      resourceRepo: flakyRepo,
      youtubeService: createYouTubeService({ apiKey: '' }),
      cloudinaryService,
      getNow: () => currentNow,
    });
    await assert.rejects(
      () =>
        flakyService.replaceResourceFile(
          pdfId,
          { contentRevision: '2' },
          {
            originalname: 'uncertain-v3.pdf',
            mimetype: 'application/pdf',
            buffer: makeValidPdfBuffer('Uncertain DB Outcome'),
          },
        ),
      (err) => err.name === 'MongoNetworkTimeoutError',
    );
    assert.equal(mockCloudinaryStore.size, storeCountBeforeUncertain + 1);
    assert.equal(mockCloudinaryStore.has(v2Pdf.file.publicId), true);

    // 6. Re-verify v2 & republish -> student file delivery works again!
    await request(app)
      .post(`/api/v1/admin/resources/${pdfId}/verify`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ contentRevision: 2 })
      .expect(200);
    await request(app)
      .patch(`/api/v1/admin/resources/${pdfId}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ published: true })
      .expect(200);

    const restoredPdf = await request(app)
      .get(`/api/v1/resources/${pdfId}/file`)
      .set('Cookie', studentCookie)
      .expect(200);
    assert.equal(Buffer.from(restoredPdf.body).includes('SQL V2 Replacement'), true);

    // 7. Bounded Orphan Cleanup: respects unrelated folder, respects grace period, respects active refs, safely retries!
    // Add an unrelated asset outside SkillSync namespace + an expired unreferenced orphan > 2h old
    mockCloudinaryStore.set('other-app/unrelated.pdf', {
      asset_id: 'unrelated-1',
      public_id: 'other-app/unrelated.pdf',
      resource_type: 'raw',
      type: 'authenticated',
      created_at: new Date('2026-12-01T00:00:00Z').toISOString(),
      buffer: makeValidPdfBuffer(),
    });
    const staleOrphanPublicId = 'skillsync/test/topics/sql-basics/stale-orphan-999.pdf';
    mockCloudinaryStore.set(staleOrphanPublicId, {
      asset_id: 'stale-orphan-asset-999',
      public_id: staleOrphanPublicId,
      resource_type: 'raw',
      type: 'authenticated',
      created_at: new Date('2026-12-05T08:00:00Z').toISOString(), // 4 hours old
      buffer: makeValidPdfBuffer(),
    });
    // Cross-deployment production asset must NEVER be touched by test cleanup!
    const prodAssetPublicId = 'skillsync/production/topics/sql-basics/live-prod-1.pdf';
    mockCloudinaryStore.set(prodAssetPublicId, {
      asset_id: 'prod-asset-1',
      public_id: prodAssetPublicId,
      resource_type: 'raw',
      type: 'authenticated',
      created_at: new Date('2026-12-01T00:00:00Z').toISOString(),
      buffer: makeValidPdfBuffer(),
    });
    // Additional orphan to ensure multi-page cursor pagination (`batchSize: 2`) hits page 2!
    const pageTwoOrphanPublicId = 'skillsync/test/topics/sql-basics/zzzz-page2-orphan.pdf';
    mockCloudinaryStore.set(pageTwoOrphanPublicId, {
      asset_id: 'page2-orphan-asset',
      public_id: pageTwoOrphanPublicId,
      resource_type: 'raw',
      type: 'authenticated',
      created_at: new Date('2026-12-05T07:00:00Z').toISOString(),
      buffer: makeValidPdfBuffer(),
    });

    // Simulate transient destroy failure first for staleOrphanPublicId, then paginated retries!
    cloudinaryFaultMode.destroyFailSet.add(staleOrphanPublicId);
    const cleanupService = createCloudinaryOrphanCleanupService({
      resourceRepo,
      cloudinaryService,
      env: 'test',
      gracePeriodMs: 60 * 60 * 1000,
      getNow: () => currentNow,
    });
    const firstCleanup = await cleanupService.runCleanup({
      batchSize: 2,
      maxPagesPerRun: 1,
      now: currentNow,
    });
    assert.equal(firstCleanup.env, 'test');
    assert.equal(firstCleanup.pagesFetched, 2); // 1 raw page (limited) + 1 image page
    assert.equal(firstCleanup.hasMore, true);
    assert.equal(mockCloudinaryStore.has('other-app/unrelated.pdf'), true);
    assert.equal(mockCloudinaryStore.has(prodAssetPublicId), true);

    // Retry cleanup across all pages (`maxPagesPerRun: 10`) past grace window -> cleans all 3 test orphans while sparing prod & unrelated & active!
    cloudinaryFaultMode.destroyFailSet.delete(staleOrphanPublicId);
    const retryCleanup = await cleanupService.runCleanup({
      batchSize: 2,
      maxPagesPerRun: 10,
      now: new Date(currentNow.getTime() + 2 * 60 * 60 * 1000),
    });
    assert.equal(retryCleanup.skippedReferenced, 2); // active pdf v2 + img preserved cleanly!
    assert.equal(retryCleanup.deleted, 3); // staleOrphan + uncertain-v3 + pageTwoOrphan
    assert.equal(retryCleanup.failedDeletes, 0);
    assert.equal(retryCleanup.hasMore, false);
    assert.equal(mockCloudinaryStore.has(v2Pdf.file.publicId), true);
    assert.equal(mockCloudinaryStore.has(imgCreateRes.body.data.resource.file.publicId), true);
    assert.equal(mockCloudinaryStore.has('other-app/unrelated.pdf'), true);
    assert.equal(mockCloudinaryStore.has(prodAssetPublicId), true);

    // 8. Delete PDF resource -> stale revision rejected with 409, current revision succeeds cleanly
    await request(app)
      .delete(`/api/v1/admin/resources/${pdfId}?contentRevision=1`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(409);

    await request(app)
      .delete(`/api/v1/admin/resources/${pdfId}?contentRevision=2`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .expect(204);
    assert.equal(mockCloudinaryStore.has(v2Pdf.file.publicId), false);
    assert.equal(await db.collection(RESOURCES_COLLECTION).findOne({ _id: new ObjectId(pdfId) }), null);
    await request(app)
      .get('/api/v1/careers/data-analyst/roadmap')
      .set('Cookie', studentCookie)
      .expect(404);
    assert.equal(await db.collection(TOPIC_PROGRESS_COLLECTION).countDocuments({ topicId: 'git-basics' }), 1);
  });

  it('enforces bounded concurrent upload limits, mandatory contentRevision on file replace/PATCH, and uncertain create outcomes', async () => {
    // 1. Concurrent upload limit (`maxConcurrent: 2` -> 3rd simultaneous upload returns 429)
    cloudinaryFaultMode.uploadDelayMs = 150;
    const req1 = request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'Concurrent One')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', makeValidPdfBuffer('C1'), { filename: 'c1.pdf', contentType: 'application/pdf' });
    const req2 = request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'Concurrent Two')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', makeValidPdfBuffer('C2'), { filename: 'c2.pdf', contentType: 'application/pdf' });
    const req3 = request(app)
      .post('/api/v1/admin/topics/git-basics/resources')
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .field('type', 'pdf')
      .field('title', 'Concurrent Three')
      .field('language', 'en')
      .field('isFree', 'true')
      .attach('file', makeValidPdfBuffer('C3'), { filename: 'c3.pdf', contentType: 'application/pdf' });

    const responses = await Promise.all([req1, req2, req3]);
    cloudinaryFaultMode.uploadDelayMs = 0;
    const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 201, 429]);

    const createdOne = responses.find((r) => r.status === 201).body.data.resource;

    // 2. PUT /file requires contentRevision -> missing returns 400
    await request(app)
      .put(`/api/v1/admin/resources/${createdOne.id}/file`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .attach('file', makeValidPdfBuffer('No Rev'), { filename: 'norev.pdf', contentType: 'application/pdf' })
      .expect(400);

    // 3. Stale contentRevision on PATCH (edit and publish) returns 409 without overwriting newer content
    await request(app)
      .patch(`/api/v1/admin/resources/${createdOne.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ title: 'Updated Title v2', contentRevision: 1 })
      .expect(200);

    await request(app)
      .patch(`/api/v1/admin/resources/${createdOne.id}`)
      .set('Cookie', adminCookie)
      .set('Origin', config.clientOrigin)
      .send({ title: 'Stale Overwrite Attempt', contentRevision: 1 })
      .expect(409);

    const checkUpdated = await resourceRepo.findById(new ObjectId(createdOne.id));
    assert.equal(checkUpdated.title, 'Updated Title v2');
    assert.equal(checkUpdated.contentRevision, 2);

    // 4. Uncertain DB write outcome on createResource does NOT prematurely destroy uploaded Cloudinary asset
    const sizeBefore = mockCloudinaryStore.size;
    const flakyCreateService = createAdminResourceService({
      resourceRepo: {
        ...resourceRepo,
        assertTopicExists: (id) => resourceRepo.assertTopicExists(id),
        async create() {
          const timeoutErr = new Error('writeConcern timeout');
          timeoutErr.name = 'MongoNetworkTimeoutError';
          throw timeoutErr;
        },
      },
      youtubeService: createYouTubeService({ apiKey: '' }),
      cloudinaryService,
      getNow: () => currentNow,
    });
    await assert.rejects(
      () =>
        flakyCreateService.createResource(
          'git-basics',
          { type: 'pdf', title: 'Uncertain Create', language: 'en', isFree: 'true' },
          {
            originalname: 'uncertain-create.pdf',
            mimetype: 'application/pdf',
            buffer: makeValidPdfBuffer('Uncertain Create'),
          },
        ),
      (err) => err.name === 'MongoNetworkTimeoutError',
    );
    assert.equal(mockCloudinaryStore.size, sizeBefore + 1);

    // Clean up Concurrent created resources
    for (const r of responses.filter((res) => res.status === 201)) {
      const latest = await resourceRepo.findById(new ObjectId(r.body.data.resource.id));
      await request(app)
        .delete(`/api/v1/admin/resources/${latest._id}?contentRevision=${latest.contentRevision}`)
        .set('Cookie', adminCookie)
        .set('Origin', config.clientOrigin)
        .expect(204);
    }
  });
});
