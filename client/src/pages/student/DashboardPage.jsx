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

function isCareerComplete(item) {
  return Boolean(item?.available && item?.progress?.percentage === 100);
}

function renderContinueLearningLabel(continueLearning) {
  if (!continueLearning) {
    return null;
  }
  if (continueLearning.type === 'topic') {
    return `Next Required Topic: ${continueLearning.title}`;
  }
  return 'All required canonical topics completed';
}

function ProgressSummary({ title, progress, continueLearning }) {
  if (!progress) {
    return null;
  }
  const completedAll = progress.percentage === 100;
  const continueText = renderContinueLearningLabel(continueLearning);

  return (
    <div className="ss-progress">
      <div className="ss-progress__header">
        <span className="ss-progress__label">Required Topic Progress</span>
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
          className={`ss-progress__fill${completedAll ? ' ss-progress__fill--complete' : ''}`}
          style={{ width: `${progress.percentage}%` }}
        />
      </div>
      {continueText ? (
        <p className={`ss-progress__continue${completedAll ? ' ss-progress__continue--complete' : ''}`}>
          {continueText}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Student learning dashboard focused on the student's single active career course,
 * authoritative required-topic progress, Up Next continuation, and safe switching/unenrollment.
 */
export function DashboardPage() {
  const { user, refreshSession } = useAuth();
  const navigate = useNavigate();

  const { status, data, error, retry } = useAsyncResource(
    (signal) => getMyEnrollments({ signal }),
    [],
  );

  const enrollments = data?.enrollments || [];
  const activeCourse = enrollments[0] || null;

  const [pendingUnenroll, setPendingUnenroll] = useState(null);
  const [unenrolling, setUnenrolling] = useState(false);
  const [unenrollError, setUnenrollError] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState(null);

  useEffect(() => {
    if (status === 'error' && error?.status === 401) {
      refreshSession();
    }
  }, [status, error, refreshSession]);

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
      setFeedbackMessage(
        `Removed ${removedTitle} from your active course. Completed canonical topics stay saved.`,
      );
      retry();
    } catch (err) {
      if (err?.status === 401) {
        setPendingUnenroll(null);
        refreshSession();
        return;
      }
      setUnenrollError(err?.message || 'Unable to unenroll right now. Please try again.');
    } finally {
      setUnenrolling(false);
    }
  };

  const activeAvailable = Boolean(activeCourse?.available);
  const activeComplete = isCareerComplete(activeCourse);
  const completedRequired = activeAvailable ? activeCourse.progress?.completedRequired || 0 : 0;
  const totalRequired = activeAvailable ? activeCourse.progress?.totalRequired || 0 : 0;
  const remainingRequired = Math.max(0, totalRequired - completedRequired);

  return (
    <div className="ss-dashboard">
      <header className="ss-dashboard__hero">
        <div className="ss-dashboard__hero-copy">
          <span className="ss-dashboard__eyebrow">Student Workspace</span>
          <h1 className="ss-dashboard__title">
            {user?.name ? `Welcome back, ${user.name}` : 'Your Learning Dashboard'}
          </h1>
          <p className="ss-dashboard__lead">
            Focus on one active career track at a time, pick up right where you left off, and switch
            paths anytime without losing your saved progress.
          </p>

          <div className="ss-dashboard__hero-actions">
            {activeAvailable && activeCourse?.slug ? (
              <Link
                to={buildContinueTargetPath(activeCourse.slug, activeCourse.continueLearning)}
                className="ss-dashboard__gold-cta"
              >
                {activeCourse.continueLearning?.type === 'topic'
                  ? 'Continue learning'
                  : 'Open roadmap'}
              </Link>
            ) : (
              <Link to="/categories" className="ss-dashboard__gold-cta">
                Choose a course
              </Link>
            )}
            <Link to="/categories" className="ss-dashboard__explore-link">
              {activeCourse ? 'Switch course' : 'Explore Careers'}
            </Link>
          </div>
        </div>

        {activeAvailable && activeCourse ? (
          <aside className="ss-dashboard__up-next" aria-label="Up next in your course">
            <span className="ss-dashboard__up-next-eyebrow">
              {activeComplete ? 'All Topics Completed' : 'Up Next'}
            </span>
            <p className="ss-dashboard__up-next-title">
              {activeCourse.continueLearning?.type === 'topic'
                ? activeCourse.continueLearning.title
                : activeCourse.title}
            </p>
            <p className="ss-dashboard__up-next-meta">
              {activeCourse.title} · {completedRequired} of {totalRequired} required topics
            </p>
            <div
              className="ss-dashboard__up-next-bar"
              role="progressbar"
              aria-valuenow={activeCourse.progress?.percentage || 0}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Active course progress"
            >
              <div
                className="ss-dashboard__up-next-fill"
                style={{ width: `${activeCourse.progress?.percentage || 0}%` }}
              />
            </div>
            {activeCourse.slug ? (
              <Link
                to={buildContinueTargetPath(activeCourse.slug, activeCourse.continueLearning)}
                className="ss-dashboard__up-next-link"
              >
                {activeCourse.continueLearning?.type === 'topic'
                  ? 'Open topic →'
                  : 'Review roadmap →'}
              </Link>
            ) : null}
          </aside>
        ) : null}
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
          message="Checking your active career course and authoritative roadmap progress."
        />
      ) : null}

      {status === 'error' ? (
        <StateMessage
          status="error"
          title="Unable to load active course"
          message={error?.message || 'Could not retrieve your enrolled career path right now.'}
          actionLabel="Try again"
          onAction={retry}
        />
      ) : null}

      {status === 'success' && !activeCourse ? (
        <StateMessage
          status="empty"
          title="No active career course selected yet"
          message="Browse curated IT categories and choose one career path to focus on at a time."
          actionLabel="Explore Careers"
          onAction={() => navigate('/categories')}
        />
      ) : null}

      {status === 'success' && activeCourse ? (
        <>
          <section aria-label="Course progress summary" className="ss-dashboard__metrics-grid">
            <article className="ss-dashboard__metric-card">
              <span className="ss-dashboard__metric-badge ss-dashboard__metric-badge--sage">
                1/1
              </span>
              <div>
                <p className="ss-dashboard__metric-val">{enrollments.length}</p>
                <p className="ss-dashboard__metric-label">Active career course</p>
              </div>
            </article>

            <article className="ss-dashboard__metric-card">
              <span className="ss-dashboard__metric-badge ss-dashboard__metric-badge--forest">
                Done
              </span>
              <div>
                <p className="ss-dashboard__metric-val">
                  {activeAvailable ? completedRequired : '—'}
                </p>
                <p className="ss-dashboard__metric-label">Topics completed</p>
              </div>
            </article>

            <article className="ss-dashboard__metric-card">
              <span className="ss-dashboard__metric-badge ss-dashboard__metric-badge--sand">
                Left
              </span>
              <div>
                <p className="ss-dashboard__metric-val">
                  {activeAvailable ? remainingRequired : '—'}
                </p>
                <p className="ss-dashboard__metric-label">Remaining required topics</p>
              </div>
            </article>

            <article className="ss-dashboard__metric-card">
              <span className="ss-dashboard__metric-badge ss-dashboard__metric-badge--gold">
                Est.
              </span>
              <div>
                <p className="ss-dashboard__metric-val">
                  {activeAvailable && activeCourse.estimatedHours
                    ? `~${activeCourse.estimatedHours} hrs`
                    : '—'}
                </p>
                <p className="ss-dashboard__metric-label">Approx. curriculum effort</p>
              </div>
            </article>
          </section>

          <section aria-labelledby="enrolled-careers-heading" className="ss-dashboard__list-section">
            <div className="ss-dashboard__list-header">
              <div>
                <h2 id="enrolled-careers-heading">Your Active Career Path</h2>
                <p className="ss-dashboard__list-subtitle">
                  One active course at a time keeps focus sharp; switching later preserves completed
                  topics.
                </p>
              </div>
            </div>

            <article
              className={`ss-enrolled-card${
                !activeCourse.available ? ' ss-enrolled-card--unavailable' : ''
              }${activeComplete ? ' ss-enrolled-card--complete' : ''}`}
            >
              <div className="ss-enrolled-card__top">
                <span className="ss-enrolled-card__category">
                  {activeCourse.category?.name || 'Career Track'}
                </span>
                {!activeCourse.available ? (
                  <span className="ss-enrolled-card__status ss-enrolled-card__status--unavailable">
                    Currently unavailable
                  </span>
                ) : activeComplete ? (
                  <span className="ss-enrolled-card__status ss-enrolled-card__status--complete">
                    Completed (100%)
                  </span>
                ) : (
                  <span className="ss-enrolled-card__status">Active Course</span>
                )}
              </div>

              <h3 className="ss-enrolled-card__title">{activeCourse.title}</h3>

              {activeCourse.available ? (
                <>
                  <dl className="ss-enrolled-card__metrics">
                    <div>
                      <dt>Estimated Effort</dt>
                      <dd>
                        {formatEstimatedEffort(
                          activeCourse.estimatedHours,
                          activeCourse.estimatedMinutes,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Required Scope</dt>
                      <dd>
                        {formatCountLabel(
                          activeCourse.requiredTopicCount,
                          'canonical topic',
                          'canonical topics',
                        )}
                      </dd>
                    </div>
                  </dl>
                  <ProgressSummary
                    title={activeCourse.title}
                    progress={activeCourse.progress}
                    continueLearning={activeCourse.continueLearning}
                  />
                  {activeComplete ? (
                    <p className="ss-dashboard__completion-note">
                      You have finished every required topic in this curriculum. Open the roadmap
                      overview to review any topic anytime.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="ss-enrolled-card__unavailable-note">
                  Curriculum details, roadmap links, and progress metrics are hidden while this
                  career path is unavailable. Your completed canonical topics remain preserved, and
                  you can switch to another course or unenroll cleanly.
                </p>
              )}

              <div className="ss-enrolled-card__actions">
                {activeCourse.available && activeCourse.slug ? (
                  <>
                    <Link
                      to={buildContinueTargetPath(
                        activeCourse.slug,
                        activeCourse.continueLearning,
                      )}
                      className="ss-enrolled-card__primary-link"
                    >
                      {activeCourse.continueLearning?.type === 'topic'
                        ? 'Continue Learning'
                        : 'Open Roadmap Overview'}
                    </Link>
                    {activeCourse.continueLearning?.type === 'topic' ? (
                      <Link
                        to={buildRoadmapTargetPath(
                          activeCourse.slug,
                          activeCourse.continueLearning,
                        )}
                        className="ss-enrolled-card__link"
                      >
                        Open Roadmap
                      </Link>
                    ) : null}
                    <Link
                      to={`/careers/${activeCourse.slug}`}
                      className="ss-enrolled-card__link"
                    >
                      Career Overview
                    </Link>
                    <Link
                      to={`/interview/${activeCourse.slug}`}
                      className="ss-enrolled-card__link"
                    >
                      Interview Prep
                    </Link>
                  </>
                ) : null}

                <Link to="/categories" className="ss-enrolled-card__link">
                  Switch Course
                </Link>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setUnenrollError(null);
                    setPendingUnenroll(activeCourse);
                  }}
                >
                  Unenroll
                </Button>
              </div>
            </article>
          </section>
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingUnenroll)}
        title={pendingUnenroll ? `Unenroll from ${pendingUnenroll.title}?` : 'Confirm unenrollment'}
        message="This removes the course from your active dashboard. Any previously completed canonical topics remain preserved if you re-enroll later."
        confirmLabel="Yes, unenroll"
        cancelLabel="Keep course"
        confirmVariant="danger"
        loading={unenrolling}
        error={unenrollError}
        onConfirm={handleConfirmUnenroll}
        onCancel={() => setPendingUnenroll(null)}
      />
    </div>
  );
}
