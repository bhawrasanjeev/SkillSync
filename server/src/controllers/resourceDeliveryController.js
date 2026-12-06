/**
 * Express route handler for streaming authenticated PDF and image resource files securely.
 */
export function createResourceDeliveryController({ resourceDeliveryService }) {
  return {
    async getResourceFile(req, res, next) {
      try {
        const result = await resourceDeliveryService.getAuthorizedResourceFile({
          rawResourceId: req.params.id,
          user: req.user,
        });

        res.setHeader('Content-Type', result.contentType);
        res.setHeader('Content-Disposition', result.contentDisposition);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'");
        res.status(200).send(result.buffer);
      } catch (err) {
        next(err);
      }
    },
  };
}
