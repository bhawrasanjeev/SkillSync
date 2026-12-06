/**
 * Express handlers for manual canonical topic progress mutations.
 */
export function createProgressController({ progressService }) {
  return {
    async markComplete(req, res, next) {
      try {
        const data = await progressService.markTopicCompleted({
          userId: req.user.id,
          topicId: req.params.topicId,
        });
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },

    async unmarkComplete(req, res, next) {
      try {
        await progressService.unmarkTopicCompleted({
          userId: req.user.id,
          topicId: req.params.topicId,
        });
        res.status(204).end();
      } catch (err) {
        next(err);
      }
    },
  };
}
