import { useEffect, useState } from 'react';
import { Button } from '../Button/Button.jsx';
import { previewAdminVideoMetadata } from '../../services/adminService.js';
import {
  ALLOWED_RESOURCE_TYPES,
  IMAGE_MAX_BYTES,
  PDF_MAX_BYTES,
  RESOURCE_TYPE_LABELS,
  formatAdminTimestamp,
  formatByteSize,
  formatVideoDuration,
  validateClientSelectedFile,
} from '../../utils/adminDisplay.js';
import './AdminResourceForm.css';

function buildInitialState(mode, resource) {
  if (mode === 'edit' && resource) {
    return {
      type: resource.type,
      title: resource.title || '',
      description: resource.description || '',
      language: resource.language || 'en',
      isFree: Boolean(resource.isFree),
      sortOrder: String(resource.sortOrder ?? 0),
      videoUrl: resource.video?.originalUrl || '',
      noteContent: resource.note?.content || '',
      linkUrl: resource.link?.url || '',
      linkProvider: resource.link?.providerName || '',
    };
  }
  return {
    type: 'video',
    title: '',
    description: '',
    language: 'en',
    isFree: true,
    sortOrder: '0',
    videoUrl: '',
    noteContent: '',
    linkUrl: '',
    linkProvider: '',
  };
}

/**
 * Reusable accessible form supporting resource creation (5 types), metadata/content editing,
 * server-side YouTube preview, and multipart PDF/image upload or replacement.
 */
