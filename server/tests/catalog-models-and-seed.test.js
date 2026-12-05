import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { MongoClient, ObjectId } from 'mongodb';
import { CATEGORIES_COLLECTION, ensureCategoriesCollection } from '../src/models/categoryModel.js';
import { TOPICS_COLLECTION, ensureTopicsCollection } from '../src/models/topicModel.js';
import { CAREERS_COLLECTION, ensureCareersCollection } from '../src/models/careerModel.js';
import { validateCurriculumBundle } from '../src/seeds/curriculumValidator.js';
import { seedCurriculumCatalog } from '../src/seeds/curriculumRunner.js';

const MONGOD_BIN = process.env.TEST_MONGOD_BIN || '/opt/homebrew/bin/mongod';
const MONGOD_AVAILABLE = fs.existsSync(MONGOD_BIN);
const TEST_PORT = 27022;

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

const SAMPLE_TEST_BUNDLE = {
  categories: [
    {
      slug: 'sample-web',
      name: 'Sample Web Category',
      description: 'Test category fixture for validating 05A schema and seed infrastructure.',
      sortOrder: 1,
    },
  ],
  topics: [
    {
      _id: 'TOP-SAMPLE-GIT',
      title: 'Sample Git Basics',
      scopeSummary: 'Version control basics with branches and pull requests',
      description: 'Test topic fixture for canonical string _id and integer minutes.',
      level: 'Beginner',
      estimatedMinutes: 360,
    },
  ],
  careers: [
    {
      slug: 'sample-fullstack',
      categorySlug: 'sample-web',
      title: 'Sample Full-Stack Role',
      description: 'Test career fixture validating onboarding and publishedRoadmapId authority.',
      sortOrder: 1,
      onboarding: {
        prerequisites: ['Basic computer literacy'],
        requiredTools: ['Code editor', 'Git'],
        howToFollow: 'Follow nodes in recommended order or jump to any topic freely.',
      },
    },
  ],
};

