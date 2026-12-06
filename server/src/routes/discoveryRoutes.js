import { Router } from 'express';
import { createDiscoveryController } from '../controllers/discoveryController.js';
import { requireRole } from '../middleware/authorize.js';

/**
 * Router for authenticated student career discovery endpoints.
 */
export function createDiscoveryRouter({ discoveryService, authenticateSession }) {
  const router = Router();
  const controller = createDiscoveryController({ discoveryService });
  const studentGuard = [authenticateSession, requireRole('student')];

  router.get('/categories', ...studentGuard, controller.listCategories);
  router.get('/categories/:slug/careers', ...studentGuard, controller.listCategoryCareers);
  router.get('/careers/:slug', ...studentGuard, controller.getCareerOverview);

  return router;
}
