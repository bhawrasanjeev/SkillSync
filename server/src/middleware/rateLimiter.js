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

/**
 * Create bounded rate limiter for YouTube Data API v3 metadata preview calls.
 */
export function createYouTubePreviewRateLimiter({
  windowMs = 60 * 1000,
  maxRequests = 20,
} = {}) {
  return rateLimit({
    windowMs,
    limit: maxRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const ipKey = normalizeIp(req.ip);
      const userId = req.user?.id || 'anonymous';
      return `yt:${userId}:${ipKey}`;
    },
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many YouTube metadata requests. Please wait a moment and try again.',
          requestId: req.requestId,
        },
      });
    },
  });
}

/**
 * Create bounded rate limiter for admin PDF and image upload / replacement requests.
 */
export function createUploadRateLimiter({
  windowMs = 60 * 1000,
  maxRequests = 20,
} = {}) {
  return rateLimit({
    windowMs,
    limit: maxRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const ipKey = normalizeIp(req.ip);
      const userId = req.user?.id || 'anonymous';
      return `upload:${userId}:${ipKey}`;
    },
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many file upload requests. Please wait a moment and try again.',
          requestId: req.requestId,
        },
      });
    },
  });
}

/**
 * Create bounded rate limiter for authorized resource file streaming.
 */
export function createFileDeliveryRateLimiter({
  windowMs = 60 * 1000,
  maxRequests = 60,
} = {}) {
  return rateLimit({
    windowMs,
    limit: maxRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const ipKey = normalizeIp(req.ip);
      const userId = req.user?.id || 'anonymous';
      return `file:${userId}:${ipKey}`;
    },
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many file download requests. Please slow down and try again.',
          requestId: req.requestId,
        },
      });
    },
  });
}

/**
 * Enforce a bounded global concurrent multipart upload limit across all requests
 * to keep in-memory upload buffers bounded and protect provider concurrency.
 */
export function createConcurrentUploadLimiter({ maxConcurrent = 3 } = {}) {
  const limit = Number.isInteger(maxConcurrent) && maxConcurrent >= 1 ? maxConcurrent : 3;
  let activeUploads = 0;

  return (req, res, next) => {
    if (activeUploads >= limit) {
      res.setHeader('Retry-After', '5');
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many concurrent file uploads in progress. Please retry shortly.',
          requestId: req.requestId,
        },
      });
      return;
    }

    activeUploads += 1;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        activeUploads = Math.max(0, activeUploads - 1);
      }
    };

    res.once('finish', release);
    res.once('close', release);
    next();
  };
}

/**
 * Create bounded rate limiter for student repeatable MCQ grading submissions.
 */
export function createInterviewGradeRateLimiter({
  windowMs = 60 * 1000,
  maxRequests = 30,
} = {}) {
  return rateLimit({
    windowMs,
    limit: maxRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const ipKey = normalizeIp(req.ip);
      const userId = req.user?.id || 'anonymous';
      return `grade:${userId}:${ipKey}`;
    },
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many quiz grading submissions. Please wait a moment and try again.',
          requestId: req.requestId,
        },
      });
    },
  });
}
