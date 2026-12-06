import { Router } from 'express';
import { createProgressController } from '../controllers/progressController.js';
import { requireRole } from '../middleware/authorize.js';

function noStoreProgressResponses(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Router for authenticated student manual topic completion endpoints (/api/v1/me/progress).
 */
export function createProgressRouter({ progressService, authenticateSession }) {
  const router = Router();
  const controller = createProgressController({ progressService });
  const studentGuard = [noStoreProgressResponses, authenticateSession, requireRole('student')];

  router.put('/me/progress/:topicId', ...studentGuard, controller.markComplete);
  router.delete('/me/progress/:topicId', ...studentGuard, controller.unmarkComplete);

  return router;
}
