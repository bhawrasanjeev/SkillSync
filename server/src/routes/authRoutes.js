import { Router } from 'express';
import { createAuthController } from '../controllers/authController.js';

function noStoreAuthResponses(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Router for /api/v1/auth endpoints.
 */
export function createAuthRouter({
  authService,
  config,
  authenticateSession,
  authRateLimiters = [],
}) {
  const router = Router();
  const controller = createAuthController({ authService, config });

  const googleRateLimiters = authRateLimiters.length > 0 ? [authRateLimiters[0]] : [];

  router.use(noStoreAuthResponses);
  router.post('/signup', ...authRateLimiters, controller.signup);
  router.post('/login', ...authRateLimiters, controller.login);
  router.post('/google', ...googleRateLimiters, controller.google);
  router.post('/logout', controller.logout);
  router.get('/me', authenticateSession, controller.me);

  return router;
}
