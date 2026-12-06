import { apiGet } from './apiClient.js';

/**
 * Fetch student-eligible canonical topic details, career context, shared progress permission,
 * ordered curated resources, and previous/next roadmap navigation.
 */
export async function getTopicLearning(topicId, { careerSlug = '', signal } = {}) {
  const query = careerSlug ? `?career=${encodeURIComponent(careerSlug)}` : '';
  return apiGet(`/topics/${encodeURIComponent(topicId)}${query}`, { signal });
}
