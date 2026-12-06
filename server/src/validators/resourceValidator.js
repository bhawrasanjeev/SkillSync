import { AppError } from '../middleware/errorHandler.js';
import {
  CANONICAL_TOPIC_ID_REGEX,
  PDF_MAX_BYTES,
  PDF_MIME_TYPES,
  IMAGE_MAX_BYTES,
  IMAGE_MIME_TYPES,
  RESOURCE_LANGUAGES,
  RESOURCE_TYPES,
} from '../models/resourceModel.js';
import { parseYouTubeUrl } from './youtubeUrlValidator.js';

const TYPE_SET = new Set(RESOURCE_TYPES);
const LANGUAGE_SET = new Set(RESOURCE_LANGUAGES);
const PDF_MIME_SET = new Set(PDF_MIME_TYPES);
const IMAGE_MIME_SET = new Set(IMAGE_MIME_TYPES);

const ACTIVE_SCRIPT_TAG_PATTERN = /<\s*\/?\s*(?:script|iframe|object|embed|style|svg)\b/i;
const DANGEROUS_URI_OR_EVENT_PATTERN =
  /(?:\bjavascript\s*:|\bvbscript\s*:|\bdata\s*:text\/html|\bon[a-z]+\s*=)/i;
const CONTROL_CHAR_EXCEPT_NEWLINE_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const CONTROL_CHAR_ANY_REGEX = /[\u0000-\u001F\u007F]/;

export const WRITABLE_RESOURCE_TYPES_07B = Object.freeze(['video', 'note', 'link']);
const WRITABLE_RESOURCE_TYPE_SET_07B = new Set(WRITABLE_RESOURCE_TYPES_07B);

function validationError(message, details = null) {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

function assertPlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw validationError(`${label} must be a JSON object`);
  }
}

function assertOnlyAllowedKeys(obj, allowedKeys, label) {
  const allowed = new Set(allowedKeys);
  const unexpected = Object.keys(obj).filter((key) => !allowed.has(key));
  if (unexpected.length > 0) {
    throw validationError(
      `Unexpected or protected field(s) in ${label}: ${unexpected.join(', ')}`,
      { unexpectedFields: unexpected },
    );
  }
}

/**
 * Validate a canonical topic identifier parameter (`^[a-z0-9]+(?:-[a-z0-9]+)*$`).
 */
export function validateCanonicalTopicId(topicId) {
  if (
    typeof topicId !== 'string' ||
    topicId.length < 2 ||
    topicId.length > 80 ||
    !CANONICAL_TOPIC_ID_REGEX.test(topicId)
  ) {
    throw validationError('Invalid canonical topic identifier');
  }
  return topicId;
}

/**
 * Validate plain-text resource title.
 */
export function validateResourceTitle(title) {
  if (typeof title !== 'string') {
    throw validationError('Resource title is required');
  }
  const trimmed = title.trim();
  if (
    trimmed.length < 2 ||
    trimmed.length > 160 ||
    CONTROL_CHAR_ANY_REGEX.test(trimmed) ||
    ACTIVE_SCRIPT_TAG_PATTERN.test(trimmed) ||
    DANGEROUS_URI_OR_EVENT_PATTERN.test(trimmed)
  ) {
    throw validationError('Resource title must be a clean string between 2 and 160 characters');
  }
  return trimmed;
}

/**
 * Validate optional plain-text resource description.
 */
export function validateResourceDescription(description) {
  if (description === undefined || description === null || description === '') {
    return null;
  }
  if (typeof description !== 'string') {
    throw validationError('Resource description must be a string when provided');
  }
  const trimmed = description.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (
    trimmed.length > 1000 ||
    CONTROL_CHAR_EXCEPT_NEWLINE_REGEX.test(trimmed) ||
    ACTIVE_SCRIPT_TAG_PATTERN.test(trimmed) ||
    DANGEROUS_URI_OR_EVENT_PATTERN.test(trimmed)
  ) {
    throw validationError('Resource description must be plain text up to 1000 characters');
  }
  return trimmed;
}

/**
 * Validate resource language tag (`en` or `hi`).
 */
