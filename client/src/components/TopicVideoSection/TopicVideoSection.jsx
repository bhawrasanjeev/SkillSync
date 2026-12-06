import { useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button.jsx';
import { formatVideoDuration } from '../../utils/adminDisplay.js';
import {
  buildYouTubeWatchUrl,
  isValidYouTubeVideoId,
  loadYouTubeIFrameApi,
  mapYouTubePlayerError,
} from '../../utils/topicResourceUtils.js';
import './TopicVideoSection.css';

const LANGUAGE_LABELS = Object.freeze({
  en: 'English',
  hi: 'Hindi',
});

function ActiveYouTubePlayer({ video, topicId, onClose }) {
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const [playerStatus, setPlayerStatus] = useState('loading'); // loading | ready | error
  const [errorMessage, setErrorMessage] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  const videoId = video?.video?.videoId;
  const watchUrl = buildYouTubeWatchUrl(videoId);

  useEffect(() => {
    let cancelled = false;
    const hostEl = containerRef.current;

    if (!isValidYouTubeVideoId(videoId) || !hostEl) {
      setPlayerStatus('error');
      setErrorMessage('Invalid video identifier for official YouTube playback.');
      return undefined;
    }

    setPlayerStatus('loading');
    setErrorMessage(null);
    hostEl.innerHTML = '';

    const mountTarget = document.createElement('div');
    hostEl.appendChild(mountTarget);

    loadYouTubeIFrameApi()
      .then((YT) => {
        if (cancelled || !containerRef.current) {
          return;
        }
        const instance = new YT.Player(mountTarget, {
          host: 'https://www.youtube-nocookie.com',
          videoId: videoId.trim(),
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            rel: 0,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              const iframe =
                typeof event?.target?.getIframe === 'function'
                  ? event.target.getIframe()
                  : hostEl.querySelector('iframe');
              if (iframe) {
                iframe.setAttribute('title', video.title || 'YouTube video player');
                iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                iframe.setAttribute('allowfullscreen', '');
              }
              setPlayerStatus('ready');
            },
            onError: (event) => {
              if (cancelled) return;
              setPlayerStatus('error');
              setErrorMessage(mapYouTubePlayerError(event?.data));
            },
          },
        });
        playerRef.current = instance;
      })
      .catch((err) => {
        if (cancelled) return;
        setPlayerStatus('error');
        setErrorMessage(
          err?.message ||
            'Unable to initialize the YouTube player. Check browser restrictions or watch on YouTube.',
        );
      });

    return () => {
      cancelled = true;
      if (playerRef.current && typeof playerRef.current.destroy === 'function') {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore teardown errors cleanly
        }
      }
      playerRef.current = null;
      if (hostEl) {
        hostEl.innerHTML = '';
      }
    };
  }, [videoId, video.title, topicId, retryCount]);

  return (
    <div className="ss-video-player" aria-label={`Active video player for ${video.title}`}>
      <div className="ss-video-player__toolbar">
        <span className="ss-video-player__playing-label">
          Embedded Player ({LANGUAGE_LABELS[video.language] || video.language})
        </span>
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          Close Player
        </Button>
      </div>

      {playerStatus === 'loading' ? (
        <p className="ss-video-player__status" role="status" aria-live="polite">
          Loading official privacy-enhanced YouTube player...
        </p>
      ) : null}

      {playerStatus === 'error' ? (
        <div className="ss-video-player__error" role="alert">
          <p className="ss-video-player__error-text">{errorMessage}</p>
          <div className="ss-video-player__error-actions">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setRetryCount((prev) => prev + 1)}
            >
              Retry Player
            </Button>
            {watchUrl ? (
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ss-video-card__watch-link"
              >
                Watch on YouTube
              </a>
            ) : null}
          </div>
        </div>
      ) : null}

      <div
        ref={containerRef}
        className={`ss-video-player__viewport${
          playerStatus === 'error' ? ' ss-video-player__viewport--hidden' : ''
        }`}
      />
    </div>
  );
}

/**
 * Curated Video Lectures section supporting on-demand official youtube-nocookie.com playback,
 * single active player enforcement, attribution display, and fallback Watch on YouTube links.
 */
export function TopicVideoSection({
  videos = [],
  topicId,
  activeVideoId,
  onSelectVideo,
}) {
  const [brokenThumbIds, setBrokenThumbIds] = useState(() => new Set());

  useEffect(() => {
    setBrokenThumbIds(new Set());
  }, [topicId]);

  if (videos.length === 0) {
    return null;
  }

  return (
    <section className="ss-video-section" aria-labelledby="topic-videos-heading">
      <div className="ss-video-section__header">
        <h2 id="topic-videos-heading" className="ss-video-section__title">
          Video Lectures ({videos.length})
        </h2>
        <p className="ss-video-section__subtitle">
          Select Play Video to load an official embedded YouTube player on demand.
        </p>
      </div>

      <ul className="ss-video-section__list">
        {videos.map((video) => {
          const isActive = activeVideoId === video.id;
          const watchUrl = buildYouTubeWatchUrl(video.video?.videoId);
          const thumbBroken = brokenThumbIds.has(video.id) || !video.video?.thumbnailUrl;

          return (
            <li key={video.id} className="ss-video-card">
              <div className="ss-video-card__meta-row">
                <span className="ss-video-card__lang">
                  {LANGUAGE_LABELS[video.language] || video.language}
                </span>
                <span className="ss-video-card__duration">
                  {formatVideoDuration(video.video?.durationSeconds)}
                </span>
              </div>

              <h3 className="ss-video-card__title">{video.title}</h3>
              {video.description ? (
                <p className="ss-video-card__desc">{video.description}</p>
              ) : null}
              <p className="ss-video-card__channel">
                Channel: <strong>{video.video?.channelName || 'Verified Creator'}</strong>
              </p>

              {isActive ? (
                <ActiveYouTubePlayer
                  video={video}
                  topicId={topicId}
                  onClose={() => onSelectVideo(null)}
                />
              ) : (
                <div className="ss-video-card__preview">
                  <div className="ss-video-card__thumb-wrap">
                    {!thumbBroken ? (
                      <img
                        src={video.video.thumbnailUrl}
                        alt={video.title}
                        className="ss-video-card__thumb"
                        onError={() =>
                          setBrokenThumbIds((prev) => new Set([...prev, video.id]))
                        }
                      />
                    ) : (
                      <div className="ss-video-card__thumb-fallback" aria-hidden="true">
                        YouTube Video Preview
                      </div>
                    )}
                  </div>

                  <div className="ss-video-card__actions">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => onSelectVideo(video.id)}
                    >
                      Play Video
                    </Button>
                    {watchUrl ? (
                      <a
                        href={watchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ss-video-card__watch-link"
                      >
                        Watch on YouTube
                      </a>
                    ) : null}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
