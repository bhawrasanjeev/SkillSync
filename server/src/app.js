import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { requestIdMiddleware } from './middleware/requestId.js';
import { createCsrfOriginMiddleware } from './middleware/csrfOrigin.js';
import { createAuthRateLimiters } from './middleware/rateLimiter.js';
import { createAuthenticateMiddleware } from './middleware/authenticate.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createAuthService } from './services/authService.js';

/**
 * Build and configure the Express application without binding a network port.
 */
export function createApp({
  config,
  checkDbHealth,
  userRepo = null,
  rateLimitOptions = undefined,
  getNow = () => new Date(),
  adminInactivityMs = undefined,
  maxSessions = undefined,
}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1/health', createHealthRouter({ checkDbHealth }));

  if (userRepo) {
    const csrfOrigin = createCsrfOriginMiddleware(config);
    const authRateLimiters = createAuthRateLimiters(rateLimitOptions);
    const authenticateSession = createAuthenticateMiddleware({
      userRepo,
      config,
      getNow,
      adminInactivityMs,
    });
    const authService = createAuthService({
      userRepo,
      getNow,
      adminInactivityMs,
      maxSessions,
    });

    app.use('/api/v1', csrfOrigin);
    app.use(
      '/api/v1/auth',
      createAuthRouter({
        authService,
        config,
        authenticateSession,
        authRateLimiters,
      }),
    );
  }

  app.use('/api/v1', notFoundHandler);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
