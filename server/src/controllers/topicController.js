/**
 * Express route handler for authenticated student canonical topic reads.
 */
export function createTopicController({ topicService }) {
  return {
    async getByTopicId(req, res, next) {
      try {
        const data = await topicService.getStudentTopic({
          topicId: req.params.topicId,
          careerSlug: req.query?.career,
          userId: req.user.id,
        });
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },
  };
}
