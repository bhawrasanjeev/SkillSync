import { ApiError } from '../services/apiClient.js';

const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_ERROR_MESSAGES = Object.freeze({
  2: 'Invalid video parameter. Try opening the lecture directly on YouTube.',
  5: 'This browser could not initialize HTML5 playback for this video.',
  100: 'This video was removed or marked private on YouTube.',
  101: 'The video creator has restricted embedded playback on external sites.',
  150: 'The video creator has restricted embedded playback on external sites.',
  153: 'Embedded playback configuration error (missing origin/referrer permissions).',
});

let iframeApiLoadPromise = null;

/**
 * Validate a canonical 11-character YouTube video ID strictly before building embed or watch URLs.
 */
export function isValidYouTubeVideoId(videoId) {
  return typeof videoId === 'string' && YOUTUBE_VIDEO_ID_PATTERN.test(videoId.trim());
}

/**
 * Build the official canonical watch URL from a validated YouTube video ID.
 */
export function buildYouTubeWatchUrl(videoId) {
  if (!isValidYouTubeVideoId(videoId)) {
    return null;
  }
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId.trim())}`;
}

/**
 * Build the official privacy-enhanced youtube-nocookie.com embed URL from a validated video ID.
 */
export function buildYouTubeEmbedUrl(videoId) {
  if (!isValidYouTubeVideoId(videoId)) {
    return null;
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId.trim())}`;
}

/**
 * Map official YouTube IFrame API error codes into clear learner fallback messages.
 */
export function mapYouTubePlayerError(errorCode) {
  return (
    YOUTUBE_ERROR_MESSAGES[errorCode] ||
    'Unable to play this video right now. Retry loading the player or watch directly on YouTube.'
  );
}

/**
 * Lazily load the official YouTube IFrame Player API once on explicit user interaction,
 * failing cleanly on offline/blocked environments without blocking retries.
 */
export function loadYouTubeIFrameApi({ timeoutMs = 8000 } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Browser DOM unavailable'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (iframeApiLoadPromise) {
    return iframeApiLoadPromise;
  }

  iframeApiLoadPromise = new Promise((resolve, reject) => {
    let settled = false;
    const prevReady = window.onYouTubeIframeAPIReady;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        iframeApiLoadPromise = null;
        reject(new Error('Timed out loading YouTube IFrame Player API.'));
      }
    }, timeoutMs);

    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // Ignore prior callback error cleanly
        }
      }
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        if (window.YT && typeof window.YT.Player === 'function') {
          resolve(window.YT);
        } else {
          iframeApiLoadPromise = null;
          reject(new Error('YouTube Player API initialized without YT.Player.'));
        }
      }
    };

    const existingScript = document.querySelector('script[data-skillsync-yt-api="true"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.skillsyncYtApi = 'true';
      script.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          iframeApiLoadPromise = null;
          reject(new Error('Failed to load the official YouTube Player script.'));
        }
      };
      document.head.appendChild(script);
    }
  });

  return iframeApiLoadPromise;
}

/**
 * Reset cached YouTube loader promise when tests swap globals cleanly.
 */
export function resetYouTubeIFrameApiLoaderForTest() {
  iframeApiLoadPromise = null;
}

/**
 * Validate an external reference link strictly for http/https safety and extract destination host.
 */
export function parseSafeExternalLink(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, href: null, domain: null };
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, href: null, domain: null };
    }
    if (parsed.username || parsed.password || !parsed.hostname) {
      return { valid: false, href: null, domain: null };
    }
    return {
      valid: true,
      href: parsed.toString(),
      domain: parsed.hostname.toLowerCase(),
    };
  } catch {
    return { valid: false, href: null, domain: null };
  }
}

/**
 * Fetch an authorized PDF or image binary strictly through SkillSync's relative file endpoint,
 * never trusting external or public provider URLs and normalizing 401/404/429/5xx failures.
 */
export async function fetchAuthorizedFileResource(fileUrl, { signal } = {}) {
  if (typeof fileUrl !== 'string' || !fileUrl.startsWith('/api/v1/resources/')) {
    throw new ApiError('Invalid protected resource file endpoint.', {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  }

  let response;
  try {
    response = await fetch(fileUrl, {
      method: 'GET',
      credentials: 'include',
      signal,
    });
  } catch (networkErr) {
    if (networkErr?.name === 'AbortError') {
      throw networkErr;
    }
    throw new ApiError('Network error while retrieving authorized file.', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  if (!response.ok) {
    let payload = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
    }
    const apiErr = payload?.error;
    if (response.status === 401) {
      throw new ApiError('Your session expired. Sign in again to access this file.', {
        status: 401,
        code: apiErr?.code || 'UNAUTHENTICATED',
      });
    }
    if (response.status === 404) {
      throw new ApiError('This file is currently unavailable or unpublished.', {
        status: 404,
        code: apiErr?.code || 'RESOURCE_NOT_FOUND',
      });
    }
    if (response.status === 429) {
      throw new ApiError('Too many file requests right now. Please wait briefly and try again.', {
        status: 429,
        code: apiErr?.code || 'RATE_LIMITED',
      });
    }
    throw new ApiError(
      apiErr?.message || `Unable to load protected file (${response.status}).`,
      {
        status: response.status,
        code: apiErr?.code || 'HTTP_ERROR',
      },
    );
  }

  const blob = await response.blob();
  if (!blob || blob.size === 0) {
    throw new ApiError('Server returned an empty file response.', {
      status: 502,
      code: 'EMPTY_FILE_RESPONSE',
    });
  }
  return blob;
}
