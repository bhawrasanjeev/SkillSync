/**
 * Express route handlers for student career discovery endpoints.
 */
export function createDiscoveryController({ discoveryService }) {
  return {
    async listCategories(_req, res, next) {
      try {
        const data = await discoveryService.listEligibleCategories();
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async listCategoryCareers(req, res, next) {
      try {
        const data = await discoveryService.listEligibleCareersByCategorySlug(req.params.slug);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async getCareerOverview(req, res, next) {
      try {
        const data = await discoveryService.getEligibleCareerBySlug(req.params.slug);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },
  };
}
