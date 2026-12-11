import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { requestIdMiddleware } from './middleware/requestId.js';
import { createCsrfOriginMiddleware } from './middleware/csrfOrigin.js';
import {
  createAuthRateLimiters,
  createConcurrentUploadLimiter,
  createFileDeliveryRateLimiter,
  createInterviewGradeRateLimiter,
  createUploadRateLimiter,
  createYouTubePreviewRateLimiter,
} from './middleware/rateLimiter.js';
import { createAuthenticateMiddleware } from './middleware/authenticate.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createDiscoveryRouter } from './routes/discoveryRoutes.js';
import { createEnrollmentRouter } from './routes/enrollmentRoutes.js';
import { createRoadmapRouter } from './routes/roadmapRoutes.js';
import { createProgressRouter } from './routes/progressRoutes.js';
import { createTopicRouter } from './routes/topicRoutes.js';
import { createInterviewRouter } from './routes/interviewRoutes.js';
import { createAdminRouter } from './routes/adminRoutes.js';
import { createResourceRouter } from './routes/resourceRoutes.js';
import { createAuthService } from './services/authService.js';
import { createFirebaseAuthService } from './services/firebaseAuthService.js';

/**
 * Build and configure the Express application without binding a network port.
 */
export function createApp({
  config,
  checkDbHealth,
  userRepo = null,
  discoveryService = null,
  enrollmentService = null,
  roadmapService = null,
  progressService = null,
  topicService = null,
  studentInterviewService = null,
  adminInventoryService = null,
  adminResourceService = null,
  adminInterviewService = null,
  resourceDeliveryService = null,
  firebaseAuthService = null,
  youtubePreviewRateOptions = undefined,
  uploadRateOptions = undefined,
  concurrentUploadOptions = undefined,
  fileDeliveryRateOptions = undefined,
  interviewGradeRateOptions = undefined,
  rateLimitOptions = undefined,
  getNow = () => new Date(),
  adminInactivityMs = undefined,
  maxSessions = undefined,
}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config?.trustProxy ?? false);
  app.use(requestIdMiddleware);
  app.use(
    helmet({
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
          scriptSrc: ["'self'", 'https://www.youtube.com', 'https://s.ytimg.com'],
          frameSrc: ["'self'", 'https://www.youtube-nocookie.com', 'https://www.youtube.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://i.ytimg.com'],
          connectSrc: ["'self'"],
          upgradeInsecureRequests: config?.nodeEnv === 'production' ? [] : null,
        },
      },
    }),
  );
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
    const resolvedFirebaseAuthService =
      firebaseAuthService ||
      createFirebaseAuthService({
        projectId: config?.firebaseProjectId || '',
        getNow,
      });

    const authService = createAuthService({
      userRepo,
      firebaseAuthService: resolvedFirebaseAuthService,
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

    if (discoveryService) {
      app.use(
        '/api/v1',
        createDiscoveryRouter({
          discoveryService,
          authenticateSession,
        }),
      );
    }

    if (enrollmentService) {
      app.use(
        '/api/v1',
        createEnrollmentRouter({
          enrollmentService,
          authenticateSession,
        }),
      );
    }

    if (roadmapService) {
      app.use(
        '/api/v1',
        createRoadmapRouter({
          roadmapService,
          authenticateSession,
        }),
      );
    }

    if (progressService) {
      app.use(
        '/api/v1',
        createProgressRouter({
          progressService,
          authenticateSession,
        }),
      );
    }

    if (topicService) {
      app.use(
        '/api/v1',
        createTopicRouter({
          topicService,
          authenticateSession,
        }),
      );
    }

    if (studentInterviewService) {
      const interviewGradeRateLimiter =
        createInterviewGradeRateLimiter(interviewGradeRateOptions);
      app.use(
        '/api/v1',
        createInterviewRouter({
          studentInterviewService,
          authenticateSession,
          interviewGradeRateLimiter,
        }),
      );
    }

    if (adminInventoryService || adminResourceService || adminInterviewService) {
      const youtubePreviewRateLimiter = adminResourceService
        ? createYouTubePreviewRateLimiter(youtubePreviewRateOptions)
        : null;
      const uploadRateLimiter = adminResourceService
        ? createUploadRateLimiter(uploadRateOptions)
        : null;
      const concurrentUploadLimiter = adminResourceService
        ? createConcurrentUploadLimiter(concurrentUploadOptions)
        : null;
      app.use(
        '/api/v1/admin',
        createAdminRouter({
          adminInventoryService,
          adminResourceService,
          adminInterviewService,
          youtubePreviewRateLimiter,
          uploadRateLimiter,
          concurrentUploadLimiter,
          authenticateSession,
        }),
      );
    }

    if (resourceDeliveryService) {
      const fileDeliveryRateLimiter = createFileDeliveryRateLimiter(fileDeliveryRateOptions);
      app.use(
        '/api/v1',
        createResourceRouter({
          resourceDeliveryService,
          authenticateSession,
          fileDeliveryRateLimiter,
        }),
      );
    }
  }

  app.use('/api/v1', notFoundHandler);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
