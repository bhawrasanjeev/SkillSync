import { Router } from 'express';
import { createTopicController } from '../controllers/topicController.js';
import { requireRole } from '../middleware/authorize.js';

function noStoreTopicResponses(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Router for authenticated student canonical topic learning endpoint (/api/v1/topics/:topicId).
 */
export function createTopicRouter({ topicService, authenticateSession }) {
  const router = Router();
  const controller = createTopicController({ topicService });

  router.get(
    '/topics/:topicId',
    noStoreTopicResponses,
    authenticateSession,
    requireRole('student'),
    controller.getByTopicId,
  );

  return router;
}
