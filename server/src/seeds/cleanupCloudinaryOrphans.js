import 'dotenv/config';
import { closeDb, connectDb } from '../config/db.js';
import { loadConfig } from '../config/env.js';
import { createResourceRepository, ensureResourcesCollection } from '../models/resourceModel.js';
import { createCloudinaryOrphanCleanupService } from '../services/cloudinaryOrphanCleanupService.js';
import { createCloudinaryService } from '../services/cloudinaryService.js';

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  (async () => {
    const config = loadConfig(process.env);
    const cloudinaryService = createCloudinaryService({
      cloudName: config.cloudinaryCloudName,
      apiKey: config.cloudinaryApiKey,
      apiSecret: config.cloudinaryApiSecret,
      env: config.cloudinaryEnv,
      timeoutMs: config.cloudinaryTimeoutMs,
    });
    if (!cloudinaryService.isConfigured()) {
      throw new Error('CLOUDINARY_* credentials are not configured; aborting orphan cleanup.');
    }

    const batchArg = Number.parseInt(process.argv[2] || '50', 10);
    const batchSize = Number.isInteger(batchArg) ? Math.max(1, Math.min(100, batchArg)) : 50;
    const maxPagesArg = Number.parseInt(process.argv[3] || '10', 10);
    const maxPagesPerRun = Number.isInteger(maxPagesArg)
      ? Math.max(1, Math.min(20, maxPagesArg))
      : 10;

    const { db } = await connectDb(config);
    try {
      await ensureResourcesCollection(db);
      const resourceRepo = createResourceRepository(db);
      const cleanupService = createCloudinaryOrphanCleanupService({
        resourceRepo,
        cloudinaryService,
        env: config.cloudinaryEnv,
      });
      const result = await cleanupService.runCleanup({ batchSize, maxPagesPerRun });
      console.log(
        `Cloudinary orphan cleanup complete (env=${result.env}, prefix=${result.namespacePrefix}, batch=${batchSize}, pages=${result.pagesFetched}, hasMore=${result.hasMore}): scanned=${result.scanned}, deleted=${result.deleted}, skippedReferenced=${result.skippedReferenced}, skippedGrace=${result.skippedInGracePeriod}, skippedOutside=${result.skippedOutsideNamespace}, failedDeletes=${result.failedDeletes}`,
      );
    } finally {
      await closeDb();
    }
  })().catch((err) => {
    console.error(err?.message || 'Cloudinary orphan cleanup failed');
    process.exit(1);
  });
}
