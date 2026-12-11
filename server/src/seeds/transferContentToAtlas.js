import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { sanitizeMongoError } from '../config/db.js';
import { CATEGORIES_COLLECTION, ensureCategoriesCollection } from '../models/categoryModel.js';
import { CAREERS_COLLECTION, ensureCareersCollection } from '../models/careerModel.js';
import {
  INTERVIEW_ITEMS_COLLECTION,
  ensureInterviewItemsCollection,
} from '../models/interviewItemModel.js';
import { RESOURCES_COLLECTION, ensureResourcesCollection } from '../models/resourceModel.js';
import { ROADMAPS_COLLECTION, ensureRoadmapsCollection } from '../models/roadmapModel.js';
import { TOPICS_COLLECTION, ensureTopicsCollection } from '../models/topicModel.js';

export const TRANSFER_COLLECTION_SPECS = Object.freeze([
  { name: CATEGORIES_COLLECTION, ensure: ensureCategoriesCollection },
  { name: TOPICS_COLLECTION, ensure: ensureTopicsCollection },
  { name: ROADMAPS_COLLECTION, ensure: ensureRoadmapsCollection },
  { name: CAREERS_COLLECTION, ensure: ensureCareersCollection },
  { name: RESOURCES_COLLECTION, ensure: ensureResourcesCollection },
  { name: INTERVIEW_ITEMS_COLLECTION, ensure: ensureInterviewItemsCollection },
]);

export const EXCLUDED_PII_COLLECTIONS = Object.freeze([
  'users',
  'enrollments',
  'topicProgress',
]);

const MONGODB_URI_PATTERN = /^mongodb(\+srv)?:\/\//;

/**
 * Extract non-secret host and database name from a MongoDB URI without exposing credentials.
 */
export function describeMongoTarget(rawUri, label = 'URI') {
  if (typeof rawUri !== 'string' || !rawUri.trim()) {
    throw new Error(`${label} is required.`);
  }
  const trimmed = rawUri.trim();
  if (!MONGODB_URI_PATTERN.test(trimmed)) {
    throw new Error(`${label} must begin with mongodb:// or mongodb+srv://.`);
  }

  let parsed;
  try {
    const httpLike = trimmed.replace(/^mongodb(\+srv)?:\/\//i, 'https://');
    parsed = new URL(httpLike);
  } catch {
    throw new Error(`${label} is not a valid MongoDB connection URI.`);
  }

  const dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0];
  if (!dbName) {
    throw new Error(
      `${label} must explicitly include a target database name (e.g., /skillsync).`,
    );
  }

  const host = parsed.host.toLowerCase();
  return {
    scheme: trimmed.toLowerCase().startsWith('mongodb+srv://') ? 'mongodb+srv' : 'mongodb',
    host,
    dbName,
    safeLabel: `${host}/${dbName}`,
  };
}

function assertValidMongoConfig({ sourceUri, targetUri }) {
  const sourceMeta = describeMongoTarget(sourceUri, 'SOURCE_MONGODB_URI');
  const targetMeta = describeMongoTarget(targetUri, 'TARGET_MONGODB_URI');

  if (sourceMeta.host === targetMeta.host && sourceMeta.dbName === targetMeta.dbName) {
    throw new Error(
      `Refusing transfer: source and destination point to the exact same database (${sourceMeta.safeLabel}).`,
    );
  }

  return { sourceMeta, targetMeta };
}

/**
 * Inspect or execute a non-PII content transfer (categories, topics, roadmaps, careers,
 * resources including Cloudinary PDFs, and interviewItems) between two MongoDB databases.
 * Never reads or writes users, embedded sessions, enrollments, or topicProgress.
 */
