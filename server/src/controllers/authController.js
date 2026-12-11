import {
  validateGoogleAuthBody,
  validateLoginBody,
  validateSignupBody,
} from '../validators/authValidator.js';
import { buildSessionCookieOptions } from '../utils/sessionToken.js';

/**
 * Create Express route handlers for signup, login, logout, and current user session.
 */
export function createAuthController({ authService, config }) {
  return {
    async signup(req, res) {
      const input = validateSignupBody(req.body);
      const { user, rawToken, ttlMs } = await authService.signup(input);

      res.cookie(
        config.sessionCookieName,
        rawToken,
        buildSessionCookieOptions(config, ttlMs),
      );

      res.status(201).json({ data: { user } });
    },

    async login(req, res) {
      const input = validateLoginBody(req.body);
      const { user, rawToken, ttlMs } = await authService.login(input);

      res.cookie(
        config.sessionCookieName,
        rawToken,
        buildSessionCookieOptions(config, ttlMs),
      );

      res.status(200).json({ data: { user } });
    },

    async google(req, res) {
      const input = validateGoogleAuthBody(req.body);
      const { user, rawToken, ttlMs } = await authService.authenticateWithGoogle(input);

      res.cookie(
        config.sessionCookieName,
        rawToken,
        buildSessionCookieOptions(config, ttlMs),
      );

      res.status(200).json({ data: { user } });
    },

    async logout(req, res) {
      const rawToken = req.cookies?.[config.sessionCookieName];
      await authService.logout(rawToken);

      res.clearCookie(config.sessionCookieName, buildSessionCookieOptions(config));
      res.status(204).end();
    },

    async me(req, res) {
      res.status(200).json({ data: { user: req.user } });
    },
  };
}
