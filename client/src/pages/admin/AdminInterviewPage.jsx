import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AdminInterviewCard } from '../../components/AdminInterviewCard/AdminInterviewCard.jsx';
import { AdminInterviewForm } from '../../components/AdminInterviewForm/AdminInterviewForm.jsx';
import { Button } from '../../components/Button/Button.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import {
  createAdminInterviewItem,
  deleteAdminInterviewItem,
  getAdminCareerInterview,
  getAdminCareers,
  updateAdminInterviewItem,
} from '../../services/adminService.js';
import { isRevisionConflictError } from '../../utils/adminDisplay.js';
import './AdminInterviewPage.css';

/**
 * Filter interview items while strictly preserving the backend deterministic sortOrder sequence.
 */
function filterInterviewItems(items, { searchText, kindFilter, statusFilter }) {
  const query = searchText.trim().toLowerCase();

  return items.filter((item) => {
    if (kindFilter !== 'all' && item.kind !== kindFilter) {
      return false;
    }
    if (statusFilter === 'published' && !item.published) {
      return false;
    }
    if (statusFilter === 'draft' && item.published) {
      return false;
    }
    if (!query) {
      return true;
    }

    const haystack = [
      item.question,
      item.explanation,
      item.kind === 'mcq' ? (item.options || []).join(' ') : item.answer,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return haystack.includes(query);
  });
}

/**
 * Admin Interview Preparation management workspace for career-level MCQs and Study Q&As.
 */
export function AdminInterviewPage() {
  const { refreshSession } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [careersState, setCareersState] = useState({
    status: 'loading',
    careers: [],
    error: null,
  });

  const [selectedCareerId, setSelectedCareerId] = useState(() => searchParams.get('careerId') || '');

  const [inventoryState, setInventoryState] = useState({
    status: 'idle', // idle | loading | success | unavailable | error
    data: null,
    error: null,
  });

  const [searchText, setSearchText] = useState('');
  const [kindFilter, setKindFilter] = useState('all'); // all | mcq | qa
  const [statusFilter, setStatusFilter] = useState('all'); // all | published | draft

  const [formMode, setFormMode] = useState(null); // null | 'create' | 'edit'
  const [activeItem, setActiveItem] = useState(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [conflictRefreshCandidate, setConflictRefreshCandidate] = useState(null);

  const [busyItemId, setBusyItemId] = useState(null);
  const [statusFeedback, setStatusFeedback] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const activeCareerRef = useRef(selectedCareerId);
  const careersReqSeqRef = useRef(0);
  const inventoryReqSeqRef = useRef(0);

  useEffect(() => {
    activeCareerRef.current = selectedCareerId;
  }, [selectedCareerId]);

  const loadCareers = useCallback(
    async ({ signal } = {}) => {
      const seq = ++careersReqSeqRef.current;
      setCareersState({ status: 'loading', careers: [], error: null });

      try {
        const result = await getAdminCareers({ signal });
        if (signal?.aborted || careersReqSeqRef.current !== seq) {
          return;
        }
        const list = Array.isArray(result?.careers) ? result.careers : [];
        setCareersState({ status: 'success', careers: list, error: null });

        setSelectedCareerId((prev) => {
          if (prev && list.some((career) => career.id === prev)) {
            return prev;
          }
          return list[0]?.id || '';
        });
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted || careersReqSeqRef.current !== seq) {
          return;
        }
        if (err?.status === 401) {
          await refreshSession();
          return;
        }
        setCareersState({
          status: 'error',
          careers: [],
          error: err,
        });
      }
    },
    [refreshSession],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadCareers({ signal: controller.signal });
    return () => controller.abort();
  }, [loadCareers]);

  const loadCareerInterview = useCallback(
    async (targetCareerId, { signal, silent = false } = {}) => {
      if (!targetCareerId) {
        setInventoryState({ status: 'idle', data: null, error: null });
        return null;
      }

      const seq = ++inventoryReqSeqRef.current;
      if (!silent) {
        setInventoryState({ status: 'loading', data: null, error: null });
      }

      try {
        const result = await getAdminCareerInterview(targetCareerId, { signal });
        if (
          signal?.aborted ||
          activeCareerRef.current !== targetCareerId ||
          inventoryReqSeqRef.current !== seq
        ) {
          return null;
        }
        setInventoryState({ status: 'success', data: result, error: null });
        return result;
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          return null;
        }
        if (
          activeCareerRef.current !== targetCareerId ||
          inventoryReqSeqRef.current !== seq
        ) {
          return null;
        }
        if (err?.status === 401) {
          await refreshSession();
          return null;
        }
        if (!silent) {
          const nextStatus = err?.status === 404 || err?.status === 400 ? 'unavailable' : 'error';
          setInventoryState({ status: nextStatus, data: null, error: err });
        } else {
          setStatusFeedback({
            tone: 'error',
            text: err?.message || 'Unable to refresh interview inventory.',
          });
        }
        return null;
      }
    },
    [refreshSession],
  );

  useEffect(() => {
    if (careersState.status !== 'success' || !selectedCareerId) {
      return undefined;
    }

    const controller = new AbortController();
    loadCareerInterview(selectedCareerId, { signal: controller.signal });
    return () => controller.abort();
  }, [careersState.status, selectedCareerId, loadCareerInterview]);

  const handleSelectCareer = (nextCareerId) => {
    if (nextCareerId === selectedCareerId) {
      return;
    }
    setSelectedCareerId(nextCareerId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextCareerId) {
        next.set('careerId', nextCareerId);
      } else {
        next.delete('careerId');
      }
      return next;
    });
    setFormMode(null);
    setActiveItem(null);
    setFormError(null);
    setConflictRefreshCandidate(null);
    setStatusFeedback(null);
    setDeleteTarget(null);
    setDeleteError(null);
    setSearchText('');
    setKindFilter('all');
    setStatusFilter('all');
  };

  const handleActionFailure = async (err, fallbackMessage, { editedItemId = null } = {}) => {
    if (err?.status === 401) {
      await refreshSession();
      return;
    }

    if (isRevisionConflictError(err)) {
      const targetCareerId = activeCareerRef.current;
      const freshData = await loadCareerInterview(targetCareerId, { silent: true });
      const freshItem =
        editedItemId && Array.isArray(freshData?.items)
          ? freshData.items.find((entry) => entry.id === editedItemId) || null
          : null;

      setConflictRefreshCandidate(freshItem);
      setStatusFeedback({
        tone: 'conflict',
        text:
          err?.message ||
          'Another administrator updated or removed this item. Latest server inventory has been loaded.',
      });

      if (editedItemId) {
        setFormError(
          freshItem
            ? `Revision conflict detected (latest server revision is v${freshItem.contentRevision}). Your unsaved form text was preserved—review the latest server item below or load it into the editor before retrying.`
            : 'Revision conflict detected: this question was deleted concurrently by another administrator. Your unsaved text is preserved so you can copy it or close the editor.',
        );
      }
      return;
    }

    const message = err?.message || fallbackMessage;
    setStatusFeedback({ tone: 'error', text: message });
    setFormError(message);
  };

  const handleCreateSubmit = async (payload) => {
    if (formSubmitting || !selectedCareerId) return;
    const requestedCareerId = selectedCareerId;
    setFormSubmitting(true);
    setFormError(null);
    setConflictRefreshCandidate(null);
    setStatusFeedback(null);

    try {
      const created = await createAdminInterviewItem(requestedCareerId, payload);
      if (activeCareerRef.current !== requestedCareerId) return;

      setFormMode(null);
      setActiveItem(null);
      setStatusFeedback({
        tone: 'success',
        text: `Saved draft ${
          created?.item?.kind === 'mcq' ? 'MCQ' : 'Study Q&A'
        } (revision v${created?.item?.contentRevision ?? 1}). Publish it when ready for students.`,
      });
      await loadCareerInterview(requestedCareerId, { silent: true });
    } catch (err) {
      if (activeCareerRef.current !== requestedCareerId) return;
      await handleActionFailure(err, 'Unable to create interview item.');
    } finally {
      if (activeCareerRef.current === requestedCareerId) {
        setFormSubmitting(false);
      }
    }
  };

  const handleEditSubmit = async ({ item, payload }) => {
    if (formSubmitting || !selectedCareerId) return;
    const requestedCareerId = selectedCareerId;
    setFormSubmitting(true);
    setFormError(null);
    setConflictRefreshCandidate(null);
    setStatusFeedback(null);

    try {
      const updated = await updateAdminInterviewItem(item.id, payload);
      if (activeCareerRef.current !== requestedCareerId) return;

      const updatedItem = updated?.item;
      const quizNote =
        updatedItem?.kind === 'mcq' && updatedItem?.published
          ? ` Active student quizRevision updated (${updated?.quizRevision?.slice(0, 8) || 'updated'}).`
          : '';

      setFormMode(null);
      setActiveItem(null);
      setStatusFeedback({
        tone: 'success',
        text: `Saved changes to ${
          updatedItem?.kind === 'mcq' ? 'MCQ' : 'Study Q&A'
        } (revision v${updatedItem?.contentRevision ?? item.contentRevision}).${quizNote}`,
      });
      await loadCareerInterview(requestedCareerId, { silent: true });
    } catch (err) {
      if (activeCareerRef.current !== requestedCareerId) return;
      await handleActionFailure(err, 'Unable to save interview item changes.', {
        editedItemId: item.id,
      });
    } finally {
      if (activeCareerRef.current === requestedCareerId) {
        setFormSubmitting(false);
      }
    }
  };

  const handleTogglePublish = async (item, nextPublished) => {
    if (busyItemId || !selectedCareerId) return;
    const requestedCareerId = selectedCareerId;
    setBusyItemId(item.id);
    setStatusFeedback(null);
    setConflictRefreshCandidate(null);

    try {
      const updated = await updateAdminInterviewItem(item.id, {
        contentRevision: item.contentRevision,
        published: nextPublished,
      });
      if (activeCareerRef.current !== requestedCareerId) return;

      if (activeItem?.id === item.id && updated?.item) {
        setActiveItem(updated.item);
      }

      const mcqNotice =
        item.kind === 'mcq'
          ? ` Student quizRevision updated cleanly.`
          : '';
      setStatusFeedback({
        tone: 'success',
        text: nextPublished
          ? `Published ${item.kind === 'mcq' ? 'MCQ' : 'Study Q&A'} (v${
              updated?.item?.contentRevision ?? item.contentRevision
            }).${mcqNotice}`
          : `Unpublished ${item.kind === 'mcq' ? 'MCQ' : 'Study Q&A'} (v${
              updated?.item?.contentRevision ?? item.contentRevision
            }).${mcqNotice}`,
      });
      await loadCareerInterview(requestedCareerId, { silent: true });
    } catch (err) {
      if (activeCareerRef.current !== requestedCareerId) return;
      await handleActionFailure(err, 'Unable to update publication status.');
    } finally {
      if (activeCareerRef.current === requestedCareerId) {
        setBusyItemId(null);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading || !selectedCareerId) return;
    const requestedCareerId = selectedCareerId;
    setDeleteLoading(true);
    setDeleteError(null);
    setStatusFeedback(null);

    try {
      await deleteAdminInterviewItem(deleteTarget.id, {
        contentRevision: deleteTarget.contentRevision,
      });
      if (activeCareerRef.current !== requestedCareerId) return;

      if (activeItem?.id === deleteTarget.id) {
        setFormMode(null);
        setActiveItem(null);
        setFormError(null);
        setConflictRefreshCandidate(null);
      }

      const deletedLabel = deleteTarget.kind === 'mcq' ? 'MCQ' : 'Study Q&A';
      const deletedWasPublishedMcq = deleteTarget.kind === 'mcq' && deleteTarget.published;
      setDeleteTarget(null);
      setStatusFeedback({
        tone: 'success',
        text: `Deleted ${deletedLabel} cleanly.${
          deletedWasPublishedMcq ? ' Student quizRevision updated dynamically.' : ''
        }`,
      });
      await loadCareerInterview(requestedCareerId, { silent: true });
    } catch (err) {
      if (activeCareerRef.current !== requestedCareerId) return;
      if (err?.status === 401) {
        setDeleteTarget(null);
        await refreshSession();
        return;
      }
      if (isRevisionConflictError(err)) {
        setDeleteTarget(null);
        await handleActionFailure(err, 'Question changed concurrently before deletion.');
      } else {
        setDeleteError(err?.message || 'Unable to delete interview question.');
      }
    } finally {
      if (activeCareerRef.current === requestedCareerId) {
        setDeleteLoading(false);
      }
    }
  };

  const selectedCareerMeta = useMemo(
    () => careersState.careers.find((career) => career.id === selectedCareerId) || null,
    [careersState.careers, selectedCareerId],
  );

  const items = inventoryState.data?.items || [];
  const filteredItems = useMemo(
    () => filterInterviewItems(items, { searchText, kindFilter, statusFilter }),
    [items, searchText, kindFilter, statusFilter],
  );

  if (careersState.status === 'loading') {
    return (
      <div className="ss-admin-iv">
        <StateMessage
          status="loading"
          title="Loading careers for interview curation"
          message="Retrieving published and unpublished career tracks."
        />
      </div>
    );
  }

  if (careersState.status === 'error') {
    return (
      <div className="ss-admin-iv">
        <StateMessage
          status="error"
          title="Unable to load career directory"
          message={careersState.error?.message || 'Failed to retrieve admin career inventory.'}
          actionLabel="Retry"
          onAction={() => loadCareers()}
        />
      </div>
    );
  }

  if (careersState.careers.length === 0) {
    return (
      <div className="ss-admin-iv">
        <StateMessage
          status="empty"
          title="No careers available"
          message="Create or seed at least one career track before adding interview questions."
        />
      </div>
    );
  }

  const careerInfo = inventoryState.data?.career || selectedCareerMeta;
  const summary = inventoryState.data?.summary || {};
  const quizRevision = inventoryState.data?.quizRevision || '';
  const hasActiveFilters =
    Boolean(searchText.trim()) || kindFilter !== 'all' || statusFilter !== 'all';

  return (
    <div className="ss-admin-iv">
      <header className="ss-admin-iv__header">
        <div>
          <p className="ss-admin-iv__eyebrow">Career Interview Authoring</p>
          <h1 className="ss-admin-iv__title">Interview Preparation Manager</h1>
          <p className="ss-admin-iv__subtitle">
            Curate career-level multiple-choice quizzes (MCQ) and study Q&amp;As independently of
            student progress or roadmap structure.
          </p>
        </div>

        <div className="ss-admin-iv__career-picker">
          <label htmlFor="admin-interview-career-select" className="ss-admin-iv__select-label">
            Target Career
          </label>
          <select
            id="admin-interview-career-select"
            value={selectedCareerId}
            onChange={(e) => handleSelectCareer(e.target.value)}
            className="ss-admin-iv__select"
          >
            {careersState.careers.map((career) => {
              const availabilityLabel = career.publicationEligibility?.eligible
                ? 'Published'
                : career.publishedRoadmapId
                  ? 'Unavailable'
                  : 'Unpublished / Draft';
              return (
                <option key={career.id} value={career.id}>
                  {career.title} ({availabilityLabel})
                </option>
              );
            })}
          </select>
        </div>
      </header>

      {inventoryState.status === 'loading' ? (
        <StateMessage
          status="loading"
          title="Loading career interview bank"
          message={`Fetching MCQs and Q&A items for ${careerInfo?.title || 'selected career'}.`}
        />
      ) : inventoryState.status === 'unavailable' ? (
        <StateMessage
          status="empty"
          title="Career unavailable"
          message={inventoryState.error?.message || 'The selected career could not be found.'}
          actionLabel="Reload Career List"
          onAction={() => loadCareers()}
        />
      ) : inventoryState.status === 'error' ? (
        <StateMessage
          status="error"
          title="Unable to load interview questions"
          message={inventoryState.error?.message || 'Failed to retrieve interview inventory.'}
          actionLabel="Retry"
          onAction={() => loadCareerInterview(selectedCareerId)}
        />
      ) : inventoryState.status === 'success' ? (
        <>
          <section aria-label="Career interview context" className="ss-admin-iv__context-bar">
            <div className="ss-admin-iv__context-info">
              <div className="ss-admin-iv__pills">
                <span
                  className={`ss-admin-iv-pill ${
                    careerInfo?.published
                      ? 'ss-admin-iv-pill--success'
                      : 'ss-admin-iv-pill--neutral'
                  }`}
                >
                  {careerInfo?.published ? 'Career Published' : 'Career Unpublished / Draft'}
                </span>
                <code className="ss-admin-iv-pill ss-admin-iv-pill--mono">
                  /{careerInfo?.slug}
                </code>
                <code className="ss-admin-iv-pill ss-admin-iv-pill--mono">
                  quizRevision {quizRevision ? quizRevision.slice(0, 12) : 'empty'}
                </code>
              </div>
              <p className="ss-admin-iv__context-note">
                Editing, reordering, publishing, unpublishing, or deleting{' '}
                <strong>published MCQs</strong> updates <code>quizRevision</code> so active student
                quizzes stay consistent. Draft edits and Q&amp;As never affect student progress or
                enrollments.
              </p>
            </div>

            <div className="ss-admin-iv__context-actions">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => loadCareerInterview(selectedCareerId, { silent: true })}
              >
                Refresh
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setFormMode('create');
                  setActiveItem(null);
                  setFormError(null);
                  setConflictRefreshCandidate(null);
                }}
              >
                + Add Question
              </Button>
            </div>
          </section>

          <section aria-label="Interview inventory statistics" className="ss-admin-iv__stats">
            <div className="ss-admin-iv__stat">
              <span className="ss-admin-iv__stat-label">Total Questions</span>
              <strong className="ss-admin-iv__stat-val">{summary.totalCount ?? 0}</strong>
            </div>
            <div className="ss-admin-iv__stat">
              <span className="ss-admin-iv__stat-label">Published (Student Visible)</span>
              <strong className="ss-admin-iv__stat-val">{summary.publishedCount ?? 0}</strong>
            </div>
            <div className="ss-admin-iv__stat">
              <span className="ss-admin-iv__stat-label">MCQs (Published / Total)</span>
              <strong className="ss-admin-iv__stat-val">
                {summary.publishedMcqCount ?? 0} / {summary.mcqCount ?? 0}
              </strong>
            </div>
            <div className="ss-admin-iv__stat">
              <span className="ss-admin-iv__stat-label">Study Q&amp;A (Published / Total)</span>
              <strong className="ss-admin-iv__stat-val">
                {summary.publishedQaCount ?? 0} / {summary.qaCount ?? 0}
              </strong>
            </div>
          </section>

          {statusFeedback ? (
            <div
              role={statusFeedback.tone === 'success' ? 'status' : 'alert'}
              aria-live={statusFeedback.tone === 'success' ? 'polite' : 'assertive'}
              className={`ss-admin-iv__alert ss-admin-iv__alert--${statusFeedback.tone}`}
            >
              <span>{statusFeedback.text}</span>
              {conflictRefreshCandidate && formMode === 'edit' ? (
                <div className="ss-admin-iv__conflict-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setActiveItem(conflictRefreshCandidate);
                      setFormError(null);
                      setConflictRefreshCandidate(null);
                    }}
                  >
                    Load Latest Server Version (v{conflictRefreshCandidate.contentRevision})
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {formMode ? (
            <AdminInterviewForm
              mode={formMode}
              career={careerInfo}
              item={activeItem}
              submitting={formSubmitting}
              serverError={formError}
              onSubmitCreate={handleCreateSubmit}
              onSubmitEdit={handleEditSubmit}
              onCancel={() => {
                setFormMode(null);
                setActiveItem(null);
                setFormError(null);
                setConflictRefreshCandidate(null);
              }}
            />
          ) : null}

          <section aria-label="Interview questions list" className="ss-admin-iv__list-section">
            <div className="ss-admin-iv__toolbar">
              <div className="ss-admin-iv__search-wrap">
                <label htmlFor="admin-iv-search" className="ss-admin-iv__sr-only">
                  Search interview questions
                </label>
                <input
                  id="admin-iv-search"
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search question, answer, option, or explanation..."
                  className="ss-admin-iv__search-input"
                />
              </div>

              <div className="ss-admin-iv__filter-groups">
                <div className="ss-admin-iv__filter-pills" role="group" aria-label="Filter by type">
                  {[
                    { value: 'all', label: 'All Types' },
                    { value: 'mcq', label: 'MCQ' },
                    { value: 'qa', label: 'Study Q&A' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`ss-admin-iv__filter-btn ${
                        kindFilter === opt.value ? 'ss-admin-iv__filter-btn--active' : ''
                      }`}
                      onClick={() => setKindFilter(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div
                  className="ss-admin-iv__filter-pills"
                  role="group"
                  aria-label="Filter by publication status"
                >
                  {[
                    { value: 'all', label: 'All Status' },
                    { value: 'published', label: 'Published' },
                    { value: 'draft', label: 'Drafts' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`ss-admin-iv__filter-btn ${
                        statusFilter === opt.value ? 'ss-admin-iv__filter-btn--active' : ''
                      }`}
                      onClick={() => setStatusFilter(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {items.length === 0 ? (
              <StateMessage
                status="empty"
                title="No interview questions yet"
                message={`Create your first MCQ or Study Q&A for ${careerInfo?.title}. New drafts remain hidden from students until published.`}
                actionLabel="Create First Question"
                onAction={() => {
                  setFormMode('create');
                  setActiveItem(null);
                  setFormError(null);
                }}
              />
            ) : filteredItems.length === 0 ? (
              <StateMessage
                status="empty"
                title="No questions match your filters"
                message="Try adjusting your search query, type filter, or publication filter."
                actionLabel={hasActiveFilters ? 'Reset Filters' : undefined}
                onAction={
                  hasActiveFilters
                    ? () => {
                        setSearchText('');
                        setKindFilter('all');
                        setStatusFilter('all');
                      }
                    : undefined
                }
              />
            ) : (
              <div className="ss-admin-iv__cards">
                {filteredItems.map((item) => (
                  <AdminInterviewCard
                    key={item.id}
                    item={item}
                    busy={busyItemId === item.id}
                    onEdit={(target) => {
                      setFormMode('edit');
                      setActiveItem(target);
                      setFormError(null);
                      setConflictRefreshCandidate(null);
                      setStatusFeedback(null);
                    }}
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
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Interview Question"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.question.slice(0, 90)}${
                deleteTarget.question.length > 90 ? '...' : ''
              }" (revision v${deleteTarget.contentRevision})?${
                deleteTarget.kind === 'mcq' && deleteTarget.published
                  ? ' Deleting this published MCQ will update student quizRevision immediately.'
                  : ''
              }`
            : ''
        }
        confirmLabel="Delete Question"
        cancelLabel="Cancel"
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
    </div>
  );
}