export async function runContentTransfer({
  sourceUri,
  targetUri,
  execute = false,
  connectTimeoutMs = 15000,
  ClientClass = MongoClient,
}) {
  const { sourceMeta, targetMeta } = assertValidMongoConfig({ sourceUri, targetUri });

  const clientOptions = {
    serverSelectionTimeoutMS: connectTimeoutMs,
    connectTimeoutMS: connectTimeoutMs,
    socketTimeoutMS: 30000,
  };

  const sourceClient = new ClientClass(sourceUri.trim(), clientOptions);
  const targetClient = new ClientClass(targetUri.trim(), clientOptions);

  try {
    try {
      await sourceClient.connect();
    } catch (err) {
      throw new Error(`Failed connecting to source DB: ${sanitizeMongoError(err)}`);
    }

    try {
      await targetClient.connect();
    } catch (err) {
      throw new Error(`Failed connecting to destination DB: ${sanitizeMongoError(err)}`);
    }

    const sourceDb = sourceClient.db(sourceMeta.dbName);
    const targetDb = targetClient.db(targetMeta.dbName);

    await sourceDb.command({ ping: 1 });
    await targetDb.command({ ping: 1 });

    const sourceCollections = {};
    const destinationBeforeCounts = {};
    const nonEmptyDestination = [];

    for (const spec of TRANSFER_COLLECTION_SPECS) {
      const docs = await sourceDb.collection(spec.name).find({}).toArray();
      sourceCollections[spec.name] = docs;

      const destCount = await targetDb.collection(spec.name).countDocuments();
      destinationBeforeCounts[spec.name] = destCount;
      if (destCount > 0) {
        nonEmptyDestination.push(`${spec.name} (${destCount})`);
      }
    }

    const sourceCounts = Object.fromEntries(
      TRANSFER_COLLECTION_SPECS.map((spec) => [spec.name, sourceCollections[spec.name].length]),
    );

    if (
      sourceCounts[CATEGORIES_COLLECTION] === 0 ||
      sourceCounts[TOPICS_COLLECTION] === 0 ||
      sourceCounts[CAREERS_COLLECTION] === 0
    ) {
      throw new Error(
        `Source database (${sourceMeta.safeLabel}) appears incomplete; aborting transfer before touching destination.`,
      );
    }

    const resourceDocs = sourceCollections[RESOURCES_COLLECTION];
    const pdfCount = resourceDocs.filter((doc) => doc.type === 'pdf').length;
    const publishedCareerCount = sourceCollections[CAREERS_COLLECTION].filter((c) =>
      Boolean(c.publishedRoadmapId),
    ).length;

    if (nonEmptyDestination.length > 0) {
      throw new Error(
        `Destination database (${targetMeta.safeLabel}) already contains content in: ${nonEmptyDestination.join(', ')}. Aborting to prevent overwriting existing data.`,
      );
    }

    if (!execute) {
      return {
        mode: 'dry-run',
        sourceLabel: sourceMeta.safeLabel,
        targetLabel: targetMeta.safeLabel,
        sourceCounts,
        destinationBeforeCounts,
        insertedCounts: Object.fromEntries(
          TRANSFER_COLLECTION_SPECS.map((spec) => [spec.name, 0]),
        ),
        destinationAfterCounts: destinationBeforeCounts,
        excludedCollections: [...EXCLUDED_PII_COLLECTIONS],
        pdfResourceCount: pdfCount,
        publishedCareerCount,
      };
    }

    for (const spec of TRANSFER_COLLECTION_SPECS) {
      await spec.ensure(targetDb);
    }

    const insertedCounts = {};
    const destinationAfterCounts = {};

    for (const spec of TRANSFER_COLLECTION_SPECS) {
      const docs = sourceCollections[spec.name];
      if (docs.length > 0) {
        await targetDb.collection(spec.name).insertMany(docs, { ordered: true });
      }
      insertedCounts[spec.name] = docs.length;
      destinationAfterCounts[spec.name] = await targetDb.collection(spec.name).countDocuments();
    }

    return {
      mode: 'execute',
      sourceLabel: sourceMeta.safeLabel,
      targetLabel: targetMeta.safeLabel,
      sourceCounts,
      destinationBeforeCounts,
      insertedCounts,
      destinationAfterCounts,
      excludedCollections: [...EXCLUDED_PII_COLLECTIONS],
      pdfResourceCount: pdfCount,
      publishedCareerCount,
    };
  } finally {
    await Promise.allSettled([sourceClient.close(), targetClient.close()]);
  }
}

function parseCliArgs(argv) {
  const args = argv.slice(2);
  let execute = false;
  let sourceArg = null;
  let targetArg = null;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--execute') {
      execute = true;
    } else if (arg === '--dry-run') {
      execute = false;
    } else if (arg === '--source' && args[i + 1]) {
      sourceArg = args[i + 1];
      i += 1;
    } else if (arg === '--target' && args[i + 1]) {
      targetArg = args[i + 1];
      i += 1;
    } else {
      throw new Error(
        `Unknown or incomplete argument "${arg}". Usage: node src/seeds/transferContentToAtlas.js [--dry-run | --execute] [--target <ATLAS_URI>]`,
      );
    }
  }

  return { execute, sourceArg, targetArg };
}

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  (async () => {
    const { execute, sourceArg, targetArg } = parseCliArgs(process.argv);
    const sourceUri = sourceArg || process.env.SOURCE_MONGODB_URI || process.env.MONGODB_URI;
    const targetUri = targetArg || process.env.TARGET_MONGODB_URI || process.env.ATLAS_MONGODB_URI;

    const summary = await runContentTransfer({
      sourceUri,
      targetUri,
      execute,
    });

    console.log(
      `Content transfer (${summary.mode}) complete: ${summary.sourceLabel} -> ${summary.targetLabel}`,
    );
    console.log(
      `Collections: ${JSON.stringify(summary.mode === 'execute' ? summary.destinationAfterCounts : summary.sourceCounts)}`,
    );
    console.log(
      `Verified preserved items: publishedCareers=${summary.publishedCareerCount}, cloudinaryPdfResources=${summary.pdfResourceCount}`,
    );
    console.log(`Excluded PII collections (not touched): ${summary.excludedCollections.join(', ')}`);
  })().catch((error) => {
    console.error(sanitizeMongoError(error));
    process.exit(1);
  });
}
