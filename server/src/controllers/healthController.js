/**
 * Create the health check controller with injected DB health probe.
 */
export function createHealthController(checkDbHealth) {
  return async function getHealth(req, res) {
    const dbStatus = await checkDbHealth();

    if (!dbStatus?.ok) {
      return res.status(503).json({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Service temporarily unavailable',
          requestId: req.requestId,
        },
      });
    }

    return res.status(200).json({
      data: {
        status: 'ok',
        database: 'connected',
        requestId: req.requestId,
      },
    });
  };
}
