import { Router } from 'express';
import { createStudentInterviewController } from '../controllers/studentInterviewController.js';
import { requireRole } from '../middleware/authorize.js';

function noStoreInterviewResponses(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * Router for student-facing career interview preparation and stateless MCQ grading endpoints.
 */
export function createInterviewRouter({
  studentInterviewService,
  authenticateSession,
  interviewGradeRateLimiter = null,
}) {
  const router = Router();
  const controller = createStudentInterviewController({ studentInterviewService });
  const studentGuard = [noStoreInterviewResponses, authenticateSession, requireRole('student')];
  const gradeLimiters = interviewGradeRateLimiter ? [interviewGradeRateLimiter] : [];

  router.get('/careers/:slug/interview', ...studentGuard, controller.getCareerInterview);
  router.post(
    '/careers/:slug/interview/grade',
    ...studentGuard,
    ...gradeLimiters,
    controller.gradeCareerQuiz,
  );

  return router;
}
