import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.jsx';
import { RoadmapGraph } from '../../components/RoadmapGraph/RoadmapGraph.jsx';
import { RoadmapList } from '../../components/RoadmapList/RoadmapList.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { TopicInspector } from '../../components/TopicInspector/TopicInspector.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { enrollInCareer } from '../../services/enrollmentService.js';
import {
  getCareerRoadmap,
  markTopicCompleted,
  unmarkTopicCompleted,
} from '../../services/progressService.js';
import { formatCountLabel, formatEstimatedEffort } from '../../utils/discoveryDisplay.js';
import { isValidNodeIdentifier } from '../../utils/roadmapLayout.js';
import './RoadmapPage.css';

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
  const [viewMode, setViewMode] = useState('graph');
  const [onboardingOpen, setOnboardingOpen] = useState(false);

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
          <header className="ss-roadmap-hero">
            <div className="ss-roadmap-hero__top">
              <div className="ss-roadmap-hero__copy">
                <div className="ss-roadmap-hero__badges">
                  <span className="ss-roadmap-hero__category">{career.category.name}</span>
                  <span
                    className={`ss-roadmap-hero__enrollment ${
                      enrollment?.enrolled
                        ? 'ss-roadmap-hero__enrollment--enrolled'
                        : 'ss-roadmap-hero__enrollment--browsing'
                    }`}
                  >
                    {enrollment?.enrolled ? 'Enrolled' : 'Browsing mode'}
                  </span>
                  <span className="ss-roadmap-hero__version">v{roadmapPayload.roadmap.version}</span>
                </div>
                <h1 className="ss-roadmap-hero__title">{career.title} Roadmap</h1>
                <p className="ss-roadmap-hero__description">{career.description}</p>
              </div>

              <div className="ss-roadmap-hero__actions">
                {!enrollment?.enrolled ? (
                  <Button variant="primary" loading={enrolling} onClick={handleEnrollCareer}>
                    Enroll in Career
                  </Button>
                ) : null}
                <Link to={`/careers/${career.slug}`} className="ss-roadmap-hero__overview-link">
                  Career Overview
                </Link>
                <Link to={`/interview/${career.slug}`} className="ss-roadmap-hero__overview-link">
                  Interview Preparation
                </Link>
              </div>
            </div>

            <div className="ss-roadmap-hero__metrics">
              <div className="ss-roadmap-hero__stat">
                <span className="ss-roadmap-hero__stat-label">Required Scope</span>
                <span className="ss-roadmap-hero__stat-value">
                  {formatCountLabel(career.requiredTopicCount, 'canonical topic', 'canonical topics')}
                </span>
              </div>
              <div className="ss-roadmap-hero__stat">
                <span className="ss-roadmap-hero__stat-label">Estimated Effort</span>
                <span className="ss-roadmap-hero__stat-value">
                  {formatEstimatedEffort(career.estimatedHours, career.estimatedMinutes)}
                </span>
              </div>
              <div className="ss-roadmap-hero__stat ss-roadmap-hero__stat--progress">
                <div className="ss-roadmap-hero__progress-head">
                  <span className="ss-roadmap-hero__stat-label">Completion Progress</span>
                  <span className="ss-roadmap-hero__stat-value">
                    {progress.completedRequired} of {progress.totalRequired} ({progress.percentage}%)
                  </span>
                </div>
                <div
                  className="ss-roadmap-hero__progress-track"
                  role="progressbar"
                  aria-valuenow={progress.percentage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${career.title} roadmap completion progress`}
                >
                  <div
                    className="ss-roadmap-hero__progress-fill"
                    style={{ width: `${progress.percentage}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="ss-roadmap-hero__continue-bar">
              {continueLearning?.type === 'topic' ? (
                <>
                  <p className="ss-roadmap-hero__continue-text">
                    <strong>Continue Learning:</strong> {continueLearning.title}
                  </p>
                  <Button variant="secondary" size="sm" onClick={handleJumpToNext}>
                    Focus Next Topic
                  </Button>
                </>
              ) : (
                <p className="ss-roadmap-hero__continue-text">
                  <strong>All required topics completed</strong> — review any topic below or return
                  to your dashboard.
                </p>
              )}
            </div>
          </header>

          {career.onboarding ? (
            <section className="ss-roadmap-onboarding" aria-label="Before You Start onboarding">
              <button
                type="button"
                className="ss-roadmap-onboarding__toggle"
                aria-expanded={onboardingOpen}
                aria-controls="roadmap-onboarding-panel"
                onClick={() => setOnboardingOpen((prev) => !prev)}
              >
                <span>Before You Start — Prerequisites, Tools & How to Follow</span>
                <span aria-hidden="true">{onboardingOpen ? 'Hide' : 'Show'}</span>
              </button>

              {onboardingOpen ? (
                <div id="roadmap-onboarding-panel" className="ss-roadmap-onboarding__panel">
                  <div className="ss-roadmap-onboarding__col">
                    <h3>Prerequisites</h3>
                    <ul>
                      {career.onboarding.prerequisites.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="ss-roadmap-onboarding__col">
                    <h3>Required Tools</h3>
                    <ul>
                      {career.onboarding.requiredTools.map((tool) => (
                        <li key={tool}>{tool}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="ss-roadmap-onboarding__col ss-roadmap-onboarding__col--full">
                    <h3>How to Follow This Roadmap</h3>
                    <p>{career.onboarding.howToFollow}</p>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="ss-roadmap-toolbar">
            <ul className="ss-roadmap-legend" aria-label="Node status legend">
              <li>
                <span className="ss-legend-swatch ss-legend-swatch--completed" aria-hidden="true" />
                <span>Completed</span>
              </li>
              <li>
                <span className="ss-legend-swatch ss-legend-swatch--continue" aria-hidden="true" />
                <span>Continue Next</span>
              </li>
              <li>
                <span className="ss-legend-swatch ss-legend-swatch--pending" aria-hidden="true" />
                <span>Not completed</span>
              </li>
              <li>
                <span className="ss-legend-swatch ss-legend-swatch--selected" aria-hidden="true" />
                <span>Selected</span>
              </li>
            </ul>

            <div className="ss-roadmap-view-toggle" role="group" aria-label="Roadmap layout view">
              <button
                type="button"
                aria-pressed={viewMode === 'graph'}
                className={`ss-view-toggle__btn${
                  viewMode === 'graph' ? ' ss-view-toggle__btn--active' : ''
                }`}
                onClick={() => setViewMode('graph')}
              >
                Graphical view
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'list'}
                className={`ss-view-toggle__btn${
                  viewMode === 'list' ? ' ss-view-toggle__btn--active' : ''
                }`}
                onClick={() => setViewMode('list')}
              >
                Sequential list
              </button>
            </div>
          </div>

          <div className="ss-roadmap-workspace">
            <section className="ss-roadmap-workspace__main" aria-label="Roadmap topics">
              <div className="ss-roadmap-desktop-view">
                {viewMode === 'graph' ? (
                  <RoadmapGraph
                    nodes={nodes}
                    edges={edges}
                    selectedNodeId={selectedNodeId}
                    continueLearningNodeId={
                      continueLearning?.type === 'topic' ? continueLearning.nodeId : null
                    }
                    onSelectNode={handleSelectNode}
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
                    onSelectNode={handleSelectNode}
                    registerNodeRef={registerNodeRef}
                  />
                )}
              </div>

              <div className="ss-roadmap-mobile-view">
                <RoadmapList
                  nodes={nodes}
                  edges={edges}
                  selectedNodeId={selectedNodeId}
                  continueLearningNodeId={
                    continueLearning?.type === 'topic' ? continueLearning.nodeId : null
                  }
                  onSelectNode={handleSelectNode}
                  registerNodeRef={registerNodeRef}
                />
              </div>
            </section>

            <div className="ss-roadmap-workspace__aside">
              <TopicInspector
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
