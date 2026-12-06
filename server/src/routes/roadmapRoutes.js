import { Router } from 'express';
import { createRoadmapController } from '../controllers/roadmapController.js';
import { requireRole } from '../middleware/authorize.js';

function noStoreRoadmapResponses(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Router for authenticated student career roadmap retrieval (/api/v1/careers/:slug/roadmap).
 */
export function createRoadmapRouter({ roadmapService, authenticateSession }) {
  const router = Router();
  const controller = createRoadmapController({ roadmapService });

  router.get(
    '/careers/:slug/roadmap',
    noStoreRoadmapResponses,
    authenticateSession,
    requireRole('student'),
    controller.getByCareerSlug,
  );

  return router;
}
