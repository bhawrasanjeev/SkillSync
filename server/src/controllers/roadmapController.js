/**
 * Express handler for authenticated student career roadmap endpoint.
 */
export function createRoadmapController({ roadmapService }) {
  return {
    async getByCareerSlug(req, res, next) {
      try {
        const data = await roadmapService.getStudentRoadmap({
          careerSlug: req.params.slug,
          userId: req.user.id,
        });
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },
  };
}
