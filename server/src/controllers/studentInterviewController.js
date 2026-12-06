/**
 * Express handlers for authenticated student career interview viewing and stateless MCQ grading.
 */
export function createStudentInterviewController({ studentInterviewService }) {
  return {
    async getCareerInterview(req, res, next) {
      try {
        const data = await studentInterviewService.getCareerInterview(req.params.slug);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async gradeCareerQuiz(req, res, next) {
      try {
        const data = await studentInterviewService.gradeCareerQuiz(req.params.slug, req.body);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },
  };
}
