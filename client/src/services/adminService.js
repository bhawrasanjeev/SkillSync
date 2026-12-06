import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  ApiError,
} from './apiClient.js';

/**
 * Fetch read-only admin category inventory (including unpublished counts).
 */
export async function getAdminCategories({ signal } = {}) {
  return apiGet('/admin/categories', { signal });
}

/**
 * Fetch read-only admin career inventory with roadmap versions and eligibility diagnostics.
 */
export async function getAdminCareers({ signal } = {}) {
  return apiGet('/admin/careers', { signal });
}

/**
 * Fetch canonical topic inventory with distinct career reuse counts and resource summaries.
 */
export async function getAdminTopics({ signal } = {}) {
  return apiGet('/admin/topics', { signal });
}

/**
 * Fetch full resource workspace details and reuse warnings for a canonical topic.
 */
export async function getAdminTopicResources(topicId, { signal } = {}) {
  return apiGet(`/admin/topics/${encodeURIComponent(topicId)}/resources`, { signal });
}

/**
 * Request server-side YouTube Data API v3 metadata preview without persisting to database.
 */
export async function previewAdminVideoMetadata(originalUrl) {
  return apiPost('/admin/videos/metadata', { originalUrl });
}

/**
 * Create a resource under a canonical topic (JSON for video/note/link or FormData for pdf/image).
 */
export async function createAdminResource(topicId, payload) {
  return apiPost(`/admin/topics/${encodeURIComponent(topicId)}/resources`, payload);
}

/**
 * Update resource metadata, content, or publication flag with optimistic revision protection.
 */
export async function updateAdminResource(resourceId, payload) {
  return apiPatch(`/admin/resources/${encodeURIComponent(resourceId)}`, payload);
}

/**
 * Replace an existing PDF or image file via multipart/form-data with mandatory contentRevision.
 */
export async function replaceAdminResourceFile(resourceId, { file, contentRevision }) {
  const formData = new FormData();
  formData.append('contentRevision', String(contentRevision));
  formData.append('file', file);
  return apiPut(`/admin/resources/${encodeURIComponent(resourceId)}/file`, formData);
}

/**
 * Explicitly mark a resource revision verified after administrator inspection.
 */
export async function verifyAdminResource(resourceId, { contentRevision }) {
  return apiPost(`/admin/resources/${encodeURIComponent(resourceId)}/verify`, {
    contentRevision,
  });
}

/**
 * Permanently delete a resource and any backing Cloudinary asset with optimistic revision locking.
 */
export async function deleteAdminResource(resourceId, { contentRevision } = {}) {
  const query =
    contentRevision !== undefined && contentRevision !== null
      ? `?contentRevision=${encodeURIComponent(String(contentRevision))}`
      : '';
  return apiDelete(`/admin/resources/${encodeURIComponent(resourceId)}${query}`);
}

/**
 * Build the backend-authorized streaming URL for PDF/image previews and downloads.
 */
export function getAuthorizedResourceFileUrl(resourceId, contentRevision = 1) {
  return `/api/v1/resources/${encodeURIComponent(resourceId)}/file?rev=${encodeURIComponent(
    String(contentRevision || 1),
  )}`;
}

/**
 * Retrieve an authorized PDF or image file as a binary Blob for safe download/inspection feedback.
 */
export async function downloadAuthorizedResourceFile(resourceId, { signal } = {}) {
  let response;
  try {
    response = await fetch(`/api/v1/resources/${encodeURIComponent(resourceId)}/file`, {
      method: 'GET',
      credentials: 'include',
      signal,
    });
  } catch (networkError) {
    if (networkError?.name === 'AbortError') {
      throw networkError;
    }
    throw new ApiError('Unable to download resource file. Check your connection.', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  if (!response.ok) {
    let payload = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
    }
    const apiErr = payload?.error;
    throw new ApiError(
      apiErr?.message || `Unable to retrieve resource file (${response.status}).`,
      {
        status: response.status,
        code: apiErr?.code || 'HTTP_ERROR',
      },
    );
  }

  return response.blob();
}

/**
 * Fetch career-level interview items, summary counts, and active quizRevision for a career.
 */
export async function getAdminCareerInterview(careerId, { signal } = {}) {
  return apiGet(`/admin/careers/${encodeURIComponent(careerId)}/interview`, { signal });
}

/**
 * Create a new draft MCQ or Q&A interview item under the target career.
 */
export async function createAdminInterviewItem(careerId, payload) {
  return apiPost(`/admin/careers/${encodeURIComponent(careerId)}/interview`, payload);
}

/**
 * Update an interview item or toggle publication state with optimistic contentRevision locking.
 */
export async function updateAdminInterviewItem(itemId, payload) {
  return apiPatch(`/admin/interview/${encodeURIComponent(itemId)}`, payload);
}

/**
 * Permanently delete an interview item with mandatory optimistic contentRevision check.
 */
export async function deleteAdminInterviewItem(itemId, { contentRevision } = {}) {
  const query =
    contentRevision !== undefined && contentRevision !== null
      ? `?contentRevision=${encodeURIComponent(String(contentRevision))}`
      : '';
  return apiDelete(`/admin/interview/${encodeURIComponent(itemId)}${query}`);
}