export function validateResourceLanguage(language) {
  if (typeof language !== 'string' || !LANGUAGE_SET.has(language)) {
    throw validationError('Resource language must be "en" or "hi"');
  }
  return language;
}

/**
 * Validate resource type (`video`, `note`, `link`, `pdf`, or `image`).
 */
export function validateResourceType(type) {
  if (typeof type !== 'string' || !TYPE_SET.has(type)) {
    throw validationError('Resource type must be one of video, note, link, pdf, or image');
  }
  return type;
}

/**
 * Validate integer display sortOrder (`0..10000`).
 */
export function validateSortOrder(sortOrder) {
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000) {
    throw validationError('sortOrder must be an integer between 0 and 10000');
  }
  return sortOrder;
}

/**
 * Validate an external HTTP/HTTPS link URL, rejecting embedded credentials and unsafe schemes.
 */
export function validateExternalLinkUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw validationError('External link URL must be a string');
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || CONTROL_CHAR_ANY_REGEX.test(trimmed)) {
    throw validationError('External link URL must be a valid non-empty HTTP/HTTPS URL');
  }

  if (/\s/.test(trimmed)) {
    throw validationError('External link URL cannot contain whitespace');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw validationError('Malformed external link URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw validationError('External links must use http or https protocol');
  }

  if (parsed.username || parsed.password) {
    throw validationError('Embedded credentials are not permitted in external link URLs');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    !hostname.includes('.')
  ) {
    throw validationError('External link URL must target a valid public domain');
  }

  return trimmed;
}

/**
 * Validate MVP plain-text learning note content without allowing arbitrary HTML/script injection.
 */
export function validatePlainTextNote(content) {
  if (typeof content !== 'string') {
    throw validationError('Note content must be a plain-text string');
  }

  const trimmed = content.trim();
  if (trimmed.length === 0 || trimmed.length > 20000) {
    throw validationError('Note content must be between 1 and 20000 characters');
  }

  if (CONTROL_CHAR_EXCEPT_NEWLINE_REGEX.test(trimmed)) {
    throw validationError('Note content contains invalid control characters');
  }

  if (ACTIVE_SCRIPT_TAG_PATTERN.test(trimmed) || DANGEROUS_URI_OR_EVENT_PATTERN.test(trimmed)) {
    throw validationError('Learning notes are plain text only; active script or handler payloads are rejected');
  }

  return trimmed;
}

/**
 * Validate Cloudinary authenticated asset reference metadata and size/MIME limits for PDF or image resources.
 * Stores backend asset identifiers only (never permanent public download URLs).
 */
