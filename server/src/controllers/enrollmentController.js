/**
 * Express handlers for authenticated student enrollment endpoints.
 */
export function createEnrollmentController({ enrollmentService }) {
  return {
    async listMine(req, res, next) {
      try {
        const data = await enrollmentService.listStudentEnrollments(req.user.id);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async enroll(req, res, next) {
      try {
        const data = await enrollmentService.enrollStudentInCareer({
          userId: req.user.id,
          careerId: req.params.careerId,
          body: req.body,
        });
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async unenroll(req, res, next) {
      try {
        await enrollmentService.unenrollStudentFromCareer({
          userId: req.user.id,
          careerId: req.params.careerId,
        });
        res.status(204).end();
      } catch (err) {
        next(err);
      }
    },
  };
}
