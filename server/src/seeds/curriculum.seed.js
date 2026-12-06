import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { closeDb, connectDb } from '../config/db.js';
import { getCurriculumBundle, summarizeCurriculumDurations } from './curriculum.data.js';
import { seedCurriculumCatalog } from './curriculumRunner.js';

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  (async () => {
    const config = loadConfig(process.env);
    const bundle = getCurriculumBundle();
    const { db } = await connectDb(config);
    try {
      const result = await seedCurriculumCatalog({ db, bundle });
      const summary = summarizeCurriculumDurations(bundle);
      console.log(
        `Curriculum catalog seeded: ${result.categoriesCount} categories, ${result.topicsCount} topics, ${result.careersCount} careers.`,
      );
      for (const career of summary.careers) {
        console.log(
          `- ${career.slug}: ${career.topicCount} topics, ${career.calculatedHours}h calculated (${career.totalMinutes} mins)`,
        );
      }
    } finally {
      await closeDb();
    }
  })().catch((error) => {
    console.error(error?.message || 'Curriculum seed failed');
    process.exit(1);
  });
}
