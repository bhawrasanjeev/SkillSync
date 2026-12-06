import 'dotenv/config';
import { closeDb, connectDb } from '../config/db.js';
import { loadConfig } from '../config/env.js';
import { createYouTubeService } from '../services/youtubeService.js';
import { seedDemoContent } from './demoRunner.js';

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  (async () => {
    const config = loadConfig(process.env);
    const youtubeService = createYouTubeService({ apiKey: config.youtubeApiKey });
    const { db } = await connectDb(config);
    try {
      const result = await seedDemoContent({ db, youtubeService });
      console.log(
        `Demo seed completed: ${result.catalog.topicsCount} topics, resources (+${result.resourcesInserted} inserted, ${result.resourcesUpdated} updated), interview (+${result.interviewInserted} inserted, ${result.interviewUpdated} updated).`,
      );
      for (const status of result.careerStatuses) {
        console.log(`- ${status.careerSlug}: ${status.publishedAction}`);
      }
    } finally {
      await closeDb();
    }
  })().catch((error) => {
    console.error(error?.message || 'Demo seed failed');
    process.exit(1);
  });
}
