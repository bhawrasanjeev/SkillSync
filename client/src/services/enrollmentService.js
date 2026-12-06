import { apiDelete, apiGet, apiPut } from './apiClient.js';

/**
 * Fetch the authenticated student's active career enrollments.
 */
export async function getMyEnrollments({ signal } = {}) {
  return apiGet('/me/enrollments', { signal });
}

/**
 * Enroll or re-enroll the authenticated student in a career path by careerId.
 */
export async function enrollInCareer(careerId) {
  return apiPut(`/me/enrollments/${encodeURIComponent(careerId)}`);
}

/**
 * Deactivate (unenroll) the authenticated student from a career path by careerId.
 */
export async function unenrollFromCareer(careerId) {
  return apiDelete(`/me/enrollments/${encodeURIComponent(careerId)}`);
}
