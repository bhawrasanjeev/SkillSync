import { ObjectId } from 'mongodb';
import { AppError } from '../middleware/errorHandler.js';
import {
  parseOptionalContentRevision,
  validateAdminResourceCreateBody,
  validateAdminResourceUpdateBody,
  validateCanonicalTopicId,
  validateMultipartFileReplace,
  validateMultipartResourceCreate,
  validateVerifyResourceBody,
  validateVideoPreviewBody,
} from '../validators/resourceValidator.js';
import { toAdminResourceDto } from './adminInventoryService.js';
import { diagnoseResourceEligibility, VIDEO_METADATA_TTL_MS } from './publicationEligibilityService.js';

function parseObjectIdParam(rawId, label = 'resource') {
  if (typeof rawId !== 'string' || !ObjectId.isValid(rawId)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${label} identifier`);
  }
  return new ObjectId(rawId);
}

/**
 * Determine if a MongoDB write error had an uncertain outcome (network/timeout/topology loss)
 * versus a definitive rejection (constraint/validation failure).
 * On uncertain errors, callers avoid deleting newly uploaded remote assets immediately so
 * reference-checked orphan cleanup can reconcile safely later.
 */
function isUncertainWriteOutcome(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || '');
  if (err.code === 11000 || err.code === 121) {
    return false;
  }
  if (
    name === 'MongoNetworkError' ||
    name === 'MongoNetworkTimeoutError' ||
    name === 'MongoServerSelectionError' ||
    name === 'MongoWriteConcernError'
  ) {
    return true;
  }
  return /timed out|timeout|econnreset|socket|topology|network|connection closed/i.test(msg);
}

async function bestEffortDestroy(cloudinaryService, fileRef) {
  if (!cloudinaryService || !fileRef?.publicId || !fileRef?.resourceType) {
    return;
  }
  try {
    await cloudinaryService.destroyAsset({
      publicId: fileRef.publicId,
      resourceType: fileRef.resourceType,
    });
  } catch {
    // Transient remote cleanup failure stays isolated; bounded orphan cleanup handles retry safely.
  }
}

/**
 * Admin resource write service handling creation, editing, binary replacement, verification,
 * YouTube preview, and deletion across all 5 resource types without affecting topicProgress.
 */
export function createAdminResourceService({
  resourceRepo,
  youtubeService,
  cloudinaryService = null,
  getNow = () => new Date(),
}) {
  const requireCloudinary = () => {
    if (!cloudinaryService) {
      throw new AppError(
        503,
        'CLOUDINARY_NOT_CONFIGURED',
        'Cloudinary file storage is not configured on the server',
      );
    }
    return cloudinaryService;
  };

  return {
    async previewVideoMetadata(body) {
      const { parsedVideo } = validateVideoPreviewBody(body);
      const metadata = await youtubeService.fetchVideoMetadata(parsedVideo.canonicalUrl);
      return { preview: metadata };
    },

    async createResource(rawTopicId, body, uploadedFile = null) {
      const topicId = validateCanonicalTopicId(rawTopicId);
      await resourceRepo.assertTopicExists(topicId);

      const now = getNow();

      // Reject stray uploaded file on JSON-like payloads or handle multipart PDF/image creation
      if (uploadedFile) {
        const validatedMultipart = validateMultipartResourceCreate(topicId, body, uploadedFile);
        const storage = requireCloudinary();
        const uploadedAsset = await storage.uploadFile({
          buffer: validatedMultipart.file.buffer,
          topicId: validatedMultipart.topicId,
          type: validatedMultipart.type,
          originalName: validatedMultipart.file.originalName,
          mimeType: validatedMultipart.file.mimeType,
        });

        const doc = {
          topicId: validatedMultipart.topicId,
          type: validatedMultipart.type,
          title: validatedMultipart.title,
          description: validatedMultipart.description,
          language: validatedMultipart.language,
          isFree: validatedMultipart.isFree,
          published: false,
          verifiedAt: null,
          contentRevision: 1,
          sortOrder: validatedMultipart.sortOrder,
          file: uploadedAsset,
          createdAt: now,
          updatedAt: now,
        };

        try {
          const created = await resourceRepo.create(doc);
          return { resource: toAdminResourceDto(created, now) };
        } catch (err) {
          if (!isUncertainWriteOutcome(err)) {
            await bestEffortDestroy(storage, uploadedAsset);
          }
          throw err;
        }
      }

      // If caller sent multipart text without a file for pdf/image, fail cleanly before JSON validator
      if (
        body &&
        typeof body === 'object' &&
        (body.type === 'pdf' || body.type === 'image')
      ) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'A single PDF or image file under field name "file" is required via multipart/form-data',
        );
      }

      const validated = validateAdminResourceCreateBody(topicId, body);

      let doc = {
        topicId: validated.topicId,
        type: validated.type,
        title: validated.title,
        description: validated.description,
        language: validated.language,
        isFree: validated.isFree,
        published: false,
        verifiedAt: null,
        contentRevision: 1,
        sortOrder: validated.sortOrder,
        createdAt: now,
        updatedAt: now,
      };

      if (validated.type === 'video') {
        const fetched = await youtubeService.fetchVideoMetadata(validated.parsedVideo.canonicalUrl);
        doc = {
          ...doc,
          metadataExpiresAt: fetched.metadataExpiresAt,
          video: {
            videoId: fetched.videoId,
            originalUrl: fetched.originalUrl,
            thumbnailUrl: fetched.thumbnailUrl,
            channelName: fetched.channelName,
            durationIso: fetched.durationIso,
            durationSeconds: fetched.durationSeconds,
            embeddable: fetched.embeddable,
            metadataFetchedAt: fetched.metadataFetchedAt,
          },
        };
      } else if (validated.type === 'note') {
        doc.note = validated.note;
      } else if (validated.type === 'link') {
        doc.link = validated.link;
      }

      const created = await resourceRepo.create(doc);
      return { resource: toAdminResourceDto(created, now) };
    },

    async replaceResourceFile(rawResourceId, body, uploadedFile) {
      const resourceId = parseObjectIdParam(rawResourceId, 'resource');
      const existing = await resourceRepo.findById(resourceId);
      if (!existing) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found');
      }

      const { expectedContentRevision, file } = validateMultipartFileReplace(
        existing,
        body,
        uploadedFile,
      );

      if (expectedContentRevision !== existing.contentRevision) {
        throw new AppError(
          409,
          'REVISION_CONFLICT',
          'Resource content changed concurrently; reload and review the latest version before replacing',
        );
      }

      const storage = requireCloudinary();
      const newAsset = await storage.uploadFile({
        buffer: file.buffer,
        topicId: existing.topicId,
        type: existing.type,
        originalName: file.originalName,
        mimeType: file.mimeType,
      });

      const now = getNow();
      let updated;
      try {
        updated = await resourceRepo.updateByIdIfRevisionMatches({
          resourceId,
          expectedContentRevision: existing.contentRevision,
          expectedFile: {
            publicId: existing.file?.publicId,
            assetId: existing.file?.assetId,
          },
          update: {
            $set: {
              file: newAsset,
              verifiedAt: null,
              published: false,
              updatedAt: now,
            },
            $inc: { contentRevision: 1 },
          },
        });
      } catch (err) {
        if (!isUncertainWriteOutcome(err)) {
          await bestEffortDestroy(storage, newAsset);
        }
        throw err;
      }

      if (!updated) {
        await bestEffortDestroy(storage, newAsset);
        throw new AppError(
          409,
          'REVISION_CONFLICT',
          'Resource changed concurrently during replacement; reload before retrying',
        );
      }

      // Only delete previous Cloudinary asset after DB pointer swap is confirmed
      await bestEffortDestroy(storage, existing.file);

      return { resource: toAdminResourceDto(updated, now) };
    },

    async updateResource(rawResourceId, body) {
      const resourceId = parseObjectIdParam(rawResourceId, 'resource');
      const existing = await resourceRepo.findById(resourceId);
      if (!existing) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found');
      }

      const {
        updates,
        contentChanged,
        destinationUrlChanged,
        nextParsedVideo,
        expectedContentRevision,
      } = validateAdminResourceUpdateBody(existing, body);

      if (
        expectedContentRevision !== null &&
        expectedContentRevision !== existing.contentRevision
      ) {
        throw new AppError(
          409,
          'REVISION_CONFLICT',
          'Resource content changed concurrently; reload and review the latest version before saving',
        );
      }

      const targetRevision = expectedContentRevision ?? existing.contentRevision;
      const now = getNow();

      if (contentChanged && updates.published === true) {
        throw new AppError(
          400,
          'RESOURCE_NOT_VERIFIED',
          'Updated content resets verification; verify the resource before publishing',
        );
      }

      if (!contentChanged && updates.published === true) {
        const hasVerifiedAt =
          existing.verifiedAt instanceof Date &&
          !Number.isNaN(existing.verifiedAt.getTime()) &&
          existing.verifiedAt.getTime() <= now.getTime();
        if (!hasVerifiedAt) {
          throw new AppError(
            400,
            'RESOURCE_NOT_VERIFIED',
            'Resource must be explicitly verified before it can be published',
          );
        }

        if (existing.type === 'video') {
          const diag = diagnoseResourceEligibility({ ...existing, published: true }, now);
          if (!diag.eligibleForPublication) {
            throw new AppError(
              422,
              'VIDEO_METADATA_INELIGIBLE',
              'Video metadata is missing, unembeddable, or expired and must be refreshed before publication',
            );
          }
        }
      }

      const setFields = {
        ...updates,
        updatedAt: now,
      };

      if (contentChanged) {
        setFields.verifiedAt = null;
        setFields.published = false;

        if (existing.type === 'video' && destinationUrlChanged && nextParsedVideo) {
          const fetched = await youtubeService.fetchVideoMetadata(nextParsedVideo.canonicalUrl);
          setFields.metadataExpiresAt = fetched.metadataExpiresAt;
          setFields.video = {
            videoId: fetched.videoId,
            originalUrl: fetched.originalUrl,
            thumbnailUrl: fetched.thumbnailUrl,
            channelName: fetched.channelName,
            durationIso: fetched.durationIso,
            durationSeconds: fetched.durationSeconds,
            embeddable: fetched.embeddable,
            metadataFetchedAt: fetched.metadataFetchedAt,
          };
        }
      }

      const updatePipeline = contentChanged
        ? { $set: setFields, $inc: { contentRevision: 1 } }
        : { $set: setFields };

      const updated = await resourceRepo.updateByIdIfRevisionMatches({
        resourceId,
        expectedContentRevision: targetRevision,
        update: updatePipeline,
      });

      if (!updated) {
        throw new AppError(
          409,
          'REVISION_CONFLICT',
          'Resource content changed concurrently; reload and review the latest version before saving',
        );
      }

      return { resource: toAdminResourceDto(updated, now) };
    },

    async verifyResource(rawResourceId, body) {
      const resourceId = parseObjectIdParam(rawResourceId, 'resource');
      const { contentRevision } = validateVerifyResourceBody(body);

      const existing = await resourceRepo.findById(resourceId);
      if (!existing) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found');
      }

      const now = getNow();
      if (existing.type === 'video') {
        const fetchedAt = existing.video?.metadataFetchedAt;
        const fresh =
          existing.video?.embeddable === true &&
          fetchedAt instanceof Date &&
          !Number.isNaN(fetchedAt.getTime()) &&
          now.getTime() - fetchedAt.getTime() <= VIDEO_METADATA_TTL_MS &&
          !(
            existing.metadataExpiresAt instanceof Date &&
            existing.metadataExpiresAt.getTime() <= now.getTime()
          );

        if (!fresh) {
          throw new AppError(
            422,
            'VIDEO_METADATA_INELIGIBLE',
            'Video requires valid, embeddable, non-expired YouTube metadata before verification',
          );
        }
      } else if (existing.type === 'pdf' || existing.type === 'image') {
        if (
          !existing.file ||
          existing.file.storageProvider !== 'cloudinary' ||
          existing.file.deliveryType !== 'authenticated' ||
          !existing.file.publicId ||
          !existing.file.assetId
        ) {
          throw new AppError(
            422,
            'FILE_ASSET_MISSING',
            'File resource lacks valid Cloudinary authenticated asset metadata',
          );
        }

        const storage = requireCloudinary();
        const existsRemotely = await storage.verifyAssetExists({
          publicId: existing.file.publicId,
          resourceType: existing.file.resourceType,
        });
        if (!existsRemotely) {
          throw new AppError(
            422,
            'FILE_ASSET_MISSING',
            'Stored file asset was not found in Cloudinary and cannot be verified',
          );
        }
      }

      if (existing.contentRevision !== contentRevision) {
        throw new AppError(
          409,
          'STALE_VERIFICATION_REVISION',
          'Resource content has changed since it was reviewed; inspect the updated revision before verifying',
        );
      }

      const updated = await resourceRepo.updateByIdIfRevisionMatches({
        resourceId,
        expectedContentRevision: contentRevision,
        update: {
          $set: {
            verifiedAt: now,
            updatedAt: now,
          },
        },
      });

      if (!updated) {
        throw new AppError(
          409,
          'STALE_VERIFICATION_REVISION',
          'Resource content has changed since it was reviewed; inspect the updated revision before verifying',
        );
      }

      return { resource: toAdminResourceDto(updated, now) };
    },

    async deleteResource(rawResourceId, rawContentRevision = undefined) {
      const resourceId = parseObjectIdParam(rawResourceId, 'resource');
      const expectedContentRevision = parseOptionalContentRevision(rawContentRevision);
      const existing = await resourceRepo.findById(resourceId);
      if (!existing) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found');
      }

      if (
        expectedContentRevision !== null &&
        expectedContentRevision !== existing.contentRevision
      ) {
        throw new AppError(
          409,
          'REVISION_CONFLICT',
          'Resource content changed concurrently; reload and review the latest version before deleting',
        );
      }

      const deleted = await resourceRepo.deleteByIdIfRevisionMatches({
        resourceId,
        expectedContentRevision: expectedContentRevision ?? existing.contentRevision,
      });
      if (deleted === 0) {
        const stillThere = await resourceRepo.findById(resourceId);
        if (stillThere) {
          throw new AppError(
            409,
            'REVISION_CONFLICT',
            'Resource content changed concurrently; reload and review the latest version before deleting',
          );
        }
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found');
      }

      // Only remove remote asset after confirming DB deletion succeeded
      if (existing.type === 'pdf' || existing.type === 'image') {
        await bestEffortDestroy(cloudinaryService, existing.file);
      }
    },
  };
}
