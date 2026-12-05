import { Router } from 'express';
import { createHealthController } from '../controllers/healthController.js';

/**
 * Router for /api/v1/health.
 */
export function createHealthRouter({ checkDbHealth }) {
  const router = Router();
  const getHealth = createHealthController(checkDbHealth);
  router.get('/', getHealth);
  return router;
}
