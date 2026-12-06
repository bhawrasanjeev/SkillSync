import { AppError } from '../middleware/errorHandler.js';
import { VIDEO_METADATA_TTL_MS } from './publicationEligibilityService.js';
import { YOUTUBE_VIDEO_ID_REGEX, parseYouTubeUrl } from '../validators/youtubeUrlValidator.js';

const YOUTUBE_VIDEOS_ENDPOINT = 'https://www.googleapis.com/youtube/v3/videos';
const THUMBNAIL_PRIORITY = ['maxres', 'standard', 'high', 'medium', 'default'];
const ISO_DURATION_REGEX = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/**
 * Parse an ISO 8601 YouTube duration string (e.g., PT12M34S, PT1H5M) into positive integer seconds.
 */
export function parseIso8601DurationSeconds(isoDuration) {
  if (typeof isoDuration !== 'string') {
    return null;
  }
  const trimmed = isoDuration.trim();
  const match = trimmed.match(ISO_DURATION_REGEX);
  if (!match || trimmed === 'P' || trimmed === 'PT') {
    return null;
  }

  const days = match[1] ? Number.parseInt(match[1], 10) : 0;
  const hours = match[2] ? Number.parseInt(match[2], 10) : 0;
  const minutes = match[3] ? Number.parseInt(match[3], 10) : 0;
  const seconds = match[4] ? Number.parseInt(match[4], 10) : 0;
  const totalSeconds = days * 86400 + hours * 3600 + minutes * 60 + seconds;

  if (!Number.isSafeInteger(totalSeconds) || totalSeconds <= 0) {
    return null;
  }
  return totalSeconds;
}

/**
 * Select the highest-resolution valid HTTPS thumbnail URL available in a YouTube snippet object.
 */
