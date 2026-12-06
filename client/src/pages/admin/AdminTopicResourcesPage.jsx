import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AdminResourceCard } from '../../components/AdminResourceCard/AdminResourceCard.jsx';
import { AdminResourceForm } from '../../components/AdminResourceForm/AdminResourceForm.jsx';
import { Button } from '../../components/Button/Button.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import {
  createAdminResource,
  deleteAdminResource,
  getAdminTopicResources,
  replaceAdminResourceFile,
  updateAdminResource,
  verifyAdminResource,
} from '../../services/adminService.js';
import {
  ALLOWED_RESOURCE_TYPES,
  RESOURCE_TYPE_LABELS,
  formatTopicDuration,
  isRevisionConflictError,
} from '../../utils/adminDisplay.js';
import './AdminTopicResourcesPage.css';

/**
 * Per-topic resource workspace for creating, previewing, editing, verifying,
 * publishing, unpublishing, replacing binary files, and deleting curated resources.
 */
export function AdminTopicResourcesPage() {
  const { topicId } = useParams();
  const navigate = useNavigate();

  const [loadState, setLoadState] = useState({
    status: 'loading',
    data: null,
    error: null,
  });
  const [typeFilter, setTypeFilter] = useState('all');

  const [formMode, setFormMode] = useState(null); // null | 'create' | 'edit' | 'replaceFile'
  const [activeResource, setActiveResource] = useState(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  const [busyResourceId, setBusyResourceId] = useState(null);
  const [statusFeedback, setStatusFeedback] = useState(null); // { tone: 'success' | 'error' | 'conflict', text: string }

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const [pendingReplace, setPendingReplace] = useState(null); // { resource, file }

  const activeTopicRef = useRef(topicId);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    activeTopicRef.current = topicId;
    setFormMode(null);
    setActiveResource(null);
    setFormError(null);
    setStatusFeedback(null);
    setDeleteTarget(null);
    setDeleteError(null);
    setPendingReplace(null);
    setTypeFilter('all');
  }, [topicId]);

  const loadTopicResources = useCallback(
    async ({ signal, silent = false } = {}) => {
      const requestId = ++requestSeqRef.current;
      const requestedTopicId = topicId;

      if (!silent) {
        setLoadState({ status: 'loading', data: null, error: null });
      }

      try {
        const result = await getAdminTopicResources(requestedTopicId, { signal });
        if (
          signal?.aborted ||
          activeTopicRef.current !== requestedTopicId ||
          requestSeqRef.current !== requestId
        ) {
          return null;
        }
        setLoadState({ status: 'success', data: result, error: null });
        return result;
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          return null;
        }
        if (
          activeTopicRef.current !== requestedTopicId ||
          requestSeqRef.current !== requestId
        ) {
          return null;
        }
        if (!silent) {
          const nextStatus = err?.status === 404 || err?.status === 400 ? 'unavailable' : 'error';
          setLoadState({ status: nextStatus, data: null, error: err });
        } else {
          setStatusFeedback({
            tone: 'error',
            text: err?.message || 'Unable to refresh topic resources.',
          });
        }
        return null;
      }
    },
    [topicId],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadTopicResources({ signal: controller.signal });
    return () => controller.abort();
  }, [loadTopicResources]);

  const handleActionFailure = async (err, fallbackMessage) => {
    if (isRevisionConflictError(err)) {
      setStatusFeedback({
        tone: 'conflict',
        text:
          err?.message ||
          'Another administrator updated this resource. Reloaded the latest revision for review.',
      });
      setFormError(err?.message || 'Stale revision detected. Please review refreshed details.');
      await loadTopicResources({ silent: true });
      return;
    }
    const message = err?.message || fallbackMessage;
    setStatusFeedback({ tone: 'error', text: message });
    setFormError(message);
  };

  const handleCreateSubmit = async (payload) => {
    if (formSubmitting) return;
    const requestedTopicId = topicId;
    setFormSubmitting(true);
    setFormError(null);
    setStatusFeedback(null);

    try {
      const created = await createAdminResource(requestedTopicId, payload);
      if (activeTopicRef.current !== requestedTopicId) return;
      setFormMode(null);
      setActiveResource(null);
      setStatusFeedback({
        tone: 'success',
        text: `Saved "${created?.resource?.title || 'resource'}" as an unverified draft.`,
      });
      await loadTopicResources({ silent: true });
    } catch (err) {
      if (activeTopicRef.current !== requestedTopicId) return;
      await handleActionFailure(err, 'Unable to create resource.');
    } finally {
      if (activeTopicRef.current === requestedTopicId) {
        setFormSubmitting(false);
      }
    }
  };

  const handleEditSubmit = async ({ resource, payload }) => {
    if (formSubmitting) return;
    const requestedTopicId = topicId;
    setFormSubmitting(true);
    setFormError(null);
    setStatusFeedback(null);

    try {
      const updated = await updateAdminResource(resource.id, payload);
      if (activeTopicRef.current !== requestedTopicId) return;
      setFormMode(null);
      setActiveResource(null);
      setStatusFeedback({
        tone: 'success',
        text: `Updated "${updated?.resource?.title || resource.title}" (revision ${
          updated?.resource?.contentRevision ?? resource.contentRevision
        }).`,
      });
      await loadTopicResources({ silent: true });
    } catch (err) {
      if (activeTopicRef.current !== requestedTopicId) return;
      await handleActionFailure(err, 'Unable to save resource changes.');
    } finally {
      if (activeTopicRef.current === requestedTopicId) {
        setFormSubmitting(false);
      }
    }
  };

  const handleConfirmReplaceFile = async () => {
    if (!pendingReplace || formSubmitting) return;
    const { resource, file } = pendingReplace;
    const requestedTopicId = topicId;
    setFormSubmitting(true);
    setFormError(null);
    setStatusFeedback(null);

    try {
      const replaced = await replaceAdminResourceFile(resource.id, {
        file,
        contentRevision: resource.contentRevision,
      });
      if (activeTopicRef.current !== requestedTopicId) return;
      setPendingReplace(null);
      setFormMode(null);
      setActiveResource(null);
      setStatusFeedback({
        tone: 'success',
        text: `Replaced file for "${replaced?.resource?.title || resource.title}" (now revision ${
          replaced?.resource?.contentRevision
        }; verification cleared until re-verified).`,
      });
      await loadTopicResources({ silent: true });
    } catch (err) {
      if (activeTopicRef.current !== requestedTopicId) return;
      setPendingReplace(null);
      await handleActionFailure(err, 'Unable to replace binary file.');
    } finally {
      if (activeTopicRef.current === requestedTopicId) {
        setFormSubmitting(false);
      }
    }
  };

  const handleVerify = async (resource) => {
    if (busyResourceId) return;
    const requestedTopicId = topicId;
    setBusyResourceId(resource.id);
    setStatusFeedback(null);

    try {
      const verified = await verifyAdminResource(resource.id, {
        contentRevision: resource.contentRevision,
      });
      if (activeTopicRef.current !== requestedTopicId) return;
      setStatusFeedback({
        tone: 'success',
        text: `Verified "${verified?.resource?.title || resource.title}" (revision ${
          verified?.resource?.contentRevision
        }). You can now publish it.`,
      });
      await loadTopicResources({ silent: true });
    } catch (err) {
      if (activeTopicRef.current !== requestedTopicId) return;
      await handleActionFailure(err, 'Unable to verify resource.');
    } finally {
      if (activeTopicRef.current === requestedTopicId) {
        setBusyResourceId(null);
      }
    }
  };

  const handleTogglePublish = async (resource, nextPublished) => {
    if (busyResourceId) return;
    const requestedTopicId = topicId;
    setBusyResourceId(resource.id);
    setStatusFeedback(null);

    try {
      await updateAdminResource(resource.id, {
        published: nextPublished,
        contentRevision: resource.contentRevision,
      });
      if (activeTopicRef.current !== requestedTopicId) return;
      setStatusFeedback({
        tone: 'success',
        text: nextPublished
          ? `Published "${resource.title}" cleanly.`
          : `Unpublished "${resource.title}".`,
      });
      await loadTopicResources({ silent: true });
    } catch (err) {
      if (activeTopicRef.current !== requestedTopicId) return;
      await handleActionFailure(err, 'Unable to update publication state.');
    } finally {
      if (activeTopicRef.current === requestedTopicId) {
        setBusyResourceId(null);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) return;
    const requestedTopicId = topicId;
    setDeleteLoading(true);
    setDeleteError(null);
    setStatusFeedback(null);

    try {
      await deleteAdminResource(deleteTarget.id, {
        contentRevision: deleteTarget.contentRevision,
      });
      if (activeTopicRef.current !== requestedTopicId) return;
      const deletedTitle = deleteTarget.title;
      if (activeResource?.id === deleteTarget.id) {
        setFormMode(null);
        setActiveResource(null);
      }
      setDeleteTarget(null);
      setStatusFeedback({
        tone: 'success',
        text: `Deleted "${deletedTitle}". Career eligibility has updated dynamically.`,
      });
      await loadTopicResources({ silent: true });
    } catch (err) {
      if (activeTopicRef.current !== requestedTopicId) return;
      if (isRevisionConflictError(err)) {
        setDeleteTarget(null);
        await handleActionFailure(err, 'Resource changed concurrently before deletion.');
      } else {
        setDeleteError(err?.message || 'Unable to delete resource.');
      }
    } finally {
      if (activeTopicRef.current === requestedTopicId) {
        setDeleteLoading(false);
      }
    }
  };

  const resources = loadState.data?.resources || [];
  const filteredResources = useMemo(() => {
    if (typeFilter === 'all') {
      return resources;
    }
    return resources.filter((res) => res.type === typeFilter);
  }, [resources, typeFilter]);

  if (loadState.status === 'loading') {
    return (
      <div className="ss-admin-topic-res">
        <StateMessage
          status="loading"
          title="Loading topic resources"
          message={`Loading canonical topic details and curated resources for ${topicId}.`}
        />
      </div>
    );
  }

  if (loadState.status === 'unavailable') {
    return (
      <div className="ss-admin-topic-res">
        <StateMessage
          status="empty"
          title="Canonical topic unavailable"
          message={loadState.error?.message || `No canonical topic exists with identifier "${topicId}".`}
          actionLabel="Back to Topic Library"
          onAction={() => navigate('/admin/topics')}
        />
      </div>
    );
  }

  if (loadState.status === 'error') {
    return (
      <div className="ss-admin-topic-res">
        <StateMessage
          status="error"
          title="Unable to load topic resources"
          message={loadState.error?.message || 'Failed to retrieve resources for this topic.'}
          actionLabel="Retry"
          onAction={() => loadTopicResources()}
        />
      </div>
    );
  }

  const { topic, usageCount, usedInCareers = [], summary = {} } = loadState.data;

  return (
    <div className="ss-admin-topic-res">
      <nav aria-label="Breadcrumb" className="ss-admin-topic-res__breadcrumb">
        <Link to="/admin/topics">Topic Library</Link>
        <span aria-hidden="true">/</span>
        <span>{topic.id}</span>
      </nav>

      <header className="ss-admin-topic-res__header">
        <div>
          <div className="ss-admin-topic-res__meta-pills">
            <code className="ss-admin-topic-res__code">{topic.id}</code>
            <span className="ss-admin-topic-res__pill">{topic.level}</span>
            <span className="ss-admin-topic-res__pill">
              {formatTopicDuration(topic.estimatedMinutes)}
            </span>
            <span className="ss-admin-topic-res__pill">
              Reused in {usageCount} {usageCount === 1 ? 'career' : 'careers'}
            </span>
          </div>
          <h1 className="ss-admin-topic-res__title">{topic.title}</h1>
          {topic.scopeSummary ? (
            <p className="ss-admin-topic-res__desc">{topic.scopeSummary}</p>
          ) : null}
        </div>

        <div className="ss-admin-topic-res__header-actions">
          <Button variant="secondary" size="sm" onClick={() => loadTopicResources({ silent: true })}>
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setFormMode('create');
              setActiveResource(null);
              setFormError(null);
            }}
          >
            Add Resource
          </Button>
        </div>
      </header>

      <section
        aria-label="Shared canonical topic impact notice"
        className="ss-admin-topic-res__reuse-banner"
      >
        <p className="ss-admin-topic-res__reuse-title">
          Shared Canonical Resource Scope ({usageCount}{' '}
          {usageCount === 1 ? 'career path' : 'career paths'})
        </p>
        <p className="ss-admin-topic-res__reuse-copy">
          Changes here apply everywhere this canonical topic appears without duplicating records:
          {' '}
          {usedInCareers.length > 0
            ? usedInCareers.map((c) => c.title).join(', ')
            : 'No career assignments'}
          . Student roadmap progress and enrollments are never deleted by resource edits.
        </p>
      </section>

      <section aria-label="Topic resource readiness counts" className="ss-admin-topic-res__stats">
        <div className="ss-admin-topic-res__stat">
          <span className="ss-admin-topic-res__stat-label">Total</span>
          <strong className="ss-admin-topic-res__stat-val">{summary.totalCount || 0}</strong>
        </div>
        <div className="ss-admin-topic-res__stat">
          <span className="ss-admin-topic-res__stat-label">Verified</span>
          <strong className="ss-admin-topic-res__stat-val">{summary.verifiedCount || 0}</strong>
        </div>
        <div className="ss-admin-topic-res__stat">
          <span className="ss-admin-topic-res__stat-label">Published</span>
          <strong className="ss-admin-topic-res__stat-val">{summary.publishedCount || 0}</strong>
        </div>
        <div className="ss-admin-topic-res__stat">
          <span className="ss-admin-topic-res__stat-label">Student Eligible</span>
          <strong className="ss-admin-topic-res__stat-val">
            {summary.verifiedEligibleCount || 0}
          </strong>
        </div>
      </section>

      {statusFeedback ? (
        <div
          role={statusFeedback.tone === 'success' ? 'status' : 'alert'}
          aria-live={statusFeedback.tone === 'success' ? 'polite' : 'assertive'}
          className={`ss-admin-topic-res__alert ss-admin-topic-res__alert--${statusFeedback.tone}`}
        >
          {statusFeedback.text}
        </div>
      ) : null}

      {formMode ? (
        <AdminResourceForm
          mode={formMode}
          topicId={topic.id}
          resource={activeResource}
          submitting={formSubmitting}
          serverError={formError}
          onSubmitCreate={handleCreateSubmit}
          onSubmitEdit={handleEditSubmit}
          onSubmitReplaceFile={({ resource, file }) => setPendingReplace({ resource, file })}
          onCancel={() => {
            setFormMode(null);
            setActiveResource(null);
            setFormError(null);
          }}
        />
      ) : null}

      <section aria-label="Curated resources list" className="ss-admin-topic-res__list-section">
        <div className="ss-admin-topic-res__list-header">
          <h2 className="ss-admin-topic-res__list-title">
            Resources ({filteredResources.length})
          </h2>
          <div className="ss-admin-topic-res__type-filters" role="group" aria-label="Filter by resource type">
            <button
              type="button"
              className={`ss-admin-topic-res__filter-btn ${
                typeFilter === 'all' ? 'ss-admin-topic-res__filter-btn--active' : ''
              }`}
              onClick={() => setTypeFilter('all')}
              aria-pressed={typeFilter === 'all'}
            >
              All ({resources.length})
            </button>
            {ALLOWED_RESOURCE_TYPES.map((typeOption) => (
              <button
                key={typeOption}
                type="button"
                className={`ss-admin-topic-res__filter-btn ${
                  typeFilter === typeOption ? 'ss-admin-topic-res__filter-btn--active' : ''
                }`}
                onClick={() => setTypeFilter(typeOption)}
                aria-pressed={typeFilter === typeOption}
              >
                {RESOURCE_TYPE_LABELS[typeOption]} ({summary.byType?.[typeOption] || 0})
              </button>
            ))}
          </div>
        </div>

        {filteredResources.length === 0 ? (
          <StateMessage
            status="empty"
            title={
              resources.length === 0
                ? 'No resources created for this topic yet'
                : 'No resources match this type filter'
            }
            message={
              resources.length === 0
                ? 'Use "Add Resource" to curate a video, note, link, PDF, or image for learners.'
                : 'Choose "All" to see every resource under this canonical topic.'
            }
            actionLabel={resources.length === 0 ? 'Add First Resource' : 'Show All Types'}
            onAction={() => {
              if (resources.length === 0) {
                setFormMode('create');
                setActiveResource(null);
              } else {
                setTypeFilter('all');
              }
            }}
          />
        ) : (
          <div className="ss-admin-topic-res__cards">
            {filteredResources.map((res) => (
              <AdminResourceCard
                key={res.id}
                resource={res}
                busy={Boolean(busyResourceId === res.id || formSubmitting || deleteLoading)}
                onEdit={(target) => {
                  setFormMode('edit');
                  setActiveResource(target);
                  setFormError(null);
                  setStatusFeedback(null);
                }}
                onReplaceFile={(target) => {
                  setFormMode('replaceFile');
                  setActiveResource(target);
                  setFormError(null);
                  setStatusFeedback(null);
                }}
                onVerify={handleVerify}
                onTogglePublish={handleTogglePublish}
                onRequestDelete={(target) => {
                  setDeleteTarget(target);
                  setDeleteError(null);
                }}
              />
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Curated Resource?"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" (revision ${deleteTarget.contentRevision}) from canonical topic ${topic.id}? ${
                deleteTarget.type === 'pdf' || deleteTarget.type === 'image'
                  ? 'Its private Cloudinary asset will also be deleted cleanly. '
                  : ''
              }If no other verified free published resource covers this topic, affected careers (${
                usedInCareers.map((c) => c.title).join(', ') || 'none'
              }) will automatically hide until coverage is restored.`
            : ''
        }
        confirmLabel="Delete Resource"
        confirmVariant="danger"
        loading={deleteLoading}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleteLoading) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingReplace)}
        title="Confirm File Replacement"
        message={
          pendingReplace
            ? `Replace the stored ${pendingReplace.resource.type.toUpperCase()} file for "${
                pendingReplace.resource.title
              }" with "${pendingReplace.file?.name}"? Replacing the file clears existing verification and unpublishes the resource until re-verified.`
            : ''
        }
        confirmLabel="Replace File"
        confirmVariant="primary"
        loading={formSubmitting}
        error={formError}
        onConfirm={handleConfirmReplaceFile}
        onCancel={() => {
          if (!formSubmitting) {
            setPendingReplace(null);
          }
        }}
      />
    </div>
  );
}
