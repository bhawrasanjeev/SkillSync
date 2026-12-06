import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useAuth } from '../../hooks/useAuth.js';
import {
  getMyEnrollments,
  unenrollFromCareer,
} from '../../services/enrollmentService.js';
import {
  formatCountLabel,
  formatEstimatedEffort,
} from '../../utils/discoveryDisplay.js';
import { isValidNodeIdentifier } from '../../utils/roadmapLayout.js';
import './DashboardPage.css';

function buildContinueTargetPath(slug, continueLearning) {
  if (
    continueLearning?.type === 'topic' &&
    typeof continueLearning.topicId === 'string' &&
    continueLearning.topicId.length > 0
  ) {
    return `/topics/${encodeURIComponent(continueLearning.topicId)}?career=${encodeURIComponent(slug)}`;
  }
  return `/roadmaps/${slug}`;
}

function buildRoadmapTargetPath(slug, continueLearning) {
  if (
    continueLearning?.type === 'topic' &&
    isValidNodeIdentifier(continueLearning.nodeId)
  ) {
    return `/roadmaps/${slug}?focusNode=${encodeURIComponent(continueLearning.nodeId)}`;
  }
  return `/roadmaps/${slug}`;
}

function renderContinueLearningLabel(continueLearning) {
  if (!continueLearning) {
    return null;
  }
  if (continueLearning.type === 'topic') {
    return `Next up: ${continueLearning.title}`;
  }
  return 'All required topics completed — ready for roadmap review';
}

