import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BeforeYouStart } from '../../components/BeforeYouStart/BeforeYouStart.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.jsx';
import { RoadmapHero } from '../../components/RoadmapHero/RoadmapHero.jsx';
import { RoadmapLegend } from '../../components/RoadmapLegend/RoadmapLegend.jsx';
import { RoadmapList } from '../../components/RoadmapList/RoadmapList.jsx';
import { RoadmapMap } from '../../components/RoadmapMap/RoadmapMap.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { StepDetailPanel } from '../../components/StepDetailPanel/StepDetailPanel.jsx';
import { ViewToggle } from '../../components/ViewToggle/ViewToggle.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { enrollInCareer } from '../../services/enrollmentService.js';
import {
  getCareerRoadmap,
  markTopicCompleted,
  unmarkTopicCompleted,
} from '../../services/progressService.js';
import { isValidNodeIdentifier } from '../../utils/roadmapLayout.js';
import './RoadmapPage.css';

const VIEW_STORAGE_KEY = 'skillsync:roadmap-view-mode';

function readStoredViewMode() {
  try {
    const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return saved === 'list' || saved === 'graph' ? saved : 'graph';
  } catch {
    return 'graph';
  }
}

/**
 * Interactive student career roadmap page with SVG graph, accessible list view, and shared completion controls.
 */
