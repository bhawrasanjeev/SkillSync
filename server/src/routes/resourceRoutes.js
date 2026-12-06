import { Router } from 'express';
import { createResourceDeliveryController } from '../controllers/resourceDeliveryController.js';

function noStorePrivateFileHeaders(_req, res, next) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Router for authenticated resource file delivery under /api/v1/resources.
 */
export function createResourceRouter({
  resourceDeliveryService,
  authenticateSession,
  fileDeliveryRateLimiter = null,
}) {
  const router = Router();
  const controller = createResourceDeliveryController({ resourceDeliveryService });
  const deliveryMiddlewares = [
    noStorePrivateFileHeaders,
    authenticateSession,
    ...(fileDeliveryRateLimiter ? [fileDeliveryRateLimiter] : []),
  ];

  router.get('/resources/:id/file', ...deliveryMiddlewares, controller.getResourceFile);

  return router;
}
