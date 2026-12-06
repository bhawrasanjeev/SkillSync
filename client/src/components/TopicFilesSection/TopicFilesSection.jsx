import { useEffect, useRef, useState } from 'react';
import { Button } from '../Button/Button.jsx';
import { formatByteSize } from '../../utils/adminDisplay.js';
import { fetchAuthorizedFileResource } from '../../utils/topicResourceUtils.js';
import './TopicFilesSection.css';

const LANGUAGE_LABELS = Object.freeze({
  en: 'English',
  hi: 'Hindi',
});

function PdfFileCard({ resource, onAuthExpired }) {
  const [downloading, setDownloading] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState(null);
  const [downloadError, setDownloadError] = useState(null);
  const activeUrlsRef = useRef(new Set());
  const abortRef = useRef(null);

  useEffect(() => {
    const activeUrls = activeUrlsRef.current;
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      for (const url of activeUrls) {
        URL.revokeObjectURL(url);
      }
      activeUrls.clear();
    };
  }, [resource.id]);

  const handleDownload = async () => {
    if (downloading || !resource.file?.fileUrl) {
      return;
    }
    setDownloading(true);
    setDownloadFeedback(null);
    setDownloadError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const blob = await fetchAuthorizedFileResource(resource.file.fileUrl, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }

      const blobUrl = URL.createObjectURL(blob);
      activeUrlsRef.current.add(blobUrl);

      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = resource.file.originalName || 'learning-material.pdf';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      setDownloadFeedback(
        `Downloaded ${resource.file.originalName || 'PDF'} (${formatByteSize(blob.size)}).`,
      );

      window.setTimeout(() => {
        if (activeUrlsRef.current.has(blobUrl)) {
          URL.revokeObjectURL(blobUrl);
          activeUrlsRef.current.delete(blobUrl);
        }
      }, 2000);
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      if (err?.status === 401) {
        onAuthExpired?.();
        return;
      }
      setDownloadError(
        err?.message || 'Unable to download this PDF right now. Please try again.',
      );
    } finally {
      if (!controller.signal.aborted) {
        setDownloading(false);
      }
    }
  };

  return (
    <li className="ss-file-card">
      <div className="ss-file-card__top">
        <span className="ss-file-card__badge">PDF Material</span>
        <span className="ss-file-card__lang">
          {LANGUAGE_LABELS[resource.language] || resource.language}
        </span>
      </div>

      <h3 className="ss-file-card__title">{resource.title}</h3>
      {resource.description ? (
        <p className="ss-file-card__desc">{resource.description}</p>
      ) : null}

      <p className="ss-file-card__meta">
        File: <strong>{resource.file?.originalName || 'document.pdf'}</strong> ·{' '}
        {formatByteSize(resource.file?.sizeBytes)} · Authorized download
      </p>

      <div className="ss-file-card__actions">
        <Button
          type="button"
          variant="primary"
          size="sm"
          loading={downloading}
          disabled={downloading}
          onClick={handleDownload}
        >
          {downloading ? 'Downloading PDF...' : 'Download PDF'}
        </Button>
      </div>

      {downloadFeedback ? (
        <p className="ss-file-card__feedback" role="status" aria-live="polite">
          {downloadFeedback}
        </p>
      ) : null}

      {downloadError ? (
        <p className="ss-file-card__error" role="alert">
          {downloadError}
        </p>
      ) : null}
    </li>
  );
}

function InlineImageCard({ resource, topicId, onAuthExpired }) {
  const [imgStatus, setImgStatus] = useState('loading'); // loading | ready | error
  const [objectUrl, setObjectUrl] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    let localUrl = null;
    const controller = new AbortController();

    setImgStatus('loading');
    setObjectUrl(null);
    setErrorMessage(null);

    fetchAuthorizedFileResource(resource.file?.fileUrl, {
      signal: controller.signal,
    })
      .then((blob) => {
        if (!active || controller.signal.aborted) {
          return;
        }
        localUrl = URL.createObjectURL(blob);
        setObjectUrl(localUrl);
        setImgStatus('ready');
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError' || controller.signal.aborted) {
          return;
        }
        if (err?.status === 401) {
          onAuthExpired?.();
          return;
        }
        setImgStatus('error');
        setErrorMessage(
          err?.message || 'Unable to load this authorized study diagram right now.',
        );
      });

    return () => {
      active = false;
      controller.abort();
      if (localUrl) {
        URL.revokeObjectURL(localUrl);
      }
    };
  }, [resource.id, resource.file?.fileUrl, topicId, retryCount, onAuthExpired]);

  return (
    <li className="ss-file-card">
      <div className="ss-file-card__top">
        <span className="ss-file-card__badge ss-file-card__badge--image">Diagram / Image</span>
        <span className="ss-file-card__lang">
          {LANGUAGE_LABELS[resource.language] || resource.language}
        </span>
      </div>

      <h3 className="ss-file-card__title">{resource.title}</h3>
      {resource.description ? (
        <p className="ss-file-card__desc">{resource.description}</p>
      ) : null}

      <p className="ss-file-card__meta">
        File: <strong>{resource.file?.originalName || 'diagram'}</strong> ·{' '}
        {formatByteSize(resource.file?.sizeBytes)}
      </p>

      <div className="ss-file-card__image-box">
        {imgStatus === 'loading' ? (
          <p className="ss-file-card__image-status" role="status" aria-live="polite">
            Loading authorized image preview...
          </p>
        ) : null}

        {imgStatus === 'ready' && objectUrl ? (
          <img
            src={objectUrl}
            alt={resource.title || resource.file?.originalName || 'Learning resource diagram'}
            className="ss-file-card__image"
            onError={() => {
              setImgStatus('error');
              setErrorMessage('The image file could not be rendered cleanly.');
            }}
          />
        ) : null}

        {imgStatus === 'error' ? (
          <div className="ss-file-card__error-box" role="alert">
            <p className="ss-file-card__error">{errorMessage}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setRetryCount((prev) => prev + 1)}
            >
              Retry Image
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * PDFs and Images section serving downloads and inline image previews strictly via
 * the authorized backend /api/v1/resources/:id/file endpoint.
 */
export function TopicFilesSection({ files = [], topicId, onAuthExpired }) {
  if (files.length === 0) {
    return null;
  }

  return (
    <section className="ss-files-section" aria-labelledby="topic-files-heading">
      <div className="ss-files-section__header">
        <h2 id="topic-files-heading" className="ss-files-section__title">
          PDFs and Images ({files.length})
        </h2>
        <p className="ss-files-section__subtitle">
          Verified study documents and visual diagrams served securely through SkillSync.
        </p>
      </div>

      <ul className="ss-files-section__list">
        {files.map((item) =>
          item.type === 'pdf' ? (
            <PdfFileCard key={item.id} resource={item} onAuthExpired={onAuthExpired} />
          ) : (
            <InlineImageCard
              key={item.id}
              resource={item}
              topicId={topicId}
              onAuthExpired={onAuthExpired}
            />
          ),
        )}
      </ul>
    </section>
  );
}
