import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { closeDb, connectDb } from '../config/db.js';
import { seedLaunchRoadmaps } from './roadmapRunner.js';

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  (async () => {
    const config = loadConfig(process.env);
    const { db } = await connectDb(config);
    try {
      const result = await seedLaunchRoadmaps({ db });
      console.log(`Launch draft roadmaps processed: ${result.roadmapsCount}`);
      for (const item of result.summaries) {
        console.log(
          `- ${item.careerSlug} v${item.version} [${item.action}]: ${item.requiredTopicCount} topics, ${item.estimatedHours}h (${item.totalRequiredMinutes} mins)`,
        );
      }
    } finally {
      await closeDb();
    }
  })().catch((error) => {
    console.error(error?.message || 'Roadmap seed failed');
    process.exit(1);
  });
}