export function validateResourceFileReference(type, file) {
  if (type !== 'pdf' && type !== 'image') {
    throw validationError('File reference is only valid for pdf or image resources');
  }
  assertPlainObject(file, `${type} file descriptor`);

  assertOnlyAllowedKeys(
    file,
    [
      'storageProvider',
      'assetId',
      'publicId',
      'resourceType',
      'deliveryType',
      'format',
      'originalName',
      'mimeType',
      'sizeBytes',
    ],
    `${type} file descriptor`,
  );

  const storageProvider = file.storageProvider || 'cloudinary';
  if (storageProvider !== 'cloudinary') {
    throw validationError('File storageProvider must be cloudinary');
  }

  if (typeof file.assetId !== 'string' || !file.assetId.trim() || file.assetId.trim().length > 128) {
    throw validationError('Cloudinary assetId is required');
  }
  const assetId = file.assetId.trim();
  if (CONTROL_CHAR_ANY_REGEX.test(assetId)) {
    throw validationError('Invalid Cloudinary assetId');
  }

  if (typeof file.publicId !== 'string') {
    throw validationError('Cloudinary publicId is required');
  }
  const publicId = file.publicId.trim();
  if (
    publicId.length < 3 ||
    publicId.length > 300 ||
    publicId.startsWith('/') ||
    publicId.includes('..') ||
    publicId.includes('://') ||
    CONTROL_CHAR_ANY_REGEX.test(publicId)
  ) {
    throw validationError('Invalid private Cloudinary publicId');
  }

  if (typeof file.originalName !== 'string') {
    throw validationError('File originalName is required');
  }
  const originalName = file.originalName.trim();
  if (
    originalName.length < 1 ||
    originalName.length > 255 ||
    originalName.includes('/') ||
    originalName.includes('\\') ||
    CONTROL_CHAR_ANY_REGEX.test(originalName)
  ) {
    throw validationError('Invalid file originalName');
  }

  const deliveryType = file.deliveryType || 'authenticated';
  if (deliveryType !== 'authenticated') {
    throw validationError('Cloudinary deliveryType must be authenticated');
  }

  if (typeof file.mimeType !== 'string') {
    throw validationError('File mimeType is required');
  }

  const format = typeof file.format === 'string' ? file.format.trim().toLowerCase() : '';

  if (type === 'pdf') {
    if (!PDF_MIME_SET.has(file.mimeType)) {
      throw validationError('PDF resources require mimeType application/pdf');
    }
    if (file.resourceType && file.resourceType !== 'raw') {
      throw validationError('PDF resources must use Cloudinary resourceType raw');
    }
    if (format !== 'pdf') {
      throw validationError('PDF resources must have format pdf (ZIP archives are rejected)');
    }
    if (!Number.isInteger(file.sizeBytes) || file.sizeBytes < 1 || file.sizeBytes > PDF_MAX_BYTES) {
      throw validationError(`PDF file size must be between 1 byte and ${PDF_MAX_BYTES} bytes (10 MB Cloudinary Free limit)`);
    }
    return {
      storageProvider: 'cloudinary',
      assetId,
      publicId,
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: 'pdf',
      originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    };
  }

  if (!IMAGE_MIME_SET.has(file.mimeType)) {
    throw validationError('Image resources must use image/jpeg, image/png, or image/webp');
  }
  if (file.resourceType && file.resourceType !== 'image') {
    throw validationError('Image resources must use Cloudinary resourceType image');
  }
  const allowedImageFormatsByMime = {
    'image/jpeg': new Set(['jpg', 'jpeg']),
    'image/png': new Set(['png']),
    'image/webp': new Set(['webp']),
  };
  if (!allowedImageFormatsByMime[file.mimeType]?.has(format)) {
    throw validationError('Cloudinary image format must match mimeType (jpg/jpeg, png, or webp)');
  }
  if (!Number.isInteger(file.sizeBytes) || file.sizeBytes < 1 || file.sizeBytes > IMAGE_MAX_BYTES) {
    throw validationError(`Image file size must be between 1 byte and ${IMAGE_MAX_BYTES} bytes (5 MiB)`);
  }

  return {
    storageProvider: 'cloudinary',
    assetId,
    publicId,
    resourceType: 'image',
    deliveryType: 'authenticated',
    format,
    originalName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  };
}

/**
 * Inspect raw file magic bytes to verify uploaded buffer matches declared PDF/image type
 * and explicitly reject ZIP archives.
 */
export function validateFileMagicBytes(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return false;
  }

  // Explicitly reject ZIP / archive headers (`PK\x03\x04`, empty zip `PK\x05\x06`, spanned `PK\x07\x08`)
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07)) {
    return false;
  }

  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  return false;
}

/**
 * Validate complete normalized resource payload (common + type-specific fields).
 * Always initializes verifiedAt as null unless explicitly attached by future verification workflows;
 * parsing a YouTube URL alone never marks a video verified or embeddable.
 */