export function RoadmapPage() {
  const { careerSlug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();

  const focusParam = searchParams.get('focusNode');

  const [status, setStatus] = useState('loading');
  const [roadmapPayload, setRoadmapPayload] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [viewMode, setViewMode] = useState(readStoredViewMode);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );

  const [mutatingTopicId, setMutatingTopicId] = useState(null);
  const [enrolling, setEnrolling] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState(null);
  const [mutationError, setMutationError] = useState(null);
  const [switchConflict, setSwitchConflict] = useState(null);
  const [switchError, setSwitchError] = useState(null);

  const activeSlugRef = useRef(careerSlug);
  const requestSeqRef = useRef(0);
  const nodeButtonRefs = useRef(new Map());
  const scrolledFocusKeyRef = useRef(null);

  const registerNodeRef = useCallback((nodeId, element) => {
    if (element) {
      nodeButtonRefs.current.set(nodeId, element);
    } else {
      nodeButtonRefs.current.delete(nodeId);
    }
  }, []);

  const fetchRoadmap = useCallback(
    async ({ signal, background = false } = {}) => {
      const requestSeq = ++requestSeqRef.current;
      const requestedSlug = careerSlug;

      if (!background) {
        setStatus('loading');
        setLoadError(null);
      }

      try {
        const result = await getCareerRoadmap(requestedSlug, { signal });
        if (
          signal?.aborted ||
          activeSlugRef.current !== requestedSlug ||
          requestSeqRef.current !== requestSeq
        ) {
          return null;
        }
        setRoadmapPayload(result);
        setStatus('success');
        setLoadError(null);
        return result;
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          return null;
        }
        if (activeSlugRef.current !== requestedSlug || requestSeqRef.current !== requestSeq) {
          return null;
        }
        if (err?.status === 401) {
          refreshSession();
          return null;
        }
        if (err?.status === 404 || err?.status === 400) {
          setStatus('unavailable');
          setRoadmapPayload(null);
          setLoadError(err);
          return null;
        }
        if (!background) {
          setStatus('error');
          setRoadmapPayload(null);
          setLoadError(err);
        }
        throw err;
      }
    },
    [careerSlug, refreshSession],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(max-width: 767px)');
    const handleMediaChange = (event) => setIsMobileViewport(event.matches);
    setIsMobileViewport(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleMediaChange);
      return () => mq.removeEventListener('change', handleMediaChange);
    }
    mq.addListener(handleMediaChange);
    return () => mq.removeListener(handleMediaChange);
  }, []);

  const handleChangeViewMode = useCallback((nextMode) => {
    setViewMode(nextMode);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage quota or private-browsing blocks
    }
  }, []);

  const effectiveViewMode = isMobileViewport ? 'list' : viewMode;

  useEffect(() => {
    activeSlugRef.current = careerSlug;
    scrolledFocusKeyRef.current = null;
    setSelectedNodeId(null);
    setMutatingTopicId(null);
    setEnrolling(false);
    setFeedbackMessage(null);
    setMutationError(null);

    const controller = new AbortController();
    fetchRoadmap({ signal: controller.signal }).catch(() => {});
    return () => controller.abort();
  }, [careerSlug, fetchRoadmap]);

  const nodes = useMemo(() => roadmapPayload?.roadmap?.nodes || [], [roadmapPayload]);
  const edges = useMemo(() => roadmapPayload?.roadmap?.edges || [], [roadmapPayload]);
  const career = roadmapPayload?.career || null;
  const enrollment = roadmapPayload?.enrollment || null;
  const progress = roadmapPayload?.progress || null;
  const continueLearning = roadmapPayload?.continueLearning || null;

  useEffect(() => {
    if (!nodes.length) {
      return;
    }

    const focusKey =
      isValidNodeIdentifier(focusParam) && nodes.some((node) => node.nodeId === focusParam)
        ? `${careerSlug}:${focusParam}`
        : null;

    if (focusKey && scrolledFocusKeyRef.current !== focusKey) {
      scrolledFocusKeyRef.current = focusKey;
      setSelectedNodeId(focusParam);
      const targetEl = nodeButtonRefs.current.get(focusParam);
      if (targetEl && typeof targetEl.scrollIntoView === 'function') {
        targetEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      return;
    }

    setSelectedNodeId((prev) => {
      if (prev && nodes.some((node) => node.nodeId === prev)) {
        return prev;
      }
      if (
        continueLearning?.type === 'topic' &&
        nodes.some((node) => node.nodeId === continueLearning.nodeId)
      ) {
        return continueLearning.nodeId;
      }
      return nodes[0].nodeId;
    });
  }, [nodes, focusParam, careerSlug, continueLearning]);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.nodeId === selectedNodeId) || null,
    [nodes, selectedNodeId],
  );

  const handleSelectNode = (nodeId) => {
    setSelectedNodeId(nodeId);
    setFeedbackMessage(null);
    setMutationError(null);
  };

  const handleJumpToNext = () => {
    if (continueLearning?.type !== 'topic' || !continueLearning.nodeId) {
      return;
    }
    setSelectedNodeId(continueLearning.nodeId);
    setFeedbackMessage(null);
    setMutationError(null);
    const targetEl = nodeButtonRefs.current.get(continueLearning.nodeId);
    if (targetEl) {
      if (typeof targetEl.scrollIntoView === 'function') {
        targetEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      targetEl.focus({ preventScroll: true });
    }
  };

  const handleToggleCompletion = async (node) => {
    if (!node || mutatingTopicId) {
      return;
    }
    const requestSlug = careerSlug;
    setMutatingTopicId(node.topicId);
    setFeedbackMessage(null);
    setMutationError(null);

    try {
      if (node.completed) {
        await unmarkTopicCompleted(node.topicId);
      } else {
        await markTopicCompleted(node.topicId);
      }

      if (activeSlugRef.current !== requestSlug) {
        return;
      }

      const refreshed = await fetchRoadmap({ background: true });
      if (refreshed && activeSlugRef.current === requestSlug) {
        setFeedbackMessage(
          node.completed
            ? `Marked ${node.title} as incomplete.`
            : `Marked ${node.title} as complete.`,
        );
      }
    } catch (err) {
      if (activeSlugRef.current !== requestSlug) {
        return;
      }
      if (err?.status === 401) {
        refreshSession();
        return;
      }
      if (err?.status === 404) {
        setStatus('unavailable');
        setRoadmapPayload(null);
        return;
      }
      setMutationError(
        err?.message || 'Unable to update topic completion right now. Please try again.',
      );
    } finally {
      if (activeSlugRef.current === requestSlug) {
        setMutatingTopicId(null);
      }
    }
  };

  const handleEnrollCareer = async ({ replaceExisting = false } = {}) => {
    if (!career || enrolling) {
      return;
    }
    const requestSlug = careerSlug;
    setEnrolling(true);
    setFeedbackMessage(null);
    setMutationError(null);
    setSwitchError(null);

    try {
      const res = await enrollInCareer(career.id, { replaceExisting });
      if (activeSlugRef.current !== requestSlug) {
        return;
      }
      setSwitchConflict(null);
      await fetchRoadmap({ background: true });
      if (activeSlugRef.current === requestSlug) {
        setFeedbackMessage(
          res?.switchedFromCareer?.title
            ? `Switched active course from ${res.switchedFromCareer.title} to ${career.title}. Topic completion is now enabled.`
            : `Enrolled in ${career.title}. Topic completion is now enabled.`,
        );
      }
    } catch (err) {
      if (activeSlugRef.current !== requestSlug) {
        return;
      }
      if (err?.status === 401) {
        setSwitchConflict(null);
        refreshSession();
        return;
      }
      if (err?.status === 409 && err?.code === 'ACTIVE_ENROLLMENT_CONFLICT') {
        setSwitchConflict({
          title: err?.details?.activeCareer?.title || 'your current active course',
        });
        return;
      }
      if (err?.status === 404) {
        setSwitchConflict(null);
        setStatus('unavailable');
        setRoadmapPayload(null);
        return;
      }
      const message = err?.message || 'Unable to enroll right now. Please try again.';
      if (replaceExisting) {
        setSwitchError(message);
      } else {
        setMutationError(message);
      }
    } finally {
      if (activeSlugRef.current === requestSlug) {
        setEnrolling(false);
      }
    }
  };

  return (
    <div className="ss-roadmap-page">
      <nav aria-label="Breadcrumb" className="ss-roadmap-breadcrumb">
        <Link to="/dashboard" className="ss-roadmap-breadcrumb__link">
          Dashboard
        </Link>
        {career?.category ? (
          <>
            <span aria-hidden="true">/</span>
            <Link
              to={`/categories/${career.category.slug}`}
              className="ss-roadmap-breadcrumb__link"
            >
              {career.category.name}
            </Link>
          </>
        ) : null}
        {career ? (
          <>
            <span aria-hidden="true">/</span>
            <Link to={`/careers/${career.slug}`} className="ss-roadmap-breadcrumb__link">
              {career.title}
            </Link>
          </>
        ) : null}
        <span aria-hidden="true">/</span>
        <span className="ss-roadmap-breadcrumb__current" aria-current="page">
          Roadmap
        </span>
      </nav>

      {status === 'loading' ? (
        <StateMessage
          status="loading"
          title="Loading career roadmap"
          message="Fetching nodes, recommended order, and your latest topic progress."
        />
      ) : null}

      {status === 'unavailable' ? (
        <StateMessage
          status="empty"
          title="Roadmap unavailable"
          message="This career roadmap is temporarily unavailable or under review. Existing progress records remain preserved."
          actionLabel="Back to Dashboard"
          onAction={() => navigate('/dashboard')}
        />
      ) : null}

      {status === 'error' ? (
        <StateMessage
          status="error"
          title="Unable to load roadmap"
          message={loadError?.message || 'Could not load this roadmap right now.'}
          actionLabel="Try again"
          onAction={() => fetchRoadmap().catch(() => {})}
        />
      ) : null}

      {status === 'success' && career && nodes.length === 0 ? (
        <StateMessage
          status="empty"
          title="No roadmap topics yet"
          message="Topics for this career roadmap have not been published yet."
          actionLabel="Back to Dashboard"
          onAction={() => navigate('/dashboard')}
        />
      ) : null}

      {status === 'success' && career && nodes.length > 0 ? (
        <>
          <RoadmapHero
            career={career}
            version={roadmapPayload.roadmap.version}
            enrollment={enrollment}
            progress={progress}
            continueLearning={continueLearning}
            enrolling={enrolling}
            onEnrollCareer={() => handleEnrollCareer({ replaceExisting: false })}
            onJumpToNext={handleJumpToNext}
          />

          <BeforeYouStart onboarding={career.onboarding} />

          <div className="ss-roadmap-toolbar">
            <RoadmapLegend />
            <ViewToggle viewMode={viewMode} onChangeViewMode={handleChangeViewMode} />
          </div>

          <div className="ss-roadmap-workspace">
            <section className="ss-roadmap-workspace__main" aria-label="Roadmap topics">
              {effectiveViewMode === 'graph' ? (
                <RoadmapMap
                  nodes={nodes}
                  edges={edges}
                  careerSlug={career.slug}
                  careerTitle={career.title}
                  selectedNodeId={selectedNodeId}
                  continueLearningNodeId={
                    continueLearning?.type === 'topic' ? continueLearning.nodeId : null
                  }
                  mutatingTopicId={mutatingTopicId}
                  onSelectNode={handleSelectNode}
                  onToggleCompletion={handleToggleCompletion}
                  registerNodeRef={registerNodeRef}
                />
              ) : (
                <RoadmapList
                  nodes={nodes}
                  edges={edges}
                  selectedNodeId={selectedNodeId}
                  continueLearningNodeId={
                    continueLearning?.type === 'topic' ? continueLearning.nodeId : null
                  }
                  mutatingTopicId={mutatingTopicId}
                  onSelectNode={handleSelectNode}
                  onToggleCompletion={handleToggleCompletion}
                  registerNodeRef={registerNodeRef}
                />
              )}
            </section>

            <div className="ss-roadmap-workspace__aside">
              <StepDetailPanel
                node={selectedNode}
                allNodes={nodes}
                edges={edges}
                careerSlug={career.slug}
                careerTitle={career.title}
                isEnrolledInCareer={Boolean(enrollment?.enrolled)}
                isContinueLearningTarget={
                  Boolean(selectedNode) &&
                  continueLearning?.type === 'topic' &&
                  continueLearning.nodeId === selectedNode.nodeId
                }
                mutatingTopicId={mutatingTopicId}
                enrolling={enrolling}
                feedbackMessage={feedbackMessage}
                mutationError={mutationError}
                onToggleCompletion={handleToggleCompletion}
                onEnrollCareer={() => handleEnrollCareer({ replaceExisting: false })}
              />
            </div>
          </div>

          <ConfirmDialog
            open={Boolean(switchConflict)}
            title={`Switch active course to ${career.title}?`}
            message={`You are currently enrolled in "${switchConflict?.title || 'another course'}". Only one active career course is allowed at a time. Switching deactivates "${switchConflict?.title || 'your previous course'}" and activates ${career.title}; completed canonical topics stay saved.`}
            confirmLabel={`Switch to ${career.title}`}
            cancelLabel="Keep current course"
            confirmVariant="primary"
            loading={enrolling}
            error={switchError}
            onConfirm={() => handleEnrollCareer({ replaceExisting: true })}
            onCancel={() => {
              if (!enrolling) {
                setSwitchConflict(null);
                setSwitchError(null);
              }
            }}
          />
        </>
      ) : null}
    </div>
  );
}
