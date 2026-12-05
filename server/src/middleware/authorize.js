import { AppError } from './errorHandler.js';

/**
 * Enforce role-based authorization after authenticateSession has populated req.user.
 */
export function requireRole(...allowedRoles) {
  const allowedSet = new Set(allowedRoles);

  return function authorizeRole(req, _res, next) {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    }

    if (!allowedSet.has(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
    }

    return next();
  };
}
