import { apiGet } from './apiClient.js';

/**
 * Fetch student-eligible career categories from the authenticated discovery API.
 */
export async function getCategories({ signal } = {}) {
  return apiGet('/categories', { signal });
}

/**
 * Fetch eligible career roles inside a specific category slug.
 */
export async function getCategoryCareers(slug, { signal } = {}) {
  return apiGet(`/categories/${encodeURIComponent(slug)}/careers`, { signal });
}

/**
 * Fetch full overview, derived effort estimate, and beginner onboarding for an eligible career.
 */
export async function getCareerOverview(slug, { signal } = {}) {
  return apiGet(`/careers/${encodeURIComponent(slug)}`, { signal });
}
