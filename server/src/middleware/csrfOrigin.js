import { AppError } from './errorHandler.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }
  try {
    return new URL(value.trim()).origin;
  } catch {
    return null;
  }
}

/**
 * Enforce strict Origin and Referer checks on state-changing requests.
 */
export function createCsrfOriginMiddleware(config) {
  const allowedOrigin = new URL(config.clientOrigin).origin;

  return function csrfOriginMiddleware(req, _res, next) {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      return next();
    }

    const originHeader = req.get('origin');
    const refererHeader = req.get('referer');

    if (originHeader !== undefined) {
      const parsedOrigin = extractOrigin(originHeader);
      if (parsedOrigin !== allowedOrigin) {
        return next(new AppError(403, 'CSRF_FORBIDDEN', 'Cross-origin request rejected'));
      }
      if (refererHeader !== undefined) {
        const parsedReferer = extractOrigin(refererHeader);
        if (parsedReferer !== allowedOrigin) {
          return next(new AppError(403, 'CSRF_FORBIDDEN', 'Cross-origin request rejected'));
        }
      }
      return next();
    }

    if (refererHeader !== undefined) {
      const parsedReferer = extractOrigin(refererHeader);
      if (parsedReferer !== allowedOrigin) {
        return next(new AppError(403, 'CSRF_FORBIDDEN', 'Cross-origin request rejected'));
      }
      return next();
    }

    return next(new AppError(403, 'CSRF_FORBIDDEN', 'Missing Origin or Referer header'));
  };
}