export function validateResourcePayload(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw validationError('Resource payload must be a JSON object');
  }

  const topicId = validateCanonicalTopicId(input.topicId);
  const type = validateResourceType(input.type);
  const title = validateResourceTitle(input.title);
  const description = validateResourceDescription(input.description);
  const language = validateResourceLanguage(input.language);

  if (typeof input.isFree !== 'boolean') {
    throw validationError('isFree must be an explicit boolean');
  }

  const published = input.published === undefined ? false : input.published;
  if (typeof published !== 'boolean') {
    throw validationError('published must be a boolean');
  }

  const sortOrder = validateSortOrder(input.sortOrder ?? 0);

  const base = {
    topicId,
    type,
    title,
    description,
    language,
    isFree: input.isFree,
    published,
    verifiedAt: null,
    sortOrder,
  };

  if (type === 'video') {
    if (!input.video || typeof input.video !== 'object' || Array.isArray(input.video)) {
      throw validationError('video object is required for video resources');
    }
    const parsedVideo = parseYouTubeUrl(input.video.originalUrl);
    return {
      ...base,
      video: {
        videoId: parsedVideo.videoId,
        originalUrl: parsedVideo.canonicalUrl,
        thumbnailUrl:
          typeof input.video.thumbnailUrl === 'string' && input.video.thumbnailUrl.trim()
            ? input.video.thumbnailUrl.trim()
            : null,
        channelName:
          typeof input.video.channelName === 'string' && input.video.channelName.trim()
            ? input.video.channelName.trim()
            : null,
        durationIso:
          typeof input.video.durationIso === 'string' && input.video.durationIso.trim()
            ? input.video.durationIso.trim()
            : null,
        durationSeconds:
          Number.isInteger(input.video.durationSeconds) && input.video.durationSeconds >= 0
            ? input.video.durationSeconds
            : null,
        embeddable: false,
        metadataFetchedAt: null,
      },
    };
  }

  if (type === 'note') {
    if (!input.note || typeof input.note !== 'object' || Array.isArray(input.note)) {
      throw validationError('note object is required for note resources');
    }
    return {
      ...base,
      note: {
        content: validatePlainTextNote(input.note.content),
      },
    };
  }

  if (type === 'link') {
    if (!input.link || typeof input.link !== 'object' || Array.isArray(input.link)) {
      throw validationError('link object is required for link resources');
    }
    const url = validateExternalLinkUrl(input.link.url);
    const providerName =
      typeof input.link.providerName === 'string' && input.link.providerName.trim()
        ? input.link.providerName.trim()
        : null;
    if (
      providerName &&
      (providerName.length > 120 ||
        ACTIVE_SCRIPT_TAG_PATTERN.test(providerName) ||
        DANGEROUS_URI_OR_EVENT_PATTERN.test(providerName))
    ) {
      throw validationError('providerName must be plain text up to 120 characters');
    }
    return {
      ...base,
      link: {
        url,
        providerName,
      },
    };
  }

  return {
    ...base,
    file: validateResourceFileReference(type, input.file),
  };
}

function validateProviderName(rawName) {
  if (rawName === undefined || rawName === null || rawName === '') {
    return null;
  }
  if (typeof rawName !== 'string') {
    throw validationError('providerName must be a string when provided');
  }
  const trimmed = rawName.trim();
  if (!trimmed) {
    return null;
  }
  if (
    trimmed.length > 120 ||
    CONTROL_CHAR_ANY_REGEX.test(trimmed) ||
    ACTIVE_SCRIPT_TAG_PATTERN.test(trimmed) ||
    DANGEROUS_URI_OR_EVENT_PATTERN.test(trimmed)
  ) {
    throw validationError('providerName must be plain text up to 120 characters');
  }
  return trimmed;
}

/**
 * Strictly validate admin POST /topics/:topicId/resources payloads for video, note, and link types.
 * Rejects unexpected fields, file types deferred to 07C, client-supplied verification/published states,
 * and client-submitted video metadata.
 */