describe('05A catalog models, validation, indexes, and seed infrastructure', { skip: !MONGOD_AVAILABLE }, () => {
  let mongodProc;
  let client;
  let db;
  let dbDir;

  before(async () => {
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsync-05a-mongod-'));
    mongodProc = spawn(
      MONGOD_BIN,
      ['--dbpath', dbDir, '--port', String(TEST_PORT), '--bind_ip', '127.0.0.1', '--quiet'],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    await waitForPort(TEST_PORT);
    client = new MongoClient(`mongodb://127.0.0.1:${TEST_PORT}/skillsync_05a_test`, {
      serverSelectionTimeoutMS: 5000,
    });
    await client.connect();
    db = client.db();
    await ensureCategoriesCollection(db);
    await ensureTopicsCollection(db);
    await ensureCareersCollection(db);
  });

  after(async () => {
    if (client) await client.close();
    if (mongodProc && mongodProc.exitCode === null) {
      mongodProc.kill('SIGTERM');
      await new Promise((resolve) => mongodProc.once('exit', resolve));
    }
    if (dbDir) fs.rmSync(dbDir, { recursive: true, force: true });
  });

  it('enforces native MongoDB $jsonSchema validators and unique indexes across categories, topics, and careers', async () => {
    const catIndexes = await db.collection(CATEGORIES_COLLECTION).indexes();
    assert.equal(catIndexes.find((i) => i.name === 'uniq_categories_slug')?.unique, true);

    const careerIndexes = await db.collection(CAREERS_COLLECTION).indexes();
    assert.equal(careerIndexes.find((i) => i.name === 'uniq_careers_slug')?.unique, true);

    // Reject invalid topic _id or extra fields (like redundant canonicalId)
    await assert.rejects(() =>
      db.collection(TOPICS_COLLECTION).insertOne({
        _id: 'invalid-id',
        title: 'Bad Topic',
        scopeSummary: 'Invalid scope summary',
        description: 'Should fail pattern validation.',
        level: 'Beginner',
        estimatedMinutes: 60,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    await assert.rejects(() =>
      db.collection(TOPICS_COLLECTION).insertOne({
        _id: 'TOP-EXTRA-FIELD',
        canonicalId: 'TOP-EXTRA-FIELD',
        title: 'Bad Topic',
        scopeSummary: 'Extra field rejected',
        description: 'Should fail additionalProperties: false.',
        level: 'Beginner',
        estimatedMinutes: 60,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    // Reject conflicting published or estimatedTotalHours flags on careers
    await assert.rejects(() =>
      db.collection(CAREERS_COLLECTION).insertOne({
        categoryId: new ObjectId(),
        slug: 'bad-career',
        title: 'Bad Career',
        description: 'Should reject conflicting published flag.',
        onboarding: {
          prerequisites: ['None'],
          requiredTools: ['Browser'],
          howToFollow: 'Follow roadmap step by step.',
        },
        publishedRoadmapId: null,
        published: true,
        sortOrder: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );
  });

  it('validates curriculum reference integrity before writing anything to MongoDB', () => {
    assert.throws(
      () =>
        validateCurriculumBundle({
          categories: SAMPLE_TEST_BUNDLE.categories,
          topics: SAMPLE_TEST_BUNDLE.topics,
          careers: [
            {
              ...SAMPLE_TEST_BUNDLE.careers[0],
              categorySlug: 'missing-category',
            },
          ],
        }),
      /references unknown categorySlug/,
    );
  });

  it('seeds idempotently, keeps careers unpublished by default, and preserves existing publishedRoadmapId', async () => {
    const first = await seedCurriculumCatalog({ db, bundle: SAMPLE_TEST_BUNDLE });
    assert.deepEqual(first, { categoriesCount: 1, topicsCount: 1, careersCount: 1 });

    const seededTopic = await db.collection(TOPICS_COLLECTION).findOne({ _id: 'TOP-SAMPLE-GIT' });
    assert.equal(seededTopic._id, 'TOP-SAMPLE-GIT');
    assert.equal(seededTopic.estimatedMinutes, 360);

    const seededCareer = await db.collection(CAREERS_COLLECTION).findOne({ slug: 'sample-fullstack' });
    assert.equal(seededCareer.publishedRoadmapId, null);

    // Simulate an admin/review publishing a roadmap reference
    const reviewedRoadmapId = new ObjectId();
    await db
      .collection(CAREERS_COLLECTION)
      .updateOne({ _id: seededCareer._id }, { $set: { publishedRoadmapId: reviewedRoadmapId } });

    // Rerun seed with updated description; publishedRoadmapId must remain preserved
    await seedCurriculumCatalog({
      db,
      bundle: {
        ...SAMPLE_TEST_BUNDLE,
        careers: [
          {
            ...SAMPLE_TEST_BUNDLE.careers[0],
            description: 'Updated test career description preserving publication.',
          },
        ],
      },
    });

    assert.equal(await db.collection(CATEGORIES_COLLECTION).countDocuments(), 1);
    assert.equal(await db.collection(TOPICS_COLLECTION).countDocuments(), 1);
    assert.equal(await db.collection(CAREERS_COLLECTION).countDocuments(), 1);

    const careerAfterRerun = await db.collection(CAREERS_COLLECTION).findOne({ slug: 'sample-fullstack' });
    assert.equal(String(careerAfterRerun.publishedRoadmapId), String(reviewedRoadmapId));
    assert.equal(careerAfterRerun.description, 'Updated test career description preserving publication.');
  });

  it('rejects incompatible canonical topic level or scope changes without corrupting existing topic', async () => {
    await assert.rejects(
      () =>
        seedCurriculumCatalog({
          db,
          bundle: {
            ...SAMPLE_TEST_BUNDLE,
            topics: [
              {
                ...SAMPLE_TEST_BUNDLE.topics[0],
                level: 'Intermediate',
              },
            ],
          },
        }),
      /Incompatible level change rejected/,
    );

    await assert.rejects(
      () =>
        seedCurriculumCatalog({
          db,
          bundle: {
            ...SAMPLE_TEST_BUNDLE,
            topics: [
              {
                ...SAMPLE_TEST_BUNDLE.topics[0],
                scopeSummary: 'Completely different advanced distributed systems scope',
              },
            ],
          },
        }),
      /Incompatible scope change rejected/,
    );

    const untouchedTopic = await db.collection(TOPICS_COLLECTION).findOne({ _id: 'TOP-SAMPLE-GIT' });
    assert.equal(untouchedTopic.level, 'Beginner');
    assert.equal(untouchedTopic.scopeSummary, 'Version control basics with branches and pull requests');
  });
});
