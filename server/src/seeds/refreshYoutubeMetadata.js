import 'dotenv/config';
import { closeDb, connectDb } from '../config/db.js';
import { loadConfig } from '../config/env.js';
import { createResourceRepository, ensureResourcesCollection } from '../models/resourceModel.js';
import { createYouTubeMaintenanceService } from '../services/youtubeMaintenanceService.js';
import { createYouTubeService } from '../services/youtubeService.js';

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  (async () => {
    const config = loadConfig(process.env);
    if (!config.youtubeApiKey) {
      throw new Error('YOUTUBE_API_KEY is not configured; aborting metadata maintenance run.');
    }

    const batchArg = Number.parseInt(process.argv[2] || '50', 10);
    const batchSize = Number.isInteger(batchArg) ? Math.max(1, Math.min(200, batchArg)) : 50;

    const { db } = await connectDb(config);
    try {
      await ensureResourcesCollection(db);
      const resourceRepo = createResourceRepository(db);
      const youtubeService = createYouTubeService({
        apiKey: config.youtubeApiKey,
        timeoutMs: config.youtubeTimeoutMs,
      });
      const maintenance = createYouTubeMaintenanceService({ resourceRepo, youtubeService });
      const result = await maintenance.runMaintenance({ batchSize });
      console.log(
        `YouTube maintenance complete (batch ${batchSize}): scanned=${result.scanned}, refreshed=${result.refreshed}, clearedExpired=${result.clearedExpired}, deferredTransient=${result.deferredTransientErrors}, skippedConcurrent=${result.skippedConcurrentEdits}`,
      );
    } finally {
      await closeDb();
    }
  })().catch((err) => {
    console.error(err?.message || 'YouTube metadata maintenance failed');
    process.exit(1);
  });
}
