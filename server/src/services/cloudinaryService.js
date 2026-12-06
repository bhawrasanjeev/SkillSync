import crypto from 'node:crypto';
import { v2 as defaultCloudinarySdk } from 'cloudinary';
import { AppError } from '../middleware/errorHandler.js';
import {
  CLOUDINARY_ALLOWED_FORMATS,
  IMAGE_MAX_BYTES,
  IMAGE_MIME_TYPES,
  PDF_MAX_BYTES,
  PDF_MIME_TYPES,
} from '../models/resourceModel.js';

export const DEFAULT_CLOUDINARY_ENV = 'development';
export const SKILLSYNC_CLOUDINARY_PREFIX = 'skillsync/development/topics/';
export const SIGNED_DOWNLOAD_TTL_SECONDS = 60;

const ALLOWED_FORMAT_SET = new Set(CLOUDINARY_ALLOWED_FORMATS);
const IMAGE_MIME_SET = new Set(IMAGE_MIME_TYPES);
const PDF_MIME_SET = new Set(PDF_MIME_TYPES);
const TRUSTED_PROVIDER_HOST = 'api.cloudinary.com';
const CLOUDINARY_ENV_PATTERN = /^[a-z0-9][a-z0-9_-]{1,31}$/;

/**
 * Normalize and validate deployment environment segment used to isolate Cloudinary asset folders.
 */
export function normalizeCloudinaryEnv(env = DEFAULT_CLOUDINARY_ENV) {
  const normalized = typeof env === 'string' ? env.trim().toLowerCase() : '';
  if (!CLOUDINARY_ENV_PATTERN.test(normalized)) {
    throw new AppError(
      500,
      'CLOUDINARY_CONFIG_ERROR',
      'Invalid Cloudinary deployment environment namespace',
    );
  }
  return normalized;
}

/**
 * Compute the deployment-isolated Cloudinary asset prefix (`skillsync/<env>/topics/`).
 */
export function getEnvironmentNamespacePrefix(env = DEFAULT_CLOUDINARY_ENV) {
  return `skillsync/${normalizeCloudinaryEnv(env)}/topics/`;
}

const EXPECTED_FORMAT_BY_MIME = Object.freeze({
  'application/pdf': new Set(['pdf']),
  'image/jpeg': new Set(['jpg', 'jpeg']),
  'image/png': new Set(['png']),
  'image/webp': new Set(['webp']),
});

/**
 * Generate a unique server-controlled Cloudinary public_id inside SkillSync's environment-isolated namespace.
 * Raw PDF public IDs include `.pdf` once; image public IDs omit extensions.
 */
export function buildServerPublicId({
  env = DEFAULT_CLOUDINARY_ENV,
  topicId,
  type,
  uniqueId = crypto.randomUUID(),
}) {
  if (typeof topicId !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(topicId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid canonical topic identifier for asset namespace');
  }
  const safeUnique = String(uniqueId).replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeUnique) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Failed to generate asset identifier');
  }

  const basePublicId = `${getEnvironmentNamespacePrefix(env)}${topicId}/${safeUnique}`;
  if (type === 'pdf') {
    return `${basePublicId}.pdf`;
  }
  if (type === 'image') {
    return basePublicId;
  }
  throw new AppError(400, 'VALIDATION_ERROR', 'Cloudinary public_id only supports pdf or image types');
}

/**
 * Verify a Cloudinary public_id belongs strictly inside this deployment environment's SkillSync namespace.
 */
export function isWithinSkillSyncNamespace(publicId, env = DEFAULT_CLOUDINARY_ENV) {
  if (typeof publicId !== 'string') {
    return false;
  }
  const prefix = getEnvironmentNamespacePrefix(env);
  if (!publicId.startsWith(prefix) || publicId.endsWith('.pdf.pdf')) {
    return false;
  }
  const rest = publicId.slice(prefix.length);
  return /^[a-z0-9]+(?:-[a-z0-9]+)*\/[A-Za-z0-9_-]+(?:\.pdf)?$/.test(rest);
}

