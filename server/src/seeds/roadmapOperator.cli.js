import 'dotenv/config';
import { closeDb, connectDb } from '../config/db.js';
import { loadConfig } from '../config/env.js';
import { createRoadmapOperatorService } from '../services/roadmapOperatorService.js';

function usageAndExit() {
  console.error(
    [
      'Usage:',
      '  node src/seeds/roadmapOperator.cli.js review <careerSlug> <version>',
      '  node src/seeds/roadmapOperator.cli.js publish <careerSlug> <version>',
      '  node src/seeds/roadmapOperator.cli.js unpublish <careerSlug>',
    ].join('\n'),
  );
  process.exit(1);
}

const isMainModule =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMainModule) {
  const [, , command, careerSlug, rawVersion] = process.argv;
  if (!command || !careerSlug || !['review', 'publish', 'unpublish'].includes(command)) {
    usageAndExit();
  }

  let version;
  if (command === 'review' || command === 'publish') {
    version = Number.parseInt(rawVersion || '', 10);
    if (!Number.isInteger(version) || version < 1) {
      usageAndExit();
    }
  }

  (async () => {
    const config = loadConfig(process.env);
    const { db } = await connectDb(config);
    try {
      const operator = createRoadmapOperatorService({ db });

      if (command === 'review') {
        const res = await operator.reviewRoadmapVersion({ careerSlug, version });
        console.log(
          `Reviewed roadmap "${res.careerSlug}" v${res.version} (${res.requiredTopicCount} required topics, ${res.estimatedHours}h) at ${res.reviewedAt.toISOString()}`,
        );
      } else if (command === 'publish') {
        const res = await operator.publishReviewedRoadmap({ careerSlug, version });
        console.log(
          `Published career "${res.careerSlug}" -> roadmap v${res.version} (id=${res.publishedRoadmapId})`,
        );
      } else {
        const res = await operator.unpublishCareer({ careerSlug });
        console.log(`Unpublished career "${res.careerSlug}" (publishedRoadmapId=null)`);
      }
    } finally {
      await closeDb();
    }
  })().catch((err) => {
    console.error(err?.message || 'Roadmap operator command failed');
    process.exit(1);
  });
}
