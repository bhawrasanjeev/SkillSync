import { AppError } from '../middleware/errorHandler.js';

export const YOUTUBE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const WATCH_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);
const SHORT_HOSTS = new Set(['youtu.be']);
const EMBED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
]);

function invalidYouTubeUrlError(message) {
  return new AppError(400, 'INVALID_YOUTUBE_URL', message);
}

function containsControlChars(value) {
  return /[\u0000-\u001F\u007F]/.test(value);
}

/**
 * Parse and strictly validate supported YouTube URL formats (watch, youtu.be, shorts, embed)
 * without performing any network calls or marking a video resource as verified.
 */
export function parseYouTubeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw invalidYouTubeUrlError('YouTube URL must be a non-empty string');
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || containsControlChars(trimmed)) {
    throw invalidYouTubeUrlError('YouTube URL is empty, too long, or contains invalid characters');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw invalidYouTubeUrlError('Malformed YouTube URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw invalidYouTubeUrlError('YouTube URL must use http or https protocol');
  }

  if (parsed.username || parsed.password) {
    throw invalidYouTubeUrlError('Embedded credentials are not permitted in URLs');
  }

  if (parsed.port) {
    throw invalidYouTubeUrlError('Explicit ports are not permitted in YouTube URLs');
  }

  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (SHORT_HOSTS.has(hostname)) {
    const match = pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/);
    if (!match) {
      throw invalidYouTubeUrlError('Invalid youtu.be video link format');
    }
    const videoId = match[1];
    return {
      videoId,
      urlType: 'short',
      originalUrl: trimmed,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    };
  }

  if (WATCH_HOSTS.has(hostname) && pathname === '/watch') {
    const vParams = parsed.searchParams.getAll('v');
    if (vParams.length !== 1 || !YOUTUBE_VIDEO_ID_REGEX.test(vParams[0])) {
      throw invalidYouTubeUrlError('YouTube watch URL must contain a single valid 11-character video ID');
    }
    const videoId = vParams[0];
    return {
      videoId,
      urlType: 'watch',
      originalUrl: trimmed,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    };
  }

  if (WATCH_HOSTS.has(hostname) && pathname.startsWith('/shorts/')) {
    const match = pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})\/?$/);
    if (!match) {
      throw invalidYouTubeUrlError('Invalid YouTube Shorts video ID or URL path');
    }
    const videoId = match[1];
    return {
      videoId,
      urlType: 'shorts',
      originalUrl: trimmed,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    };
  }

  if (EMBED_HOSTS.has(hostname) && pathname.startsWith('/embed/')) {
    const match = pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})\/?$/);
    if (!match) {
      throw invalidYouTubeUrlError('Invalid YouTube embed video ID or URL path');
    }
    const videoId = match[1];
    return {
      videoId,
      urlType: 'embed',
      originalUrl: trimmed,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    };
  }

  throw invalidYouTubeUrlError('Unsupported YouTube URL domain or path format');
}