/**
 * Normalize and validate Cloudinary upload response fields for raw PDFs and authenticated images.
 * Handles raw upload responses where `format` may be omitted and prevents duplicate `.pdf.pdf`.
 */
export function normalizeAndValidateUploadResult({
  result,
  expectedType,
  expectedPublicId,
  env = DEFAULT_CLOUDINARY_ENV,
  originalName,
  mimeType,
}) {
  if (!result || typeof result !== 'object') {
    throw new AppError(502, 'CLOUDINARY_PROVIDER_ERROR', 'Cloudinary returned an empty upload response');
  }

  const assetId = typeof result.asset_id === 'string' ? result.asset_id.trim() : '';
  const publicId = typeof result.public_id === 'string' ? result.public_id.trim() : '';
  const resourceType = result.resource_type;
  const deliveryType = result.type;
  const sizeBytes = result.bytes;

  if (!assetId || assetId.length > 128) {
    throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Cloudinary response missing asset_id');
  }

  if (!isWithinSkillSyncNamespace(publicId, env) || publicId !== expectedPublicId) {
    throw new AppError(
      502,
      'CLOUDINARY_MALFORMED_RESPONSE',
      'Cloudinary response returned an unexpected asset public_id',
    );
  }

  if (deliveryType !== 'authenticated') {
    throw new AppError(
      502,
      'CLOUDINARY_SECURITY_ERROR',
      'Cloudinary asset was not stored with authenticated delivery',
    );
  }

  if (expectedType === 'pdf') {
    if (resourceType !== 'raw' || !PDF_MIME_SET.has(mimeType)) {
      throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Invalid resourceType for PDF asset');
    }
    if (!publicId.endsWith('.pdf') || publicId.endsWith('.pdf.pdf')) {
      throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Invalid raw PDF extension in public_id');
    }

    const rawFormat =
      typeof result.format === 'string' && result.format.trim()
        ? result.format.trim().toLowerCase()
        : 'pdf';
    if (rawFormat !== 'pdf') {
      throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Unexpected provider format for PDF upload');
    }
    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > PDF_MAX_BYTES) {
      throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Uploaded PDF size exceeds Free plan limit');
    }

    return {
      storageProvider: 'cloudinary',
      assetId,
      publicId,
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: 'pdf',
      originalName,
      mimeType,
      sizeBytes,
    };
  }

  if (expectedType === 'image') {
    if (resourceType !== 'image' || !IMAGE_MIME_SET.has(mimeType)) {
      throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Invalid resourceType for image asset');
    }
    const format = typeof result.format === 'string' ? result.format.trim().toLowerCase() : '';
    if (!ALLOWED_FORMAT_SET.has(format) || !EXPECTED_FORMAT_BY_MIME[mimeType]?.has(format)) {
      throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Unexpected image format returned by provider');
    }
    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > IMAGE_MAX_BYTES) {
      throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Uploaded image size exceeds limit');
    }

    return {
      storageProvider: 'cloudinary',
      assetId,
      publicId,
      resourceType: 'image',
      deliveryType: 'authenticated',
      format,
      originalName,
      mimeType,
      sizeBytes,
    };
  }

  throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported file resource type');
}

function classifyCloudinaryError(err, fallbackCode = 'CLOUDINARY_PROVIDER_ERROR') {
  if (err instanceof AppError) {
    return err;
  }
  const httpCode = err?.http_code || err?.statusCode || err?.error?.http_code;
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || httpCode === 504) {
    return new AppError(504, 'CLOUDINARY_TIMEOUT', 'Cloudinary storage request timed out');
  }
  if (httpCode === 420 || httpCode === 429) {
    return new AppError(503, 'CLOUDINARY_RATE_LIMITED', 'Cloudinary Free plan rate limit exceeded');
  }
  if (httpCode === 401 || httpCode === 403) {
    return new AppError(
      502,
      'CLOUDINARY_AUTH_ERROR',
      'Cloudinary rejected request credentials or PDF delivery security configuration',
    );
  }
  return new AppError(502, fallbackCode, 'Cloudinary storage operation failed');
}

