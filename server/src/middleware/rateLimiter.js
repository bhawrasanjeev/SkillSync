import rateLimit from 'express-rate-limit';
import { normalizeEmail } from '../validators/authValidator.js';

function normalizeIp(ip) {
  if (typeof ip !== 'string' || !ip) {
    return '127.0.0.1';
  }
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

/**
 * Create rate limiters keyed by both IP and normalized account identifier.
 */
export function createAuthRateLimiters({
  windowMs = 15 * 60 * 1000,
  maxPerAccountAndIp = 10,
  maxPerIp = 30,
} = {}) {
  const sendRateLimitError = (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
        requestId: req.requestId,
      },
    });
  };

  const accountAndIpLimiter = rateLimit({
    windowMs,
    limit: maxPerAccountAndIp,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const ipKey = normalizeIp(req.ip);
      const emailKey = normalizeEmail(req.body?.email) || 'anonymous';
      return `${ipKey}:${emailKey}`;
    },
    handler: sendRateLimitError,
  });

  const ipLimiter = rateLimit({
    windowMs,
    limit: maxPerIp,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => normalizeIp(req.ip),
    handler: sendRateLimitError,
  });

  return [ipLimiter, accountAndIpLimiter];
}