export function validateAdminResourceCreateBody(rawTopicId, body) {
  const topicId = validateCanonicalTopicId(rawTopicId);
  assertPlainObject(body, 'request body');

  if (typeof body.type !== 'string' || !TYPE_SET.has(body.type)) {
    throw validationError('Resource type must be one of video, note, or link');
  }
  if (!WRITABLE_RESOURCE_TYPE_SET_07B.has(body.type)) {
    throw validationError('PDF and image resources must be uploaded using multipart/form-data');
  }

  const allowedTopKeys = ['type', 'title', 'description', 'language', 'isFree', 'sortOrder', body.type];
  assertOnlyAllowedKeys(body, allowedTopKeys, 'resource creation payload');

  const title = validateResourceTitle(body.title);
  const description = validateResourceDescription(body.description);
  const language = validateResourceLanguage(body.language);
  if (typeof body.isFree !== 'boolean') {
    throw validationError('isFree must be an explicit boolean');
  }
  const sortOrder = validateSortOrder(body.sortOrder ?? 0);

  const common = {
    topicId,
    type: body.type,
    title,
    description,
    language,
    isFree: body.isFree,
    published: false,
    verifiedAt: null,
    sortOrder,
  };

  if (body.type === 'video') {
    assertPlainObject(body.video, 'video');
    assertOnlyAllowedKeys(body.video, ['originalUrl'], 'video payload');
    const parsedVideo = parseYouTubeUrl(body.video.originalUrl);
    return {
      ...common,
      parsedVideo,
    };
  }

  if (body.type === 'note') {
    assertPlainObject(body.note, 'note');
    assertOnlyAllowedKeys(body.note, ['content'], 'note payload');
    return {
      ...common,
      note: {
        content: validatePlainTextNote(body.note.content),
      },
    };
  }

  assertPlainObject(body.link, 'link');
  assertOnlyAllowedKeys(body.link, ['url', 'providerName'], 'link payload');
  return {
    ...common,
    link: {
      url: validateExternalLinkUrl(body.link.url),
      providerName: validateProviderName(body.link.providerName),
    },
  };
}

/**
 * Strictly validate admin PATCH /resources/:id payloads for existing video, note, or link resources.
 * Keeps type and topicId immutable, rejects server-controlled fields, and distinguishes content/destination
 * mutations (which reset verifiedAt) from harmless sortOrder/published updates.
 */
export function validateAdminResourceUpdateBody(existingResource, body) {
  assertPlainObject(body, 'request body');

  if (!TYPE_SET.has(existingResource?.type)) {
    throw validationError('Unsupported existing resource type');
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw validationError('At least one editable field must be provided');
  }

  const allowedTopKeys = [
    'title',
    'description',
    'language',
    'isFree',
    'sortOrder',
    'published',
    'contentRevision',
    ...(WRITABLE_RESOURCE_TYPE_SET_07B.has(existingResource.type) ? [existingResource.type] : []),
  ];
  assertOnlyAllowedKeys(body, allowedTopKeys, 'resource update payload');

  const mutableKeys = keys.filter((k) => k !== 'contentRevision');
  if (mutableKeys.length === 0) {
    throw validationError('At least one editable field must be provided');
  }

  let expectedContentRevision = null;
  if (Object.hasOwn(body, 'contentRevision')) {
    if (!Number.isInteger(body.contentRevision) || body.contentRevision < 1) {
      throw validationError('contentRevision must be a positive integer');
    }
    expectedContentRevision = body.contentRevision;
  }

  const updates = {};
  let contentChanged = false;
  let destinationUrlChanged = false;
  let nextParsedVideo = null;

  if (Object.hasOwn(body, 'title')) {
    const nextTitle = validateResourceTitle(body.title);
    if (nextTitle !== existingResource.title) {
      contentChanged = true;
    }
    updates.title = nextTitle;
  }

  if (Object.hasOwn(body, 'description')) {
    const nextDescription = validateResourceDescription(body.description);
    if (nextDescription !== (existingResource.description ?? null)) {
      contentChanged = true;
    }
    updates.description = nextDescription;
  }

  if (Object.hasOwn(body, 'language')) {
    const nextLang = validateResourceLanguage(body.language);
    if (nextLang !== existingResource.language) {
      contentChanged = true;
    }
    updates.language = nextLang;
  }

  if (Object.hasOwn(body, 'isFree')) {
    if (typeof body.isFree !== 'boolean') {
      throw validationError('isFree must be an explicit boolean');
    }
    if (body.isFree !== existingResource.isFree) {
      contentChanged = true;
    }
    updates.isFree = body.isFree;
  }

  if (Object.hasOwn(body, 'sortOrder')) {
    updates.sortOrder = validateSortOrder(body.sortOrder);
  }

  if (Object.hasOwn(body, 'published')) {
    if (typeof body.published !== 'boolean') {
      throw validationError('published must be a boolean');
    }
    updates.published = body.published;
  }

  if (existingResource.type === 'video' && Object.hasOwn(body, 'video')) {
    assertPlainObject(body.video, 'video');
    assertOnlyAllowedKeys(body.video, ['originalUrl'], 'video update payload');
    nextParsedVideo = parseYouTubeUrl(body.video.originalUrl);
    if (
      nextParsedVideo.videoId !== existingResource.video?.videoId ||
      nextParsedVideo.canonicalUrl !== existingResource.video?.originalUrl
    ) {
      contentChanged = true;
      destinationUrlChanged = true;
    }
  } else if (existingResource.type === 'note' && Object.hasOwn(body, 'note')) {
    assertPlainObject(body.note, 'note');
    assertOnlyAllowedKeys(body.note, ['content'], 'note update payload');
    const nextContent = validatePlainTextNote(body.note.content);
    if (nextContent !== existingResource.note?.content) {
      contentChanged = true;
    }
    updates.note = { content: nextContent };
  } else if (existingResource.type === 'link' && Object.hasOwn(body, 'link')) {
    assertPlainObject(body.link, 'link');
    assertOnlyAllowedKeys(body.link, ['url', 'providerName'], 'link update payload');

    const nextUrl = Object.hasOwn(body.link, 'url')
      ? validateExternalLinkUrl(body.link.url)
      : existingResource.link?.url;
    const nextProvider = Object.hasOwn(body.link, 'providerName')
      ? validateProviderName(body.link.providerName)
      : existingResource.link?.providerName ?? null;

    if (!nextUrl) {
      throw validationError('External link url is required');
    }
    if (
      nextUrl !== existingResource.link?.url ||
      nextProvider !== (existingResource.link?.providerName ?? null)
    ) {
      contentChanged = true;
    }
    updates.link = { url: nextUrl, providerName: nextProvider };
  }

  return {
    updates,
    contentChanged,
    destinationUrlChanged,
    nextParsedVideo,
    expectedContentRevision,
  };
}

