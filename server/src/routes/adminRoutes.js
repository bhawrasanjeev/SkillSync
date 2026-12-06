import { Router } from 'express';
import { createAdminInterviewController } from '../controllers/adminInterviewController.js';
import { createAdminInventoryController } from '../controllers/adminInventoryController.js';
import { createAdminResourceController } from '../controllers/adminResourceController.js';
import { requireRole } from '../middleware/authorize.js';
import {
  optionalSingleResourceUpload,
  requireSingleFileUpload,
} from '../middleware/uploadMiddleware.js';

function noStoreAdminResponses(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

function createConditionalMultipartRateLimiter(uploadRateLimiter) {
  if (!uploadRateLimiter) {
    return (_req, _res, next) => next();
  }
  return (req, res, next) => {
    if (!req.is('multipart/form-data')) {
      return next();
    }
    return uploadRateLimiter(req, res, next);
  };
}

/**
 * Router for server-protected admin workspace endpoints under /api/v1/admin.
 */
export function createAdminRouter({
  adminInventoryService = null,
  adminResourceService = null,
  adminInterviewService = null,
  youtubePreviewRateLimiter = null,
  uploadRateLimiter = null,
  concurrentUploadLimiter = null,
  authenticateSession,
}) {
  const router = Router();
  const adminGuard = [noStoreAdminResponses, authenticateSession, requireRole('admin')];

  router.use(...adminGuard);

  if (adminInventoryService) {
    const inventoryController = createAdminInventoryController({ adminInventoryService });
    router.get('/categories', inventoryController.listCategories);
    router.get('/careers', inventoryController.listCareers);
    router.get('/topics', inventoryController.listTopics);
    router.get('/topics/:topicId/resources', inventoryController.listTopicResources);
  }

  if (adminResourceService) {
    const resourceController = createAdminResourceController({ adminResourceService });
    const previewMiddlewares = youtubePreviewRateLimiter ? [youtubePreviewRateLimiter] : [];
    const conditionalUploadLimiter = createConditionalMultipartRateLimiter(uploadRateLimiter);
    const conditionalUploadConcurrencyLimiter =
      createConditionalMultipartRateLimiter(concurrentUploadLimiter);
    const requiredUploadMiddlewares = [
      ...(uploadRateLimiter ? [uploadRateLimiter] : []),
      ...(concurrentUploadLimiter ? [concurrentUploadLimiter] : []),
    ];

    router.post('/videos/metadata', ...previewMiddlewares, resourceController.previewVideoMetadata);
    router.post(
      '/topics/:topicId/resources',
      conditionalUploadLimiter,
      conditionalUploadConcurrencyLimiter,
      optionalSingleResourceUpload,
      resourceController.createResource,
    );
    router.put(
      '/resources/:id/file',
      ...requiredUploadMiddlewares,
      requireSingleFileUpload,
      resourceController.replaceResourceFile,
    );
    router.patch('/resources/:id', resourceController.updateResource);
    router.post('/resources/:id/verify', resourceController.verifyResource);
    router.delete('/resources/:id', resourceController.deleteResource);
  }

  if (adminInterviewService) {
    const interviewController = createAdminInterviewController({ adminInterviewService });
    router.get('/careers/:careerId/interview', interviewController.listCareerInterview);
    router.post('/careers/:careerId/interview', interviewController.createInterviewItem);
    router.patch('/interview/:id', interviewController.updateInterviewItem);
    router.delete('/interview/:id', interviewController.deleteInterviewItem);
  }

  return router;
}
