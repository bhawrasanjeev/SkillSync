import { Router } from 'express';
import { createEnrollmentController } from '../controllers/enrollmentController.js';
import { requireRole } from '../middleware/authorize.js';

function noStorePersonalizedResponses(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Router for authenticated student enrollment endpoints (/api/v1/me/enrollments).
 */
export function createEnrollmentRouter({ enrollmentService, authenticateSession }) {
  const router = Router();
  const controller = createEnrollmentController({ enrollmentService });
  const studentGuard = [noStorePersonalizedResponses, authenticateSession, requireRole('student')];

  router.get('/me/enrollments', ...studentGuard, controller.listMine);
  router.put('/me/enrollments/:careerId', ...studentGuard, controller.enroll);
  router.delete('/me/enrollments/:careerId', ...studentGuard, controller.unenroll);

  return router;
}