/**
 * Strictly validate POST /resources/:id/verify concurrency precondition payload.
 */
export function validateVerifyResourceBody(body) {
  assertPlainObject(body, 'request body');
  assertOnlyAllowedKeys(body, ['contentRevision'], 'verification payload');
  if (!Number.isInteger(body.contentRevision) || body.contentRevision < 1) {
    throw validationError('contentRevision must be a positive integer matching the reviewed version');
  }
  return { contentRevision: body.contentRevision };
}

/**
 * Strictly validate POST /videos/metadata preview payload.
 */
export function validateVideoPreviewBody(body) {
  assertPlainObject(body, 'request body');
  assertOnlyAllowedKeys(body, ['originalUrl'], 'video preview payload');
  return {
    parsedVideo: parseYouTubeUrl(body.originalUrl),
  };
}

const SAFE_EXTENSION_BY_MIME = Object.freeze({
  'application/pdf': new Set(['.pdf']),
  'image/jpeg': new Set(['.jpg', '.jpeg']),
  'image/png': new Set(['.png']),
  'image/webp': new Set(['.webp']),
});

const RESOURCE_TYPE_BY_MIME = Object.freeze({
  'application/pdf': 'pdf',
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
});

/**
 * Sanitize an uploaded filename and restrict to approved PDF, JPEG, PNG, or WebP extensions.
 */
export function sanitizeUploadedFilename(rawName) {
  if (typeof rawName !== 'string') {
    throw validationError('Uploaded filename is required');
  }
  const normalizedSeparators = rawName.replace(/\\/g, '/').trim();
  const base = normalizedSeparators.split('/').pop() || '';
  if (!base || base === '.' || base === '..' || base.includes('..') || CONTROL_CHAR_ANY_REGEX.test(base)) {
    throw validationError('Invalid uploaded filename');
  }

  const lastDot = base.lastIndexOf('.');
  if (lastDot <= 0) {
    throw validationError('Uploaded file must include a valid .pdf, .jpg, .jpeg, .png, or .webp extension');
  }

  const rawStem = base.slice(0, lastDot);
  const ext = base.slice(lastDot).toLowerCase();
  if (!['.pdf', '.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    throw validationError('Unsupported file extension; allowed types are PDF, JPEG, PNG, and WebP');
  }

  const cleanStem = rawStem
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 200);
  if (!cleanStem) {
    throw validationError('Invalid uploaded filename stem');
  }

  return {
    originalName: `${cleanStem}${ext}`,
    extension: ext,
  };
}

