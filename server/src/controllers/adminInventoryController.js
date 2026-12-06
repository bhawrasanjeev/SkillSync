/**
 * Express route handlers for read-only admin catalog, roadmap version, and topic resource inventory APIs.
 */
export function createAdminInventoryController({ adminInventoryService }) {
  return {
    async listCategories(_req, res, next) {
      try {
        const data = await adminInventoryService.listCategories();
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async listCareers(_req, res, next) {
      try {
        const data = await adminInventoryService.listCareers();
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async listTopics(_req, res, next) {
      try {
        const data = await adminInventoryService.listTopics();
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async listTopicResources(req, res, next) {
      try {
        const data = await adminInventoryService.listTopicResources(req.params.topicId);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },
  };
}