export function selectBestThumbnailUrl(thumbnails) {
  if (!thumbnails || typeof thumbnails !== 'object') {
    return null;
  }

  for (const key of THUMBNAIL_PRIORITY) {
    const candidate = thumbnails[key]?.url;
    if (typeof candidate !== 'string' || !candidate.trim()) {
      continue;
    }
    try {
      const parsed = new URL(candidate.trim());
      if (parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      // Skip invalid thumbnail entries and continue fallback chain
    }
  }

  return null;
}

function classifyYouTubeHttpError(statusCode, payload) {
  const reason = payload?.error?.errors?.[0]?.reason || '';
  if (
    statusCode === 429 ||
    reason === 'quotaExceeded' ||
    reason === 'dailyLimitExceeded' ||
    reason === 'rateLimitExceeded' ||
    reason === 'userRateLimitExceeded'
  ) {
    return new AppError(
      503,
      'YOUTUBE_QUOTA_EXCEEDED',
      'YouTube API quota limit reached; please try again later',
    );
  }

  if (
    statusCode === 400 &&
    (reason === 'keyInvalid' || reason === 'badRequest')
  ) {
    return new AppError(
      502,
      'YOUTUBE_CONFIG_ERROR',
      'YouTube Data API rejected the server API configuration',
    );
  }

  if (
    statusCode === 403 &&
    (reason === 'keyInvalid' || reason === 'ipRefererBlocked' || reason === 'accessNotConfigured')
  ) {
    return new AppError(
      502,
      'YOUTUBE_CONFIG_ERROR',
      'YouTube Data API access is not authorized for the configured key',
    );
  }

  return new AppError(
    502,
    'YOUTUBE_PROVIDER_ERROR',
    'Unable to retrieve YouTube video metadata from provider',
  );
}

/**
 * Create a server-side YouTube Data API v3 adapter with injectable transport, bounded timeouts,
 * and zero secret leakage. Never marks resources verified automatically.
 */
export function createYouTubeService({
  apiKey = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000,
  getNow = () => new Date(),
} = {}) {
  const normalizedKey = typeof apiKey === 'string' ? apiKey.trim() : '';

  return {
    isConfigured() {
      return normalizedKey.length > 0;
    },

    async fetchVideoMetadata(input, { isRawVideoId = false } = {}) {
      let videoId;
      let originalUrl;

      if (isRawVideoId) {
        if (typeof input !== 'string' || !YOUTUBE_VIDEO_ID_REGEX.test(input)) {
          throw new AppError(400, 'INVALID_YOUTUBE_URL', 'Invalid YouTube video ID');
        }
        videoId = input;
        originalUrl = `https://www.youtube.com/watch?v=${videoId}`;
      } else {
        const parsed = parseYouTubeUrl(input);
        videoId = parsed.videoId;
        originalUrl = parsed.canonicalUrl;
      }

      if (!normalizedKey) {
        throw new AppError(
          503,
          'YOUTUBE_NOT_CONFIGURED',
          'YouTube Data API integration is disabled because YOUTUBE_API_KEY is not configured',
        );
      }

      if (typeof fetchImpl !== 'function') {
        throw new AppError(503, 'YOUTUBE_NOT_CONFIGURED', 'HTTP transport unavailable for YouTube API');
      }

      const requestUrl = new URL(YOUTUBE_VIDEOS_ENDPOINT);
      requestUrl.searchParams.set('part', 'snippet,contentDetails,status');
      requestUrl.searchParams.set('id', videoId);
      requestUrl.searchParams.set('key', normalizedKey);

      let response;
      try {
        response = await fetchImpl(requestUrl.toString(), {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
          throw new AppError(504, 'YOUTUBE_TIMEOUT', 'YouTube Data API request timed out');
        }
        throw new AppError(
          502,
          'YOUTUBE_PROVIDER_ERROR',
          'Failed to communicate with YouTube Data API',
        );
      }

      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new AppError(
          502,
          'YOUTUBE_MALFORMED_RESPONSE',
          'YouTube Data API returned a non-JSON response',
        );
      }

      if (!response.ok) {
        throw classifyYouTubeHttpError(response.status, payload);
      }

      if (!payload || !Array.isArray(payload.items)) {
        throw new AppError(
          502,
          'YOUTUBE_MALFORMED_RESPONSE',
          'YouTube Data API response missing items array',
        );
      }

      if (payload.items.length === 0) {
        throw new AppError(
          422,
          'YOUTUBE_VIDEO_UNAVAILABLE',
          'YouTube video was not found, is private, or was deleted',
        );
      }

      const item = payload.items[0];
      const status = item?.status || {};
      const snippet = item?.snippet || {};
      const contentDetails = item?.contentDetails || {};

      if (
        status.privacyStatus === 'private' ||
        (status.privacyStatus !== 'public' && status.privacyStatus !== 'unlisted') ||
        status.uploadStatus === 'deleted' ||
        status.uploadStatus === 'failed' ||
        status.uploadStatus === 'rejected'
      ) {
        throw new AppError(
          422,
          'YOUTUBE_VIDEO_UNAVAILABLE',
          'YouTube video is private or unavailable for student playback',
        );
      }

      if (status.embeddable !== true) {
        throw new AppError(
          422,
          'VIDEO_NOT_EMBEDDABLE',
          'This YouTube video has embedding disabled by its uploader and cannot qualify',
        );
      }

      const videoTitle = typeof snippet.title === 'string' ? snippet.title.trim() : '';
      const channelName =
        typeof snippet.channelTitle === 'string' ? snippet.channelTitle.trim() : '';
      const thumbnailUrl = selectBestThumbnailUrl(snippet.thumbnails);
      const durationIso =
        typeof contentDetails.duration === 'string' ? contentDetails.duration.trim() : '';
      const durationSeconds = parseIso8601DurationSeconds(durationIso);

      if (!videoTitle || !channelName || !thumbnailUrl || !durationIso || !durationSeconds) {
        throw new AppError(
          502,
          'YOUTUBE_MALFORMED_RESPONSE',
          'YouTube Data API response omitted required snippet or duration metadata',
        );
      }

      const fetchedAt = getNow();
      const metadataExpiresAt = new Date(fetchedAt.getTime() + VIDEO_METADATA_TTL_MS);

      return {
        videoId,
        originalUrl,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
        title: videoTitle,
        channelName,
        thumbnailUrl,
        durationIso,
        durationSeconds,
        embeddable: true,
        metadataFetchedAt: fetchedAt,
        metadataExpiresAt,
      };
    },
  };
}
