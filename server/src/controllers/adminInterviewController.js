/**
 * Express handlers for admin career-level interview item inventory and CRUD endpoints.
 */
export function createAdminInterviewController({ adminInterviewService }) {
  return {
    async listCareerInterview(req, res, next) {
      try {
        const data = await adminInterviewService.listCareerInterview(req.params.careerId);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async createInterviewItem(req, res, next) {
      try {
        const data = await adminInterviewService.createInterviewItem(
          req.params.careerId,
          req.body,
        );
        res.status(201).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async updateInterviewItem(req, res, next) {
      try {
        const data = await adminInterviewService.updateInterviewItem(req.params.id, req.body);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async deleteInterviewItem(req, res, next) {
      try {
        const rawContentRevision =
          req.query?.contentRevision !== undefined
            ? req.query.contentRevision
            : req.body?.contentRevision;
        await adminInterviewService.deleteInterviewItem(req.params.id, rawContentRevision);
        res.status(204).end();
      } catch (err) {
        next(err);
      }
    },
  };
}
