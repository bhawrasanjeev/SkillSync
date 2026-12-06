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
import {
  PLANNED_ROADMAP_TOPIC_MAP,
  getCurriculumBundle,
  summarizeCurriculumDurations,
} from '../src/seeds/curriculum.data.js';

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
      _id: 'sample-git',
      title: 'Sample Git Basics',
      scopeSummary: 'Version control basics with branches and pull requests',
      description: 'Test topic fixture for lowercase canonical string _id and integer minutes.',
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

describe('05A catalog models, validation, indexes, and 29-topic curriculum seed', { skip: !MONGOD_AVAILABLE }, () => {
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

  it('enforces lowercase kebab-case topic _id, strict $jsonSchema, and unique indexes', async () => {
    const catIndexes = await db.collection(CATEGORIES_COLLECTION).indexes();
    assert.equal(catIndexes.find((i) => i.name === 'uniq_categories_slug')?.unique, true);

    const careerIndexes = await db.collection(CAREERS_COLLECTION).indexes();
    assert.equal(careerIndexes.find((i) => i.name === 'uniq_careers_slug')?.unique, true);

    // Reject uppercase/legacy TOP- topic _id format
    await assert.rejects(() =>
      db.collection(TOPICS_COLLECTION).insertOne({
        _id: 'TOP-INVALID-UPPERCASE',
        title: 'Bad Topic',
        scopeSummary: 'Uppercase pattern should fail schema validation',
        description: 'Should fail lowercase kebab-case validation.',
        level: 'Beginner',
        estimatedMinutes: 60,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    // Reject redundant canonicalId/slug extra fields
    await assert.rejects(() =>
      db.collection(TOPICS_COLLECTION).insertOne({
        _id: 'extra-field-topic',
        canonicalId: 'extra-field-topic',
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

  it('validates category, topic, and roadmapTopicMap reference integrity before any DB write', () => {
    const validBundle = getCurriculumBundle();
    const checked = validateCurriculumBundle(validBundle);
    assert.equal(checked.categories.length, 4);
    assert.equal(checked.topics.length, 29);
    assert.equal(checked.careers.length, 4);

    assert.throws(
      () =>
        validateCurriculumBundle({
          categories: SAMPLE_TEST_BUNDLE.categories,
          topics: SAMPLE_TEST_BUNDLE.topics,
          careers: [{ ...SAMPLE_TEST_BUNDLE.careers[0], categorySlug: 'missing-category' }],
        }),
      /references unknown categorySlug/,
    );

    assert.throws(
      () =>
        validateCurriculumBundle({
          ...validBundle,
          topics: [{ ...validBundle.topics[0], _id: 'TOP-BAD-ID' }, ...validBundle.topics.slice(1)],
        }),
      /must match \^\[a-z0-9\]/,
    );

    assert.throws(
      () =>
        validateCurriculumBundle({
          ...validBundle,
          roadmapTopicMap: {
            ...validBundle.roadmapTopicMap,
            'full-stack-developer': [...validBundle.roadmapTopicMap['full-stack-developer'], 'missing-topic'],
          },
        }),
      /references unknown topic ID/,
    );
  });

  it('seeds finalized 4 categories, 4 unpublished careers, and 29 canonical topics cleanly into isolated MongoDB', async () => {
    const bundle = getCurriculumBundle();
    const result = await seedCurriculumCatalog({ db, bundle });
    assert.deepEqual(result, { categoriesCount: 4, topicsCount: 29, careersCount: 4 });

    const categories = await db.collection(CATEGORIES_COLLECTION).find({}).sort({ sortOrder: 1 }).toArray();
    const careers = await db.collection(CAREERS_COLLECTION).find({}).toArray();
    const topics = await db.collection(TOPICS_COLLECTION).find({}).toArray();

    assert.equal(categories.length, 4);
    assert.deepEqual(
      categories.map((c) => c.slug),
      ['web-development', 'artificial-intelligence', 'cloud-and-devops', 'data-science-and-analytics'],
    );
    assert.equal(categories.every((c) => c.published === undefined), true);

    assert.equal(careers.length, 4);
    for (const career of careers) {
      // No accidental student visibility: publishedRoadmapId stays null until roadmap authoring
      assert.equal(career.publishedRoadmapId, null);
      assert.equal(career.published, undefined);
      assert.equal(career.manuallyUnpublished, undefined);
      assert.equal(career.estimatedTotalHours, undefined);
      assert.ok(career.onboarding.prerequisites.length >= 1);
      assert.ok(career.onboarding.requiredTools.length >= 1);
      assert.ok(career.onboarding.howToFollow.length >= 10);
    }

    assert.equal(topics.length, 29);
    const topicIds = new Set(topics.map((t) => t._id));
    assert.equal(topicIds.size, 29);
    for (const topic of topics) {
      assert.match(topic._id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      assert.equal(topic.canonicalId, undefined);
      assert.equal(topic.slug, undefined);
      assert.equal(Number.isInteger(topic.estimatedMinutes), true);
      assert.ok(topic.estimatedMinutes >= 60);
    }

    // Verify exact required topic counts and shared topic relationships
    assert.equal(PLANNED_ROADMAP_TOPIC_MAP['full-stack-developer'].length, 10);
    assert.equal(PLANNED_ROADMAP_TOPIC_MAP['genai-llm-engineer'].length, 9);
    assert.equal(PLANNED_ROADMAP_TOPIC_MAP['devops-engineer'].length, 9);
    assert.equal(PLANNED_ROADMAP_TOPIC_MAP['data-analyst'].length, 8);

    const careersUsing = (topicId) =>
      Object.entries(PLANNED_ROADMAP_TOPIC_MAP)
        .filter(([, ids]) => ids.includes(topicId))
        .map(([slug]) => slug)
        .sort();

    assert.deepEqual(careersUsing('git-basics'), [
      'data-analyst',
      'devops-engineer',
      'full-stack-developer',
      'genai-llm-engineer',
    ]);
    assert.deepEqual(careersUsing('http-api-basics'), [
      'devops-engineer',
      'full-stack-developer',
      'genai-llm-engineer',
    ]);
    assert.deepEqual(careersUsing('python-basics'), ['data-analyst', 'genai-llm-engineer']);
    assert.deepEqual(careersUsing('sql-basics'), ['data-analyst']);
    assert.deepEqual(careersUsing('docker-basics'), ['devops-engineer', 'full-stack-developer']);

    // Verify recalculated career learning durations
    const summary = summarizeCurriculumDurations(bundle);
    const hoursBySlug = Object.fromEntries(summary.careers.map((c) => [c.slug, c.calculatedHours]));
    assert.deepEqual(hoursBySlug, {
      'full-stack-developer': 121,
      'genai-llm-engineer': 95,
      'devops-engineer': 85,
      'data-analyst': 87,
    });
  });

  it('reruns idempotently, preserves publishedRoadmapId, and rejects incompatible topic scope/level mutations', async () => {
    const bundle = getCurriculumBundle();
    const targetCareer = await db.collection(CAREERS_COLLECTION).findOne({ slug: 'full-stack-developer' });
    const simulatedPublishedRoadmapId = new ObjectId();

    await db
      .collection(CAREERS_COLLECTION)
      .updateOne({ _id: targetCareer._id }, { $set: { publishedRoadmapId: simulatedPublishedRoadmapId } });

    const updatedBundle = {
      ...bundle,
      careers: bundle.careers.map((c) =>
        c.slug === 'full-stack-developer'
          ? { ...c, description: 'Updated Full-Stack curriculum description preserving roadmap pointer.' }
          : c,
      ),
    };

    const rerun = await seedCurriculumCatalog({ db, bundle: updatedBundle });
    assert.deepEqual(rerun, { categoriesCount: 4, topicsCount: 29, careersCount: 4 });
    assert.equal(await db.collection(CATEGORIES_COLLECTION).countDocuments(), 4);
    assert.equal(await db.collection(TOPICS_COLLECTION).countDocuments(), 29);
    assert.equal(await db.collection(CAREERS_COLLECTION).countDocuments(), 4);

    const careerAfterRerun = await db.collection(CAREERS_COLLECTION).findOne({ slug: 'full-stack-developer' });
    assert.equal(String(careerAfterRerun.publishedRoadmapId), String(simulatedPublishedRoadmapId));

    // Reject incompatible level change on an existing canonical topic
    await assert.rejects(
      () =>
        seedCurriculumCatalog({
          db,
          bundle: {
            ...bundle,
            topics: bundle.topics.map((t) =>
              t._id === 'git-basics' ? { ...t, level: 'Intermediate' } : t,
            ),
          },
        }),
      /Incompatible level change rejected/,
    );

    // Reject incompatible scope change on an existing canonical topic
    await assert.rejects(
      () =>
        seedCurriculumCatalog({
          db,
          bundle: {
            ...bundle,
            topics: bundle.topics.map((t) =>
              t._id === 'git-basics'
                ? { ...t, scopeSummary: 'Completely unrelated kernel networking and BGP routing scope' }
                : t,
            ),
          },
        }),
      /Incompatible scope change rejected/,
    );

    const untouchedTopic = await db.collection(TOPICS_COLLECTION).findOne({ _id: 'git-basics' });
    assert.equal(untouchedTopic.level, 'Beginner');
    assert.equal(
      untouchedTopic.scopeSummary,
      'Local repositories, commits, branching, merging, pull requests, and GitHub collaboration',
    );
  });
});