export function AdminResourceForm({
  mode = 'create',
  topicId,
  resource = null,
  submitting = false,
  serverError = null,
  onSubmitCreate,
  onSubmitEdit,
  onSubmitReplaceFile,
  onCancel,
}) {
  const [formState, setFormState] = useState(() => buildInitialState(mode, resource));
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [validationError, setValidationError] = useState(null);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [videoPreview, setVideoPreview] = useState(null);
  const [videoPreviewError, setVideoPreviewError] = useState(null);

  useEffect(() => {
    setFormState(buildInitialState(mode, resource));
    setSelectedFile(null);
    setFileError(null);
    setValidationError(null);
    setVideoPreview(null);
    setVideoPreviewError(null);
  }, [mode, resource?.id, resource?.contentRevision, topicId]);

  const effectiveType = mode === 'create' ? formState.type : resource?.type || formState.type;

  const updateField = (key, value) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
    setValidationError(null);
  };

  const handleTypeChange = (nextType) => {
    updateField('type', nextType);
    setSelectedFile(null);
    setFileError(null);
    setVideoPreview(null);
    setVideoPreviewError(null);
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0] || null;
    setSelectedFile(file);
    setValidationError(null);
    if (!file) {
      setFileError(null);
      return;
    }
    const targetType = mode === 'replaceFile' ? resource?.type : effectiveType;
    setFileError(validateClientSelectedFile(file, targetType));
  };

  const handlePreviewVideo = async () => {
    const trimmedUrl = formState.videoUrl.trim();
    if (!trimmedUrl) {
      setVideoPreviewError('Enter a YouTube video URL before fetching metadata.');
      return;
    }
    setPreviewLoading(true);
    setVideoPreviewError(null);
    setVideoPreview(null);
    try {
      const response = await previewAdminVideoMetadata(trimmedUrl);
      setVideoPreview(response?.preview || null);
    } catch (err) {
      setVideoPreviewError(
        err?.message || 'Unable to fetch YouTube video metadata from provider.',
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setValidationError(null);

    if (mode === 'replaceFile') {
      const clientFileErr = validateClientSelectedFile(selectedFile, resource?.type);
      if (clientFileErr) {
        setFileError(clientFileErr);
        return;
      }
      await onSubmitReplaceFile({
        resource,
        file: selectedFile,
      });
      return;
    }

    const trimmedTitle = formState.title.trim();
    if (trimmedTitle.length < 2 || trimmedTitle.length > 160) {
      setValidationError('Resource title must be between 2 and 160 characters.');
      return;
    }

    const parsedSortOrder = Number.parseInt(String(formState.sortOrder || '0').trim(), 10);
    if (!Number.isInteger(parsedSortOrder) || parsedSortOrder < 0 || parsedSortOrder > 10000) {
      setValidationError('Display order must be a whole number between 0 and 10000.');
      return;
    }

    const trimmedDescription = formState.description.trim();

    if (effectiveType === 'pdf' || effectiveType === 'image') {
      if (mode === 'create') {
        const clientFileErr = validateClientSelectedFile(selectedFile, effectiveType);
        if (clientFileErr) {
          setFileError(clientFileErr);
          return;
        }
        const formData = new FormData();
        formData.append('type', effectiveType);
        formData.append('title', trimmedTitle);
        if (trimmedDescription) {
          formData.append('description', trimmedDescription);
        }
        formData.append('language', formState.language);
        formData.append('isFree', String(Boolean(formState.isFree)));
        formData.append('sortOrder', String(parsedSortOrder));
        formData.append('file', selectedFile);
        await onSubmitCreate(formData);
        return;
      }

      await onSubmitEdit({
        resource,
        payload: {
          title: trimmedTitle,
          description: trimmedDescription || null,
          language: formState.language,
          isFree: Boolean(formState.isFree),
          sortOrder: parsedSortOrder,
          contentRevision: resource.contentRevision,
        },
      });
      return;
    }

    const commonPayload = {
      title: trimmedTitle,
      description: trimmedDescription || null,
      language: formState.language,
      isFree: Boolean(formState.isFree),
      sortOrder: parsedSortOrder,
    };

    if (effectiveType === 'video') {
      const trimmedUrl = formState.videoUrl.trim();
      if (!trimmedUrl) {
        setValidationError('YouTube video URL is required.');
        return;
      }
      commonPayload.video = { originalUrl: trimmedUrl };
    } else if (effectiveType === 'note') {
      const trimmedNote = formState.noteContent.trim();
      if (!trimmedNote) {
        setValidationError('Plain-text note content is required.');
        return;
      }
      commonPayload.note = { content: trimmedNote };
    } else if (effectiveType === 'link') {
      const trimmedUrl = formState.linkUrl.trim();
      if (!trimmedUrl) {
        setValidationError('External link URL is required.');
        return;
      }
      commonPayload.link = {
        url: trimmedUrl,
        providerName: formState.linkProvider.trim() || null,
      };
    }

    if (mode === 'create') {
      await onSubmitCreate({
        type: effectiveType,
        ...commonPayload,
      });
      return;
    }

    await onSubmitEdit({
      resource,
      payload: {
        ...commonPayload,
        contentRevision: resource.contentRevision,
      },
    });
  };

  if (mode === 'replaceFile' && resource) {
    const isPdf = resource.type === 'pdf';
    return (
      <form className="ss-admin-form" onSubmit={handleSubmit} noValidate>
        <div className="ss-admin-form__header">
          <div>
            <h2 className="ss-admin-form__title">
              Replace {isPdf ? 'PDF Document' : 'Image Asset'} File
            </h2>
            <p className="ss-admin-form__subtitle">
              Replacing <strong>{resource.title}</strong> (revision {resource.contentRevision}).
              Immutable topic: <code>{topicId}</code>.
            </p>
          </div>
        </div>

        <div className="ss-admin-form__notice ss-admin-form__notice--warning">
          Uploading a replacement binary file replaces the stored Cloudinary asset, increments the
          content revision, clears verification (<code>verifiedAt: null</code>), and unpublishes this
          resource until you re-verify and publish it again.
        </div>

        <div className="ss-admin-form__field">
          <label htmlFor="replace-resource-file" className="ss-admin-form__label">
            Select replacement {isPdf ? 'PDF' : 'Image'} file *
          </label>
          <input
            id="replace-resource-file"
            name="file"
            type="file"
            accept={isPdf ? '.pdf,application/pdf' : '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'}
            onChange={handleFileChange}
            disabled={submitting}
            className="ss-admin-form__file-input"
          />
          <p className="ss-admin-form__helper">
            {isPdf
              ? `Allowed format: PDF (.pdf) up to ${formatByteSize(PDF_MAX_BYTES)} (10,000,000 bytes).`
              : `Allowed formats: JPEG, PNG, or WebP up to ${formatByteSize(IMAGE_MAX_BYTES)} (5 MiB).`}
            {' '}Authoritative validation runs on the backend.
          </p>
          {selectedFile ? (
            <p className="ss-admin-form__file-meta">
              Selected: <strong>{selectedFile.name}</strong> ({formatByteSize(selectedFile.size)})
            </p>
          ) : null}
          {fileError ? (
            <p className="ss-admin-form__error" role="alert">
              {fileError}
            </p>
          ) : null}
        </div>

        {submitting ? (
          <p className="ss-admin-form__pending" role="status" aria-live="polite">
            Uploading file and validating binary format on the server...
          </p>
        ) : null}

        {validationError || serverError ? (
          <p className="ss-admin-form__error" role="alert">
            {validationError || serverError}
          </p>
        ) : null}

        <div className="ss-admin-form__actions">
          <Button type="button" variant="secondary" disabled={submitting} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={submitting} disabled={!selectedFile || Boolean(fileError)}>
            Upload Replacement File
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form className="ss-admin-form" onSubmit={handleSubmit} noValidate>
      <div className="ss-admin-form__header">
        <div>
          <h2 className="ss-admin-form__title">
            {mode === 'create' ? 'Add Curated Resource' : `Edit Resource: ${resource?.title}`}
          </h2>
          <p className="ss-admin-form__subtitle">
            {mode === 'create'
              ? `New resources start as unverified unpublished drafts for canonical topic ${topicId}.`
              : `Editing revision ${resource?.contentRevision}. Type (${RESOURCE_TYPE_LABELS[effectiveType] || effectiveType}) and canonical topic (${topicId}) cannot be changed after creation.`}
          </p>
        </div>
      </div>

      {mode === 'edit' ? (
        <div className="ss-admin-form__notice ss-admin-form__notice--warning">
          Changing title, description, language, free-access status, or learning content resets
          verification (<code>verifiedAt: null</code>) and unpublishes the resource until you run
          Verify Resource again. Changing display order alone preserves verification.
        </div>
      ) : (
        <div className="ss-admin-form__notice ss-admin-form__notice--info">
          Resources are never verified or published automatically upon creation. Review and verify
          each item before publishing it to learners.
        </div>
      )}

      {mode === 'create' ? (
        <fieldset className="ss-admin-form__type-fieldset">
          <legend className="ss-admin-form__label">Resource Type *</legend>
          <div className="ss-admin-form__type-tabs" role="radiogroup" aria-label="Resource Type">
            {ALLOWED_RESOURCE_TYPES.map((typeOption) => {
              const active = effectiveType === typeOption;
              return (
                <button
                  key={typeOption}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={submitting}
                  className={`ss-admin-form__type-tab ${active ? 'ss-admin-form__type-tab--active' : ''}`}
                  onClick={() => handleTypeChange(typeOption)}
                >
                  {RESOURCE_TYPE_LABELS[typeOption]}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <div className="ss-admin-form__grid">
        <div className="ss-admin-form__field ss-admin-form__field--full">
          <label htmlFor="res-title" className="ss-admin-form__label">
            Title *
          </label>
          <input
            id="res-title"
            name="title"
            type="text"
            value={formState.title}
            onChange={(e) => updateField('title', e.target.value)}
            placeholder="Clear descriptive title for learners"
            disabled={submitting}
            required
            className="ss-admin-form__input"
          />
        </div>

        <div className="ss-admin-form__field ss-admin-form__field--full">
          <label htmlFor="res-description" className="ss-admin-form__label">
            Description (optional)
          </label>
          <textarea
            id="res-description"
            name="description"
            rows={2}
            value={formState.description}
            onChange={(e) => updateField('description', e.target.value)}
            placeholder="Short guidance explaining what learners gain from this resource"
            disabled={submitting}
            className="ss-admin-form__textarea"
          />
        </div>

        <div className="ss-admin-form__field">
          <label htmlFor="res-language" className="ss-admin-form__label">
            Language *
          </label>
          <select
            id="res-language"
            name="language"
            value={formState.language}
            onChange={(e) => updateField('language', e.target.value)}
            disabled={submitting}
            className="ss-admin-form__select"
          >
            <option value="en">English (en)</option>
            <option value="hi">Hindi (hi)</option>
          </select>
        </div>

        <div className="ss-admin-form__field">
          <label htmlFor="res-sort-order" className="ss-admin-form__label">
            Display Order
          </label>
          <input
            id="res-sort-order"
            name="sortOrder"
            type="number"
            min="0"
            max="10000"
            value={formState.sortOrder}
            onChange={(e) => updateField('sortOrder', e.target.value)}
            disabled={submitting}
            className="ss-admin-form__input"
          />
        </div>

        <div className="ss-admin-form__field ss-admin-form__field--full">
          <label className="ss-admin-form__checkbox-row" htmlFor="res-is-free">
            <input
              id="res-is-free"
              name="isFree"
              type="checkbox"
              checked={formState.isFree}
              onChange={(e) => updateField('isFree', e.target.checked)}
              disabled={submitting}
            />
            <span>
              <strong>Free public access</strong> — Only verified, free, published resources satisfy student roadmap publication eligibility.
            </span>
          </label>
        </div>
      </div>

      {effectiveType === 'video' ? (
        <div className="ss-admin-form__section">
          <div className="ss-admin-form__field">
            <label htmlFor="res-video-url" className="ss-admin-form__label">
              YouTube Video URL *
            </label>
            <div className="ss-admin-form__url-row">
              <input
                id="res-video-url"
                name="videoUrl"
                type="url"
                value={formState.videoUrl}
                onChange={(e) => updateField('videoUrl', e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                disabled={submitting || previewLoading}
                className="ss-admin-form__input"
              />
              <Button
                type="button"
                variant="secondary"
                loading={previewLoading}
                disabled={submitting}
                onClick={handlePreviewVideo}
              >
                Fetch Metadata
              </Button>
            </div>
            <p className="ss-admin-form__helper">
              Retrieves authoritative thumbnail, channel, duration, and embeddability from the backend YouTube adapter without auto-verifying content.
            </p>
          </div>

          {videoPreviewError ? (
            <p className="ss-admin-form__error" role="alert">
              {videoPreviewError}
            </p>
          ) : null}

          {videoPreview ? (
            <div className="ss-admin-video-preview" aria-live="polite">
              {videoPreview.thumbnailUrl ? (
                <img
                  src={videoPreview.thumbnailUrl}
                  alt={videoPreview.title || 'YouTube video preview'}
                  className="ss-admin-video-preview__thumb"
                />
              ) : null}
              <div className="ss-admin-video-preview__body">
                <p className="ss-admin-video-preview__label">
                  Provider Metadata Preview (Review & Verify Separately After Saving)
                </p>
                <p className="ss-admin-video-preview__title">{videoPreview.title}</p>
                <p className="ss-admin-video-preview__meta">
                  Channel: {videoPreview.channelName || 'Unknown'} · Duration:{' '}
                  {formatVideoDuration(videoPreview.durationSeconds)} · Embeddable:{' '}
                  {videoPreview.embeddable ? 'Yes' : 'No'}
                </p>
                <p className="ss-admin-video-preview__meta">
                  Fetched: {formatAdminTimestamp(videoPreview.metadataFetchedAt)}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {effectiveType === 'note' ? (
        <div className="ss-admin-form__field">
          <label htmlFor="res-note-content" className="ss-admin-form__label">
            Plain-Text Learning Note *
          </label>
          <textarea
            id="res-note-content"
            name="noteContent"
            rows={7}
            value={formState.noteContent}
            onChange={(e) => updateField('noteContent', e.target.value)}
            placeholder="Write structured plain-text study notes (rendered safely without HTML execution)"
            disabled={submitting}
            className="ss-admin-form__textarea ss-admin-form__textarea--mono"
          />
          <p className="ss-admin-form__helper">
            Notes are rendered strictly as plain text up to 20,000 characters. Active scripts or HTML handlers are blocked.
          </p>
        </div>
      ) : null}

      {effectiveType === 'link' ? (
        <div className="ss-admin-form__grid">
          <div className="ss-admin-form__field ss-admin-form__field--full">
            <label htmlFor="res-link-url" className="ss-admin-form__label">
              External Resource URL *
            </label>
            <input
              id="res-link-url"
              name="linkUrl"
              type="url"
              value={formState.linkUrl}
              onChange={(e) => updateField('linkUrl', e.target.value)}
              placeholder="https://developer.mozilla.org/..."
              disabled={submitting}
              className="ss-admin-form__input"
            />
          </div>

          <div className="ss-admin-form__field ss-admin-form__field--full">
            <label htmlFor="res-link-provider" className="ss-admin-form__label">
              Provider Name (optional)
            </label>
            <input
              id="res-link-provider"
              name="linkProvider"
              type="text"
              value={formState.linkProvider}
              onChange={(e) => updateField('linkProvider', e.target.value)}
              placeholder="e.g., Official Docs, MDN Web Docs"
              disabled={submitting}
              className="ss-admin-form__input"
            />
          </div>
        </div>
      ) : null}

      {(effectiveType === 'pdf' || effectiveType === 'image') && mode === 'create' ? (
        <div className="ss-admin-form__field">
          <label htmlFor="res-upload-file" className="ss-admin-form__label">
            Upload {effectiveType === 'pdf' ? 'PDF Document' : 'Image File'} *
          </label>
          <input
            id="res-upload-file"
            name="file"
            type="file"
            accept={
              effectiveType === 'pdf'
                ? '.pdf,application/pdf'
                : '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
            }
            onChange={handleFileChange}
            disabled={submitting}
            className="ss-admin-form__file-input"
          />
          <p className="ss-admin-form__helper">
            {effectiveType === 'pdf'
              ? `Allowed: .pdf up to ${formatByteSize(PDF_MAX_BYTES)} (10,000,000 bytes Cloudinary Free limit).`
              : `Allowed: .jpg, .jpeg, .png, or .webp up to ${formatByteSize(IMAGE_MAX_BYTES)} (5 MiB limit).`}
            {' '}Stored privately via authenticated delivery; never publicly listed.
          </p>
          {selectedFile ? (
            <p className="ss-admin-form__file-meta">
              Selected: <strong>{selectedFile.name}</strong> ({formatByteSize(selectedFile.size)})
            </p>
          ) : null}
          {fileError ? (
            <p className="ss-admin-form__error" role="alert">
              {fileError}
            </p>
          ) : null}
          {submitting ? (
            <p className="ss-admin-form__pending" role="status" aria-live="polite">
              Uploading file and verifying signature on the backend...
            </p>
          ) : null}
        </div>
      ) : null}

      {(effectiveType === 'pdf' || effectiveType === 'image') && mode === 'edit' ? (
        <p className="ss-admin-form__helper">
          Current stored asset: <strong>{resource?.file?.originalName}</strong> (
          {formatByteSize(resource?.file?.sizeBytes)}). Use "Replace File" on the resource card to
          upload a new binary file.
        </p>
      ) : null}

      {validationError || serverError ? (
        <p className="ss-admin-form__error" role="alert">
          {validationError || serverError}
        </p>
      ) : null}

      <div className="ss-admin-form__actions">
        {onCancel ? (
          <Button type="button" variant="secondary" disabled={submitting} onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" variant="primary" loading={submitting}>
          {mode === 'create'
            ? `Save ${RESOURCE_TYPE_LABELS[effectiveType]} Draft`
            : 'Save Resource Updates'}
        </Button>
      </div>
    </form>
  );
}
