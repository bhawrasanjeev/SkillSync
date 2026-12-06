import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import {
  evaluateCareersCatalog,
  isResourceEligibleForPublication,
} from './publicationEligibilityService.js';

const ALLOWED_STREAM_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function buildSafeDispositionHeader({ type, originalName }) {
  const safeName = String(originalName || (type === 'pdf' ? 'resource.pdf' : 'image'))
    .replace(/[\r\n"\\/;]/g, '_')
    .slice(0, 180);
  const dispositionType = type === 'pdf' ? 'attachment' : 'inline';
  return `${dispositionType}; filename="${safeName}"`;
}

/**
 * Authorized binary file delivery service for PDF and image resources stored on Cloudinary
 * (`authenticated` delivery). Enforces admin review access or student fail-closed eligibility.
 */
export function createResourceDeliveryService({
  resourceRepo,
  discoveryRepo,
  cloudinaryService,
  getNow = () => new Date(),
}) {
  return {
    async getAuthorizedResourceFile({ rawResourceId, user }) {
      if (!user || (user.role !== 'admin' && user.role !== 'student')) {
        throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions');
      }

      if (typeof rawResourceId !== 'string' || !ObjectId.isValid(rawResourceId)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid resource identifier');
      }

      const resource = await resourceRepo.findById(new ObjectId(rawResourceId));
      if (!resource || (resource.type !== 'pdf' && resource.type !== 'image') || !resource.file) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource file not found');
      }

      const now = getNow();

      if (user.role === 'student') {
        if (!isResourceEligibleForPublication(resource, now)) {
          throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource file not found');
        }

        const [categories, careers] = await Promise.all([
          discoveryRepo.listCategories(),
          discoveryRepo.listAllCareers(),
        ]);
        const categoriesById = new Map(categories.map((c) => [String(c._id), c]));
        const evaluations = await evaluateCareersCatalog({
          careers,
          categoriesById,
          discoveryRepo,
          now,
        });

        const hasEligibleCareerUsingTopic = evaluations.some(
          (evaluation) =>
            evaluation.eligible &&
            Array.isArray(evaluation.roadmap?.nodes) &&
            evaluation.roadmap.nodes.some((node) => node.topicId === resource.topicId),
        );

        if (!hasEligibleCareerUsingTopic) {
          throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource file not found');
        }
      }

      const mimeType = ALLOWED_STREAM_MIME_TYPES.has(resource.file.mimeType)
        ? resource.file.mimeType
        : null;
      if (!mimeType) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource file not found');
      }

      const buffer = await cloudinaryService.fetchAuthenticatedFileBytes({
        file: resource.file,
        now,
      });

      return {
        buffer,
        contentType: mimeType,
        contentDisposition: buildSafeDispositionHeader({
          type: resource.type,
          originalName: resource.file.originalName,
        }),
      };
    },
  };
}
