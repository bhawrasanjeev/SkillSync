import { AppError } from './errorHandler.js';
import { toPublicUser } from '../models/userModel.js';
import {
  ADMIN_INACTIVITY_TIMEOUT_MS,
  buildSessionCookieOptions,
  hashSessionToken,
} from '../utils/sessionToken.js';

/**
 * Create reusable session authentication middleware supporting role authorization in 04C.
 */
export function createAuthenticateMiddleware({
  userRepo,
  config,
  getNow = () => new Date(),
  adminInactivityMs = ADMIN_INACTIVITY_TIMEOUT_MS,
}) {
  return async function authenticateSession(req, res, next) {
    try {
      const rawToken = req.cookies?.[config.sessionCookieName];
      if (typeof rawToken !== 'string' || !rawToken) {
        return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      }

      const tokenDigest = hashSessionToken(rawToken);
      const result = await userRepo.findAndRefreshSession({
        tokenDigest,
        now: getNow(),
        adminInactivityMs,
      });

      if (!result || result.status !== 'valid') {
        res.clearCookie(config.sessionCookieName, buildSessionCookieOptions(config));
        return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      }

      req.user = toPublicUser(result.user);
      req.sessionId = result.sessionId;
      req.sessionDigest = tokenDigest;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
