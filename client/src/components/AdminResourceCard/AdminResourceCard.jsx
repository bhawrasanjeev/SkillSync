import { useState } from 'react';
import { Button } from '../Button/Button.jsx';
import {
  downloadAuthorizedResourceFile,
  getAuthorizedResourceFileUrl,
} from '../../services/adminService.js';
import {
  RESOURCE_TYPE_LABELS,
  formatAdminTimestamp,
  formatByteSize,
  formatVideoDuration,
} from '../../utils/adminDisplay.js';
import './AdminResourceCard.css';

/**
 * Displays a single topic resource with status badges, plain-text/authenticated preview,
 * and explicit Verify, Publish, Unpublish, Edit, Replace File, and Delete controls.
 */
export function AdminResourceCard({
  resource,
  busy = false,
  onEdit,
  onReplaceFile,
  onVerify,
  onTogglePublish,
  onRequestDelete,
}) {
  const [imageLoadError, setImageLoadError] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [fileActionError, setFileActionError] = useState(null);

  const eligibility = resource.eligibility || {};
  const isVerified = Boolean(resource.verifiedAt);
  const isPublished = Boolean(resource.published);
  const isExpiredVideo = Boolean(eligibility.isExpiredVideoMetadata);
  const hasMissingVideoMeta = (eligibility.reasons || []).includes('MISSING_VIDEO_METADATA');

  const canVerify =
    !isVerified &&
    !(resource.type === 'video' && (isExpiredVideo || hasMissingVideoMeta || !resource.video?.embeddable));

  const handleInspectPdf = async () => {
    if (downloadingPdf) {
      return;
    }
    setDownloadingPdf(true);
    setFileActionError(null);
    try {
      const blob = await downloadAuthorizedResourceFile(resource.id);
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = resource.file?.originalName || 'resource.pdf';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch (err) {
      setFileActionError(err?.message || 'Unable to download authorized PDF from backend.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const authorizedImageSrc =
    resource.type === 'image' && resource.file
      ? getAuthorizedResourceFileUrl(resource.id, resource.contentRevision)
      : null;

  return (
    <article className="ss-admin-res-card">
      <div className="ss-admin-res-card__top">
        <div className="ss-admin-res-card__badges">
          <span className="ss-admin-res-badge ss-admin-res-badge--type">
            {RESOURCE_TYPE_LABELS[resource.type] || resource.type}
          </span>
          <span
            className={`ss-admin-res-badge ${
              isVerified ? 'ss-admin-res-badge--success' : 'ss-admin-res-badge--warning'
            }`}
          >
            {isVerified ? 'Verified' : 'Unverified'}
          </span>
          <span
            className={`ss-admin-res-badge ${
              isPublished ? 'ss-admin-res-badge--success' : 'ss-admin-res-badge--neutral'
            }`}
          >
            {isPublished ? 'Published' : 'Draft / Unpublished'}
          </span>
          {!resource.isFree ? (
            <span className="ss-admin-res-badge ss-admin-res-badge--danger">Non-free</span>
          ) : (
            <span className="ss-admin-res-badge ss-admin-res-badge--neutral">Free</span>
          )}
          {isExpiredVideo ? (
            <span className="ss-admin-res-badge ss-admin-res-badge--danger">
              Expired Video Metadata
            </span>
          ) : null}
          {!isExpiredVideo && hasMissingVideoMeta ? (
            <span className="ss-admin-res-badge ss-admin-res-badge--danger">
              Unavailable Video Metadata
            </span>
          ) : null}
        </div>

        <span className="ss-admin-res-card__meta-code">
          rev {resource.contentRevision} · order {resource.sortOrder} · {resource.language}
        </span>
      </div>

      <h3 className="ss-admin-res-card__title">{resource.title}</h3>
      {resource.description ? (
        <p className="ss-admin-res-card__desc">{resource.description}</p>
      ) : null}

      <p className="ss-admin-res-card__timestamps">
        Verification: {isVerified ? formatAdminTimestamp(resource.verifiedAt) : 'Not verified'} · Student eligibility:{' '}
        <strong>{eligibility.eligibleForPublication ? 'Eligible' : 'Blocked until eligible'}</strong>
      </p>

      {resource.type === 'video' && resource.video ? (
        <div className="ss-admin-res-card__detail ss-admin-res-card__detail--video">
          {resource.video.thumbnailUrl ? (
            <img
              src={resource.video.thumbnailUrl}
              alt={resource.title}
              className="ss-admin-res-card__thumb"
            />
          ) : null}
          <div>
            <p className="ss-admin-res-card__detail-line">
              Channel: <strong>{resource.video.channelName || 'Unavailable'}</strong> · Duration:{' '}
              {formatVideoDuration(resource.video.durationSeconds)} · Embeddable:{' '}
              {resource.video.embeddable ? 'Yes' : 'No'}
            </p>
            <p className="ss-admin-res-card__detail-line">
              URL: <code>{resource.video.originalUrl}</code>
            </p>
            <p className="ss-admin-res-card__detail-line">
              Metadata fetched: {formatAdminTimestamp(resource.video.metadataFetchedAt)}
              {resource.metadataExpiresAt
                ? ` · Expires: ${formatAdminTimestamp(resource.metadataExpiresAt)}`
                : ''}
            </p>
          </div>
        </div>
      ) : null}

      {resource.type === 'note' && resource.note ? (
        <div className="ss-admin-res-card__detail">
          <pre className="ss-admin-res-card__note-pre">{resource.note.content}</pre>
        </div>
      ) : null}

      {resource.type === 'link' && resource.link ? (
        <div className="ss-admin-res-card__detail">
          <p className="ss-admin-res-card__detail-line">
            Provider: <strong>{resource.link.providerName || 'External source'}</strong>
          </p>
          <p className="ss-admin-res-card__detail-line">
            Destination:{' '}
            <a href={resource.link.url} target="_blank" rel="noopener noreferrer">
              {resource.link.url}
            </a>
          </p>
        </div>
      ) : null}

      {(resource.type === 'pdf' || resource.type === 'image') && resource.file ? (
        <div className="ss-admin-res-card__detail">
          <p className="ss-admin-res-card__detail-line">
            Stored file: <strong>{resource.file.originalName}</strong> ·{' '}
            {formatByteSize(resource.file.sizeBytes)} · {resource.file.mimeType} (
            {resource.file.deliveryType} delivery via backend endpoint)
          </p>

          {resource.type === 'image' && authorizedImageSrc ? (
            <div className="ss-admin-res-card__image-preview-wrap">
              {!imageLoadError ? (
                <img
                  key={`${resource.id}-${resource.contentRevision}`}
                  src={authorizedImageSrc}
                  alt={resource.title}
                  className="ss-admin-res-card__image-preview"
                  onError={() => setImageLoadError(true)}
                />
              ) : (
                <p className="ss-admin-res-card__file-warning" role="status">
                  Authorized preview unavailable right now (Cloudinary storage may be unconfigured or offline).
                </p>
              )}
            </div>
          ) : null}

          {resource.type === 'pdf' ? (
            <div className="ss-admin-res-card__pdf-actions">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={downloadingPdf}
                disabled={busy}
                onClick={handleInspectPdf}
              >
                Download PDF via Authorized Route
              </Button>
              {fileActionError ? (
                <p className="ss-admin-res-card__file-warning" role="alert">
                  {fileActionError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="ss-admin-res-card__actions">
        <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => onEdit(resource)}>
          Edit Details
        </Button>

        {(resource.type === 'pdf' || resource.type === 'image') ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => onReplaceFile(resource)}
          >
            Replace File
          </Button>
        ) : null}

        {!isVerified ? (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy || !canVerify}
            title={
              !canVerify
                ? 'Video requires valid, embeddable, non-expired YouTube metadata before verification.'
                : undefined
            }
            onClick={() => onVerify(resource)}
          >
            Verify Resource
          </Button>
        ) : null}

        {isPublished ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => onTogglePublish(resource, false)}
          >
            Unpublish Resource
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy || !isVerified}
            title={!isVerified ? 'Verify resource before publishing it to learners.' : undefined}
            onClick={() => onTogglePublish(resource, true)}
          >
            Publish Resource
          </Button>
        )}

        <Button
          type="button"
          variant="danger"
          size="sm"
          disabled={busy}
          onClick={() => onRequestDelete(resource)}
        >
          Delete Resource
        </Button>
      </div>
    </article>
  );
}
