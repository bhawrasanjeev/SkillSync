export const PDF_MAX_BYTES = 10_000_000;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export const ALLOWED_RESOURCE_TYPES = ['video', 'note', 'link', 'pdf', 'image'];

export const RESOURCE_TYPE_LABELS = Object.freeze({
  video: 'Video',
  note: 'Note',
  link: 'Link',
  pdf: 'PDF',
  image: 'Image',
});

export const DIAGNOSTIC_LABELS = Object.freeze({
  MISSING_PUBLICATION_POINTER: 'No published roadmap version assigned',
  MISSING_ROADMAP_REFERENCE: 'Published pointer references missing roadmap',
  INVALID_ROADMAP_REFERENCE: 'Published pointer belongs to another career',
  UNREVIEWED_ROADMAP: 'Roadmap version has not been reviewed',
  MISSING_REQUIRED_TOPICS: 'Roadmap references missing canonical topics',
  INVALID_ROADMAP_GRAPH: 'Roadmap dependency graph failed validation',
  INSUFFICIENT_RESOURCE_COVERAGE: 'Required topics lack verified free published resources',
  EXPIRED_VIDEO_METADATA: 'Video metadata expired and requires maintenance refresh',
});

const EXTENSION_REGEX = /\.[a-z0-9]+$/i;
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Format byte counts clearly for upload selection feedback and stored file metadata.
 */
export function formatByteSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Format duration seconds from YouTube metadata cleanly.
 */
export function formatVideoDuration(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return 'Duration unavailable';
  }
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

/**
 * Format canonical topic estimated minutes cleanly.
 */
export function formatTopicDuration(minutes) {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return 'Estimate unavailable';
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${minutes} min (~${hours} hr${hours === 1 ? '' : 's'})`;
}

/**
 * Format ISO timestamp strings safely for admin audit tables.
 */
export function formatAdminTimestamp(value) {
  if (!value) {
    return 'Not yet verified';
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown date';
  }
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Perform client-side pre-validation of uploaded PDF/image files before hitting backend enforcement.
 */
export function validateClientSelectedFile(file, resourceType) {
  if (!file) {
    return 'Please choose a file to upload.';
  }

  const fileName = String(file.name || '').toLowerCase();
  const extMatch = fileName.match(EXTENSION_REGEX);
  const ext = extMatch ? extMatch[0] : '';
  const mimeType = String(file.type || '').toLowerCase();

  if (file.size <= 0) {
    return 'Selected file is empty.';
  }

  if (resourceType === 'pdf') {
    if (ext !== '.pdf' || (mimeType && mimeType !== 'application/pdf')) {
      return 'Only PDF documents (.pdf, application/pdf) are accepted for PDF resources.';
    }
    if (file.size > PDF_MAX_BYTES) {
      return `PDF exceeds the ${formatByteSize(PDF_MAX_BYTES)} (10,000,000-byte) maximum limit.`;
    }
    return null;
  }

  if (resourceType === 'image') {
    if (!IMAGE_EXTENSIONS.has(ext) || (mimeType && !IMAGE_MIMES.has(mimeType))) {
      return 'Only JPEG, PNG, and WebP images (.jpg, .jpeg, .png, .webp) are accepted.';
    }
    if (file.size > IMAGE_MAX_BYTES) {
      return 'Image exceeds the 5 MiB (5,242,880-byte) maximum limit.';
    }
    return null;
  }

  return 'Unsupported binary upload type.';
}

/**
 * Check whether an error code represents an optimistic concurrency conflict.
 */
export function isRevisionConflictError(err) {
  return (
    err?.status === 409 &&
    (err?.code === 'REVISION_CONFLICT' || err?.code === 'STALE_VERIFICATION_REVISION')
  );
}

export const INTERVIEW_BOUNDS = Object.freeze({
  QUESTION_MIN: 5,
  QUESTION_MAX: 1000,
  OPTION_MIN: 1,
  OPTION_MAX: 300,
  OPTIONS_MIN: 2,
  OPTIONS_MAX: 6,
  ANSWER_MIN: 5,
  ANSWER_MAX: 4000,
  EXPLANATION_MAX: 2000,
  SORT_ORDER_MIN: 0,
  SORT_ORDER_MAX: 10000,
});

export const INTERVIEW_KIND_LABELS = Object.freeze({
  mcq: 'MCQ',
  qa: 'Study Q&A',
});

const INTERVIEW_ACTIVE_TAG_REGEX = /<\s*\/?\s*(?:script|iframe|object|embed|style|svg)\b/i;
const INTERVIEW_DANGEROUS_URI_OR_EVENT_REGEX =
  /(?:\bjavascript\s*:|\bvbscript\s*:|\bdata\s*:text\/html|\bon[a-z]+\s*=)/i;

/**
 * Check whether plain-text interview input avoids executable script/HTML payloads while preserving code snippets.
 */
export function hasUnsafeInterviewMarkup(value) {
  if (typeof value !== 'string') {
    return false;
  }
  return INTERVIEW_ACTIVE_TAG_REGEX.test(value) || INTERVIEW_DANGEROUS_URI_OR_EVENT_REGEX.test(value);
}
