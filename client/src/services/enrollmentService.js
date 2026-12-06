import { apiDelete, apiGet, apiPut } from './apiClient.js';

/**
 * Fetch the authenticated student's active career enrollment (at most 1 active career track).
 */
export async function getMyEnrollments({ signal } = {}) {
  return apiGet('/me/enrollments', { signal });
}

/**
 * Enroll or re-enroll the authenticated student in a career path by careerId.
 * Pass replaceExisting=true after student confirmation to switch from an existing active career.
 */
export async function enrollInCareer(careerId, { replaceExisting = false } = {}) {
  return apiPut(
    `/me/enrollments/${encodeURIComponent(careerId)}`,
    replaceExisting ? { replaceExisting: true } : undefined,
  );
}

/**
 * Deactivate (unenroll) the authenticated student from a career path by careerId.
 */
export async function unenrollFromCareer(careerId) {
  return apiDelete(`/me/enrollments/${encodeURIComponent(careerId)}`);
}
