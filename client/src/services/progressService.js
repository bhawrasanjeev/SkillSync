import { apiDelete, apiGet, apiPut } from './apiClient.js';

/**
 * Fetch an eligible career roadmap with student completion status and Continue Learning target.
 */
export async function getCareerRoadmap(careerSlug, { signal } = {}) {
  return apiGet(`/careers/${encodeURIComponent(careerSlug)}/roadmap`, { signal });
}

/**
 * Mark a canonical topic manually completed across all eligible enrolled roadmaps.
 */
export async function markTopicCompleted(topicId) {
  return apiPut(`/me/progress/${encodeURIComponent(topicId)}`);
}

/**
 * Remove a canonical topic completion record (204 No Content).
 */
export async function unmarkTopicCompleted(topicId) {
  return apiDelete(`/me/progress/${encodeURIComponent(topicId)}`);
}
