/**
 * Express route handlers for admin resource CRUD, binary file replacement, verification, and YouTube preview.
 */
export function createAdminResourceController({ adminResourceService }) {
  return {
    async previewVideoMetadata(req, res, next) {
      try {
        const data = await adminResourceService.previewVideoMetadata(req.body);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async createResource(req, res, next) {
      try {
        const data = await adminResourceService.createResource(
          req.params.topicId,
          req.body,
          req.file || null,
        );
        res.status(201).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async replaceResourceFile(req, res, next) {
      try {
        const data = await adminResourceService.replaceResourceFile(
          req.params.id,
          req.body,
          req.file || null,
        );
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async updateResource(req, res, next) {
      try {
        const data = await adminResourceService.updateResource(req.params.id, req.body);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async verifyResource(req, res, next) {
      try {
        const data = await adminResourceService.verifyResource(req.params.id, req.body);
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async deleteResource(req, res, next) {
      try {
        const expectedContentRevision =
          req.query?.contentRevision !== undefined
            ? req.query.contentRevision
            : req.body?.contentRevision;
        await adminResourceService.deleteResource(req.params.id, expectedContentRevision);
        res.status(204).end();
      } catch (err) {
        next(err);
      }
    },
  };
}