function hasDangerousBinaryHeader(buffer) {
  if (buffer.length < 4) return false;
  // ZIP (`PK`), Windows PE/EXE (`MZ`), ELF, Mach-O, Shebang (`#!`)
  if (buffer[0] === 0x50 && buffer[1] === 0x4b) return true;
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) return true;
  if (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) return true;
  if (buffer[0] === 0x23 && buffer[1] === 0x21) return true;

  const headText = buffer.subarray(0, Math.min(256, buffer.length)).toString('utf8').toLowerCase();
  if (headText.includes('<svg') || headText.includes('<script') || headText.includes('<!doctype html')) {
    return true;
  }
  return false;
}

/**
 * Validate uploaded multipart file size, MIME, extension, magic bytes, and structural integrity.
 * Security note: signature and structural checks do NOT guarantee malware-free file payloads.
 */
export function validateUploadedBinaryFile({ file, expectedType = null }) {
  if (!file || typeof file !== 'object' || !Buffer.isBuffer(file.buffer)) {
    throw validationError('A single uploaded file is required');
  }

  if (file.buffer.length === 0) {
    throw validationError('Uploaded file is empty');
  }

  const { originalName, extension } = sanitizeUploadedFilename(file.originalname);
  const mimeType = typeof file.mimetype === 'string' ? file.mimetype.trim().toLowerCase() : '';

  const resolvedType = RESOURCE_TYPE_BY_MIME[mimeType];
  if (!resolvedType) {
    throw validationError('Unsupported MIME type; only PDF, JPEG, PNG, and WebP files are allowed');
  }

  if (!SAFE_EXTENSION_BY_MIME[mimeType]?.has(extension)) {
    throw validationError('File extension does not match declared MIME type');
  }

  if (expectedType && resolvedType !== expectedType) {
    throw validationError(`Uploaded file does not match expected resource type "${expectedType}"`);
  }

  const sizeBytes = file.buffer.length;
  if (resolvedType === 'pdf' && sizeBytes > PDF_MAX_BYTES) {
    throw validationError(`PDF file exceeds the ${PDF_MAX_BYTES}-byte (10 MB Cloudinary Free) limit`);
  }
  if (resolvedType === 'image' && sizeBytes > IMAGE_MAX_BYTES) {
    throw validationError(`Image file exceeds the ${IMAGE_MAX_BYTES}-byte (5 MiB) limit`);
  }

  if (hasDangerousBinaryHeader(file.buffer) || !validateFileMagicBytes(file.buffer, mimeType)) {
    throw validationError('File content does not match an authentic PDF, JPEG, PNG, or WebP signature');
  }

  // Reasonable format integrity checks beyond leading magic bytes
  if (mimeType === 'application/pdf') {
    if (file.buffer.length < 24 || !file.buffer.includes('%%EOF')) {
      throw validationError('PDF file appears truncated or structurally incomplete (missing %%EOF)');
    }
  } else if (mimeType === 'image/png') {
    if (file.buffer.length < 24 || file.buffer.subarray(12, 16).toString('ascii') !== 'IHDR') {
      throw validationError('PNG file header is structurally incomplete (missing IHDR)');
    }
  } else if (mimeType === 'image/jpeg') {
    if (file.buffer.length < 16 || file.buffer[3] < 0xc0) {
      throw validationError('JPEG file header is structurally incomplete');
    }
  } else if (mimeType === 'image/webp') {
    if (file.buffer.length < 20) {
      throw validationError('WebP file header is structurally incomplete');
    }
  }

  return {
    type: resolvedType,
    buffer: file.buffer,
    originalName,
    mimeType,
    sizeBytes,
  };
}