/**
 * Create a backend-only Cloudinary Free-plan storage adapter wrapping the official Node.js SDK
 * with injectable SDK/HTTP transport so tests run isolated without live credentials or public URLs.
 */
export function createCloudinaryService({
  cloudName = '',
  apiKey = '',
  apiSecret = '',
  env = DEFAULT_CLOUDINARY_ENV,
  timeoutMs = 10000,
  sdk = defaultCloudinarySdk,
  fetchImpl = globalThis.fetch,
  getNow = () => new Date(),
} = {}) {
  const normalizedCloudName = typeof cloudName === 'string' ? cloudName.trim() : '';
  const normalizedApiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  const normalizedApiSecret = typeof apiSecret === 'string' ? apiSecret.trim() : '';
  const normalizedEnv = normalizeCloudinaryEnv(env);
  const envPrefix = getEnvironmentNamespacePrefix(normalizedEnv);

  const isConfigured = () =>
    Boolean(normalizedCloudName && normalizedApiKey && normalizedApiSecret);

  const assertConfigured = () => {
    if (!isConfigured()) {
      throw new AppError(
        503,
        'CLOUDINARY_NOT_CONFIGURED',
        'Cloudinary file storage is not configured on the server',
      );
    }
    if (typeof sdk?.config === 'function') {
      sdk.config({
        cloud_name: normalizedCloudName,
        api_key: normalizedApiKey,
        api_secret: normalizedApiSecret,
        secure: true,
      });
    }
  };

  const buildSignedDownloadUrl = ({
    publicId,
    resourceType,
    format,
    deliveryType = 'authenticated',
    now = getNow(),
  }) => {
    assertConfigured();
    if (!isWithinSkillSyncNamespace(publicId, normalizedEnv)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Asset identifier outside managed deployment namespace');
    }
    if (deliveryType !== 'authenticated') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Only authenticated delivery is permitted');
    }

    const expiresAt = Math.floor(now.getTime() / 1000) + SIGNED_DOWNLOAD_TTL_SECONDS;
    // Raw PDF public_id already embeds `.pdf`; omit `format` to prevent duplicate `.pdf.pdf`.
    const formatArg = resourceType === 'raw' ? '' : format;

    const signedUrl = sdk.utils.private_download_url(publicId, formatArg, {
      cloud_name: normalizedCloudName,
      api_key: normalizedApiKey,
      api_secret: normalizedApiSecret,
      resource_type: resourceType,
      type: 'authenticated',
      expires_at: expiresAt,
      attachment: resourceType === 'raw',
    });

    let parsed;
    try {
      parsed = new URL(signedUrl);
    } catch {
      throw new AppError(502, 'CLOUDINARY_PROVIDER_ERROR', 'Failed to construct signed retrieval URL');
    }

    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname.toLowerCase() !== TRUSTED_PROVIDER_HOST ||
      !parsed.pathname.startsWith(`/v1_1/${normalizedCloudName}/`)
    ) {
      throw new AppError(502, 'CLOUDINARY_SECURITY_ERROR', 'Untrusted signed provider retrieval destination');
    }

    return parsed.toString();
  };

  return {
    env: normalizedEnv,
    namespacePrefix: envPrefix,
    isConfigured,
    buildSignedDownloadUrl,

    async uploadFile({ buffer, topicId, type, originalName, mimeType, uniqueId }) {
      assertConfigured();
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'File buffer is empty');
      }

      const publicId = buildServerPublicId({
        env: normalizedEnv,
        topicId,
        type,
        uniqueId,
      });
      const resourceType = type === 'pdf' ? 'raw' : 'image';

      const uploadOptions = {
        cloud_name: normalizedCloudName,
        api_key: normalizedApiKey,
        api_secret: normalizedApiSecret,
        resource_type: resourceType,
        type: 'authenticated',
        public_id: publicId,
        overwrite: false,
        use_filename: false,
        unique_filename: false,
        invalidate: true,
        timeout: timeoutMs,
      };

      let rawResult;
      try {
        rawResult = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            const err = new Error('Cloudinary upload timed out');
            err.name = 'TimeoutError';
            reject(err);
          }, timeoutMs);

          const uploadStream = sdk.uploader.upload_stream(uploadOptions, (err, result) => {
            clearTimeout(timer);
            if (err) {
              reject(err);
            } else {
              resolve(result);
            }
          });
          uploadStream.end(buffer);
        });
      } catch (err) {
        throw classifyCloudinaryError(err);
      }

      return normalizeAndValidateUploadResult({
        result: rawResult,
        expectedType: type,
        expectedPublicId: publicId,
        env: normalizedEnv,
        originalName,
        mimeType,
      });
    },

    async destroyAsset({ publicId, resourceType }) {
      assertConfigured();
      if (!isWithinSkillSyncNamespace(publicId, normalizedEnv)) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Refusing to delete asset outside managed SkillSync deployment namespace',
        );
      }

      try {
        return await sdk.uploader.destroy(publicId, {
          cloud_name: normalizedCloudName,
          api_key: normalizedApiKey,
          api_secret: normalizedApiSecret,
          resource_type: resourceType,
          type: 'authenticated',
          invalidate: true,
        });
      } catch (err) {
        throw classifyCloudinaryError(err);
      }
    },

    async verifyAssetExists({ publicId, resourceType }) {
      assertConfigured();
      if (!isWithinSkillSyncNamespace(publicId, normalizedEnv)) {
        return false;
      }

      if (typeof sdk?.api?.resource !== 'function') {
        return true;
      }

      try {
        const asset = await sdk.api.resource(publicId, {
          cloud_name: normalizedCloudName,
          api_key: normalizedApiKey,
          api_secret: normalizedApiSecret,
          resource_type: resourceType,
          type: 'authenticated',
        });
        return Boolean(asset && asset.public_id === publicId);
      } catch (err) {
        if (err?.http_code === 404 || err?.error?.http_code === 404) {
          return false;
        }
        throw classifyCloudinaryError(err);
      }
    },

    async listNamespaceAssets({
      resourceType,
      prefix = envPrefix,
      maxResults = 50,
      nextCursor = undefined,
    }) {
      assertConfigured();
      if (typeof prefix !== 'string' || !prefix.startsWith(envPrefix)) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Cleanup prefix must stay strictly within this deployment environment SkillSync namespace',
        );
      }
      const bounded = Math.max(1, Math.min(100, Number.isInteger(maxResults) ? maxResults : 50));

      try {
        const options = {
          cloud_name: normalizedCloudName,
          api_key: normalizedApiKey,
          api_secret: normalizedApiSecret,
          type: 'authenticated',
          resource_type: resourceType,
          prefix,
          max_results: bounded,
        };
        if (typeof nextCursor === 'string' && nextCursor.trim()) {
          options.next_cursor = nextCursor.trim();
        }
        const response = await sdk.api.resources(options);
        return {
          resources: Array.isArray(response?.resources) ? response.resources : [],
          nextCursor:
            typeof response?.next_cursor === 'string' && response.next_cursor.trim()
              ? response.next_cursor.trim()
              : null,
        };
      } catch (err) {
        throw classifyCloudinaryError(err);
      }
    },

    async fetchAuthenticatedFileBytes({ file, now = getNow() }) {
      const signedUrl = buildSignedDownloadUrl({
        publicId: file.publicId,
        resourceType: file.resourceType,
        format: file.format,
        deliveryType: file.deliveryType,
        now,
      });

      if (typeof fetchImpl !== 'function') {
        throw new AppError(503, 'CLOUDINARY_NOT_CONFIGURED', 'HTTP transport unavailable for file retrieval');
      }

      let response;
      try {
        response = await fetchImpl(signedUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        throw classifyCloudinaryError(err);
      }

      if (response.status === 404) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Stored file asset could not be located');
      }

      if (!response.ok) {
        throw classifyCloudinaryError({ http_code: response.status });
      }

      const arrayBuf = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length === 0) {
        throw new AppError(502, 'CLOUDINARY_MALFORMED_RESPONSE', 'Provider returned empty file stream');
      }

      return buffer;
    },
  };
}