function ProgressSummary({ title, progress, continueLearning }) {
  if (!progress) {
    return null;
  }
  const continueText = renderContinueLearningLabel(continueLearning);

  return (
    <div className="ss-progress">
      <div className="ss-progress__header">
        <span className="ss-progress__label">Required Progress</span>
        <span className="ss-progress__value">
          {progress.completedRequired} of {progress.totalRequired} ({progress.percentage}%)
        </span>
      </div>
      <div
        className="ss-progress__track"
        role="progressbar"
        aria-valuenow={progress.percentage}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${title} completion progress`}
      >
        <div
          className="ss-progress__fill"
          style={{ width: `${progress.percentage}%` }}
        />
      </div>
      {continueText ? (
        <p className="ss-progress__continue">{continueText}</p>
      ) : null}
    </div>
  );
}

/**
 * Student learning dashboard listing active enrollments, multi-path switching, and safe unenrollment.
 */
export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { status, data, error, retry } = useAsyncResource(
    (signal) => getMyEnrollments({ signal }),
    [],
  );

  const enrollments = data?.enrollments || [];
  const [selectedCareerId, setSelectedCareerId] = useState(null);
  const [pendingUnenroll, setPendingUnenroll] = useState(null);
  const [unenrolling, setUnenrolling] = useState(false);
  const [unenrollError, setUnenrollError] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState(null);

  useEffect(() => {
    if (enrollments.length === 0) {
      setSelectedCareerId(null);
      return;
    }
    const stillExists = enrollments.some((item) => item.careerId === selectedCareerId);
    if (!stillExists) {
      setSelectedCareerId(enrollments[0].careerId);
    }
  }, [enrollments, selectedCareerId]);

  const activeSelection =
    enrollments.find((item) => item.careerId === selectedCareerId) || enrollments[0] || null;

  const handleConfirmUnenroll = async () => {
    if (!pendingUnenroll || unenrolling) {
      return;
    }
    setUnenrolling(true);
    setUnenrollError(null);
    setFeedbackMessage(null);
    try {
      await unenrollFromCareer(pendingUnenroll.careerId);
      const removedTitle = pendingUnenroll.title;
      setPendingUnenroll(null);
      setFeedbackMessage(`Removed ${removedTitle} from your active enrollments.`);
      retry();
    } catch (err) {
      setUnenrollError(err?.message || 'Unable to unenroll right now. Please try again.');
    } finally {
      setUnenrolling(false);
    }
  };

  return (
    <div className="ss-dashboard">
      <header className="ss-dashboard__hero">
        <div className="ss-dashboard__hero-copy">
          <span className="ss-dashboard__eyebrow">Student Workspace</span>
          <h1 className="ss-dashboard__title">
            {user?.name ? `${user.name}'s Learning Dashboard` : 'Your Learning Dashboard'}
          </h1>
          <p className="ss-dashboard__lead">
            Manage your enrolled IT career paths, switch focus freely across tracks, and review
            required topic estimates.
          </p>
        </div>
        <div className="ss-dashboard__hero-actions">
          <Link to="/categories" className="ss-dashboard__explore-link">
            Explore Career Categories
          </Link>
        </div>
      </header>

      {feedbackMessage ? (
        <p className="ss-dashboard__feedback" role="status" aria-live="polite">
          {feedbackMessage}
        </p>
      ) : null}

      {status === 'loading' ? (
        <StateMessage
          status="loading"
          title="Loading your dashboard"
          message="Checking your active career enrollments."
        />
      ) : null}

      {status === 'error' ? (
        <StateMessage
          status="error"
          title="Unable to load enrollments"
          message={error?.message || 'Could not retrieve your enrolled career paths right now.'}
          actionLabel="Try again"
          onAction={retry}
        />
      ) : null}

      {status === 'success' && enrollments.length === 0 ? (
        <StateMessage
          status="empty"
          title="No active career enrollments yet"
          message="Browse published categories and enroll in one or more structured career paths to organize your learning."
          actionLabel="Explore career categories"
          onAction={() => navigate('/categories')}
        />
      ) : null}

      {status === 'success' && enrollments.length > 0 ? (
        <>
          <section aria-labelledby="active-path-heading" className="ss-dashboard__focus-panel">
            <div className="ss-dashboard__focus-top">
              <h2 id="active-path-heading">Active Path Focus</h2>
              <span className="ss-dashboard__count-pill">
                {formatCountLabel(enrollments.length, 'enrolled path', 'enrolled paths')}
              </span>
            </div>

            <div
              className="ss-dashboard__switcher"
              role="group"
              aria-label="Switch active enrolled career path"
            >
              {enrollments.map((item) => {
                const isSelected = activeSelection?.careerId === item.careerId;
                return (
                  <button
                    key={item.careerId}
                    type="button"
                    aria-pressed={isSelected}
                    className={`ss-dashboard__switch-btn${
                      isSelected ? ' ss-dashboard__switch-btn--active' : ''
                    }`}
                    onClick={() => setSelectedCareerId(item.careerId)}
                  >
                    <span>{item.title}</span>
                    {!item.available ? (
                      <span className="ss-dashboard__switch-tag">Unavailable</span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {activeSelection ? (
              <div className="ss-dashboard__spotlight">
                {activeSelection.available ? (
                  <>
                    <div className="ss-dashboard__spotlight-copy">
                      <span className="ss-dashboard__spotlight-label">
                        {activeSelection.category?.name || 'Career Path'}
                      </span>
                      <h3 className="ss-dashboard__spotlight-title">{activeSelection.title}</h3>
                      <p className="ss-dashboard__spotlight-meta">
                        {formatEstimatedEffort(
                          activeSelection.estimatedHours,
                          activeSelection.estimatedMinutes,
                        )}{' '}
                        ·{' '}
                        {formatCountLabel(
                          activeSelection.requiredTopicCount,
                          'required topic',
                          'required topics',
                        )}
                      </p>
                      <ProgressSummary
                        title={activeSelection.title}
                        progress={activeSelection.progress}
                        continueLearning={activeSelection.continueLearning}
                      />
                    </div>
                    <div className="ss-dashboard__spotlight-actions">
                      {activeSelection.slug ? (
                        <Link
                          to={buildContinueTargetPath(
                            activeSelection.slug,
                            activeSelection.continueLearning,
                          )}
                          className="ss-dashboard__overview-link"
                        >
                          {activeSelection.continueLearning?.type === 'topic'
                            ? 'Continue Learning'
                            : 'Open Roadmap Overview'}
                        </Link>
                      ) : null}
                      {activeSelection.slug &&
                      activeSelection.continueLearning?.type === 'topic' ? (
                        <Link
                          to={buildRoadmapTargetPath(
                            activeSelection.slug,
                            activeSelection.continueLearning,
                          )}
                          className="ss-dashboard__secondary-link"
                        >
                          Open Roadmap
                        </Link>
                      ) : null}
                      <Link
                        to={`/careers/${activeSelection.slug}`}
                        className="ss-dashboard__secondary-link"
                      >
                        Career Overview
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="ss-dashboard__spotlight-copy">
                    <span className="ss-dashboard__unavailable-pill">Currently unavailable</span>
                    <h3 className="ss-dashboard__spotlight-title">{activeSelection.title}</h3>
                    <p className="ss-dashboard__spotlight-note">
                      This career path is temporarily unavailable while its roadmap or learning
                      resources are being updated. Your enrollment remains preserved, or you can
                      unenroll safely below.
                    </p>
                  </div>
                )}
              </div>
            ) : null}
          </section>

          <section aria-labelledby="enrolled-careers-heading" className="ss-dashboard__list-section">
            <h2 id="enrolled-careers-heading">Enrolled Career Paths</h2>
            <div className="ss-dashboard__grid">
              {enrollments.map((item) => {
                const isSelected = activeSelection?.careerId === item.careerId;
                return (
                  <article
                    key={item.careerId}
                    className={`ss-enrolled-card${
                      isSelected ? ' ss-enrolled-card--selected' : ''
                    }${!item.available ? ' ss-enrolled-card--unavailable' : ''}`}
                  >
                    <div className="ss-enrolled-card__top">
                      <span className="ss-enrolled-card__category">
                        {item.category?.name || 'Career Track'}
                      </span>
                      {item.available ? (
                        <span className="ss-enrolled-card__status">Enrolled</span>
                      ) : (
                        <span className="ss-enrolled-card__status ss-enrolled-card__status--unavailable">
                          Currently unavailable
                        </span>
                      )}
                    </div>

                    <h3 className="ss-enrolled-card__title">{item.title}</h3>

                    {item.available ? (
                      <>
                        <dl className="ss-enrolled-card__metrics">
                          <div>
                            <dt>Estimated Effort</dt>
                            <dd>
                              {formatEstimatedEffort(item.estimatedHours, item.estimatedMinutes)}
                            </dd>
                          </div>
                          <div>
                            <dt>Required Scope</dt>
                            <dd>
                              {formatCountLabel(
                                item.requiredTopicCount,
                                'canonical topic',
                                'canonical topics',
                              )}
                            </dd>
                          </div>
                        </dl>
                        <ProgressSummary
                          title={item.title}
                          progress={item.progress}
                          continueLearning={item.continueLearning}
                        />
                      </>
                    ) : (
                      <p className="ss-enrolled-card__unavailable-note">
                        Learning details are temporarily hidden while this career path is under
                        review.
                      </p>
                    )}

                    <div className="ss-enrolled-card__actions">
                      <Button
                        variant={isSelected ? 'secondary' : 'ghost'}
                        size="sm"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedCareerId(item.careerId)}
                      >
                        {isSelected ? 'Focused' : 'Focus Path'}
                      </Button>

                      {item.available && item.slug ? (
                        <>
                          <Link
                            to={buildRoadmapTargetPath(item.slug, item.continueLearning)}
                            className="ss-enrolled-card__primary-link"
                          >
                            {item.continueLearning?.type === 'topic'
                              ? 'Open Roadmap'
                              : 'Review Roadmap'}
                          </Link>
                          <Link
                            to={`/careers/${item.slug}`}
                            className="ss-enrolled-card__link"
                          >
                            Overview
                          </Link>
                        </>
                      ) : null}

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setUnenrollError(null);
                          setPendingUnenroll(item);
                        }}
                      >
                        Unenroll
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingUnenroll)}
        title={pendingUnenroll ? `Unenroll from ${pendingUnenroll.title}?` : 'Confirm unenrollment'}
        message="This deactivates your enrollment from this career path. Any previously completed canonical topics remain preserved if you re-enroll later."
        confirmLabel="Yes, unenroll"
        cancelLabel="Keep enrollment"
        confirmVariant="danger"
        loading={unenrolling}
        error={unenrollError}
        onConfirm={handleConfirmUnenroll}
        onCancel={() => setPendingUnenroll(null)}
      />
    </div>
  );
}