function parseMultipartBooleanField(rawValue, fieldName) {
  if (typeof rawValue === 'boolean') return rawValue;
  if (rawValue === 'true') return true;
  if (rawValue === 'false') return false;
  throw validationError(`${fieldName} must be "true" or "false"`);
}

function parseMultipartSortOrder(rawValue) {
  if (rawValue === undefined || rawValue === '') return 0;
  if (Number.isInteger(rawValue)) return validateSortOrder(rawValue);
  if (typeof rawValue === 'string' && /^\d+$/.test(rawValue.trim())) {
    return validateSortOrder(Number.parseInt(rawValue.trim(), 10));
  }
  throw validationError('sortOrder must be an integer between 0 and 10000');
}

/**
 * Strictly validate multipart POST /topics/:topicId/resources text + file payload for pdf/image.
 */
export function validateMultipartResourceCreate(rawTopicId, body, uploadedFile) {
  const topicId = validateCanonicalTopicId(rawTopicId);
  assertPlainObject(body, 'multipart form fields');

  const allowedKeys = ['type', 'title', 'description', 'language', 'isFree', 'sortOrder'];
  assertOnlyAllowedKeys(body, allowedKeys, 'multipart resource creation payload');

  const type = typeof body.type === 'string' ? body.type.trim() : '';
  if (type !== 'pdf' && type !== 'image') {
    throw validationError('Multipart upload resource type must be "pdf" or "image"');
  }

  const title = validateResourceTitle(body.title);
  const description = validateResourceDescription(body.description);
  const language = validateResourceLanguage(body.language);
  const isFree = parseMultipartBooleanField(body.isFree, 'isFree');
  const sortOrder = parseMultipartSortOrder(body.sortOrder);

  const file = validateUploadedBinaryFile({ file: uploadedFile, expectedType: type });

  return {
    topicId,
    type,
    title,
    description,
    language,
    isFree,
    published: false,
    verifiedAt: null,
    sortOrder,
    file,
  };
}

/**
 * Strictly validate PUT /resources/:id/file replacement payload & REQUIRED contentRevision precondition.
 */
export function validateMultipartFileReplace(existingResource, body, uploadedFile) {
  if (!existingResource || (existingResource.type !== 'pdf' && existingResource.type !== 'image')) {
    throw validationError('Binary file replacement applies only to pdf and image resources');
  }

  const safeBody = body && typeof body === 'object' ? body : {};
  assertPlainObject(safeBody, 'multipart form fields');
  assertOnlyAllowedKeys(safeBody, ['contentRevision'], 'file replacement payload');

  let expectedContentRevision = null;
  if (Object.hasOwn(safeBody, 'contentRevision')) {
    const rawRev = safeBody.contentRevision;
    if (Number.isInteger(rawRev) && rawRev >= 1) {
      expectedContentRevision = rawRev;
    } else if (typeof rawRev === 'string' && /^\d+$/.test(rawRev.trim())) {
      const parsed = Number.parseInt(rawRev.trim(), 10);
      if (parsed >= 1) expectedContentRevision = parsed;
    }
  }
  if (expectedContentRevision === null) {
    throw validationError('contentRevision is required and must be a positive integer');
  }

  const file = validateUploadedBinaryFile({
    file: uploadedFile,
    expectedType: existingResource.type,
  });

  return {
    expectedContentRevision,
    file,
  };
}

/**
 * Parse and validate an optional positive integer contentRevision from query or body (e.g. DELETE).
 */
export function parseOptionalContentRevision(rawValue) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return null;
  }
  if (Number.isInteger(rawValue) && rawValue >= 1) {
    return rawValue;
  }
  if (typeof rawValue === 'string' && /^\d+$/.test(rawValue.trim())) {
    const parsed = Number.parseInt(rawValue.trim(), 10);
    if (parsed >= 1) {
      return parsed;
    }
  }
  throw validationError('contentRevision must be a positive integer when provided');
}
