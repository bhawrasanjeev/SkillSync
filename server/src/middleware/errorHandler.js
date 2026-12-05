/**
 * Application error with explicit HTTP status and machine-readable code.
 */
export class AppError extends Error {
  constructor(statusCode, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Handle unmatched /api/v1 routes using the standardized error envelope.
 */
export function notFoundHandler(_req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', 'API route not found'));
}

/**
 * Centralized JSON error formatter that avoids leaking internal details.
 */
export function errorHandler(err, req, res, _next) {
  const statusCode =
    err instanceof AppError && Number.isInteger(err.statusCode)
      ? err.statusCode
      : err?.type === 'entity.parse.failed'
        ? 400
        : 500;

  const code =
    err instanceof AppError
      ? err.code
      : statusCode === 400
        ? 'INVALID_JSON'
        : 'INTERNAL_ERROR';

  const message =
    statusCode >= 500
      ? 'An unexpected server error occurred'
      : err?.message || 'Request failed';

  const errorBody = {
    code,
    message,
    requestId: req.requestId,
  };

  if (err instanceof AppError && err.details) {
    errorBody.details = err.details;
  }

  res.status(statusCode).json({ error: errorBody });
}
