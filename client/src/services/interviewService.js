import { apiGet, apiPost } from './apiClient.js';

/**
 * Fetch published Q&A items, pre-submission MCQ items, and aggregate `quizRevision`
 * for an eligible career path.
 */
export async function getCareerInterview(careerSlug, { signal } = {}) {
  return apiGet(`/careers/${encodeURIComponent(careerSlug)}/interview`, { signal });
}

/**
 * Submit completed MCQ answers alongside the loaded `quizRevision` for stateless server-side grading.
 */
export async function gradeCareerQuiz(careerSlug, { quizRevision, answers }) {
  return apiPost(`/careers/${encodeURIComponent(careerSlug)}/interview/grade`, {
    quizRevision,
    answers,
  });
}
