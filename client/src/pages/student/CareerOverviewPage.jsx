import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useAuth } from '../../hooks/useAuth.js';
import { getCareerOverview } from '../../services/discoveryService.js';
import {
  enrollInCareer,
  getMyEnrollments,
  unenrollFromCareer,
} from '../../services/enrollmentService.js';
import {
  formatCountLabel,
  formatEstimatedEffort,
} from '../../utils/discoveryDisplay.js';
import './CareerOverviewPage.css';

/**
 * Displays career summary, derived learning effort, beginner onboarding guidance,
 * and Single Active Course enrollment + Confirm-to-Switch actions.
 */
export function CareerOverviewPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const activeSlugRef = useRef(slug);

  const { status, data, error, retry } = useAsyncResource(
    async (signal) => {
      const overviewData = await getCareerOverview(slug, { signal });
      const enrollmentsData = await getMyEnrollments({ signal });
      return {
        career: overviewData.career,
        enrollments: enrollmentsData?.enrollments || [],
      };
    },
    [slug],
  );

  const career = data?.career || null;
  const serverEnrolled = Boolean(
    career && data?.enrollments?.some((item) => item.careerId === career.id),
  );
  const serverOtherEnrollment =
    career && Array.isArray(data?.enrollments)
      ? data.enrollments.find((item) => item.careerId !== career.id) || null
      : null;

  const [isEnrolled, setIsEnrolled] = useState(false);
  const [otherActiveCareer, setOtherActiveCareer] = useState(null);
  const [mutating, setMutating] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [actionError, setActionError] = useState(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmError, setConfirmError] = useState(null);

  const [switchConflict, setSwitchConflict] = useState(null);
  const [switchError, setSwitchError] = useState(null);

  useEffect(() => {
    setIsEnrolled(serverEnrolled);
    setOtherActiveCareer(serverOtherEnrollment);
  }, [serverEnrolled, serverOtherEnrollment, slug]);

  useEffect(() => {
    activeSlugRef.current = slug;
    setMutating(false);
    setActionMessage(null);
    setActionError(null);
    setConfirmOpen(false);
    setConfirmError(null);
    setSwitchConflict(null);
    setSwitchError(null);
  }, [slug]);

  useEffect(() => {
    if (status === 'error' && error?.status === 401) {
      refreshSession();
    }
  }, [status, error, refreshSession]);

  const executeEnroll = async ({ replaceExisting = false } = {}) => {
    if (!career || mutating) {
      return;
    }
    const requestSlug = slug;
    setMutating(true);
    setActionError(null);
    setSwitchError(null);
    setActionMessage(null);

    try {
      const res = await enrollInCareer(career.id, { replaceExisting });
      if (activeSlugRef.current !== requestSlug) {
        return;
      }
      setIsEnrolled(true);
      setOtherActiveCareer(null);
      setSwitchConflict(null);
      if (res?.switchedFromCareer?.title) {
        setActionMessage(
          `Switched active course from ${res.switchedFromCareer.title} to ${career.title}. Saved topic progress remains intact.`,
        );
      } else {
        setActionMessage(`Enrolled in ${career.title}. Manage your active course from your dashboard.`);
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
          title: err?.details?.activeCareer?.title || otherActiveCareer?.title || 'your current course',
        });
        return;
      }
      const message = err?.message || 'Unable to enroll right now. Please try again.';
      if (replaceExisting) {
        setSwitchError(message);
      } else {
        setActionError(message);
      }
    } finally {
      if (activeSlugRef.current === requestSlug) {
        setMutating(false);
      }
    }
  };

  const handleEnrollClick = async () => {
    if (!career || mutating) {
      return;
    }
    if (otherActiveCareer) {
      setSwitchError(null);
      setSwitchConflict({ title: otherActiveCareer.title });
      return;
    }
    await executeEnroll({ replaceExisting: false });
  };

  const handleConfirmUnenroll = async () => {
    if (!career || mutating) {
      return;
    }
    const requestSlug = slug;
    setMutating(true);
    setConfirmError(null);
    setActionMessage(null);
    try {
      await unenrollFromCareer(career.id);
      if (activeSlugRef.current !== requestSlug) {
        return;
      }
      setIsEnrolled(false);
      setConfirmOpen(false);
      setActionMessage(`Unenrolled from ${career.title}. Your topic progress remains preserved.`);
    } catch (err) {
      if (activeSlugRef.current !== requestSlug) {
        return;
      }
      if (err?.status === 401) {
        setConfirmOpen(false);
        refreshSession();
        return;
      }
      setConfirmError(err?.message || 'Unable to unenroll right now. Please try again.');
    } finally {
      if (activeSlugRef.current === requestSlug) {
        setMutating(false);
      }
    }
  };

  return (
    <div className="ss-career-overview">
      <nav aria-label="Breadcrumb" className="ss-overview-breadcrumb">
        <Link to="/categories" className="ss-overview-breadcrumb__link">
          Explore Categories
        </Link>
        {career?.category ? (
          <>
            <span aria-hidden="true">/</span>
            <Link
              to={`/categories/${career.category.slug}`}
              className="ss-overview-breadcrumb__link"
            >
              {career.category.name}
            </Link>
          </>
        ) : null}
        <span aria-hidden="true">/</span>
        <span className="ss-overview-breadcrumb__current" aria-current="page">
          {career?.title || slug}
        </span>
      </nav>

      {status === 'loading' ? (
        <StateMessage
          status="loading"
          title="Loading career overview"
          message="Retrieving onboarding guidance and derived roadmap estimates."
        />
      ) : null}

      {status === 'unavailable' ? (
        <StateMessage
          status="empty"
          title="Career roadmap unavailable"
          message="This career path is either unavailable or does not yet have a published roadmap with verified resources."
          actionLabel="Explore categories"
          onAction={() => navigate('/categories')}
        />
      ) : null}

      {status === 'error' ? (
        <StateMessage
          status="error"
          title="Unable to load career overview"
          message={error?.message || 'Could not load this career path right now.'}
          actionLabel="Try again"
          onAction={retry}
        />
      ) : null}

      {status === 'success' && career ? (
        <>
          <header className="ss-career-hero">
            <div className="ss-career-hero__top">
              <div className="ss-career-hero__copy">
                <div className="ss-career-hero__badges">
                  <span className="ss-career-hero__category">{career.category.name}</span>
                  {isEnrolled ? (
                    <span className="ss-career-hero__enrolled-badge">Active Course</span>
                  ) : null}
                </div>
                <h1 className="ss-career-hero__title">{career.title}</h1>
                <p className="ss-career-hero__description">{career.description}</p>
              </div>

              <div className="ss-career-hero__mini-graph" aria-hidden="true">
                <span className="ss-career-mini-node ss-career-mini-node--root">
                  {career.title}
                </span>
                <div className="ss-career-mini-branch">
                  <span className="ss-career-mini-node">Foundations</span>
                  <span className="ss-career-mini-node">Core Applied</span>
                </div>
                <div className="ss-career-mini-branch">
                  <span className="ss-career-mini-node">
                    {formatCountLabel(career.requiredTopicCount, 'Topic', 'Topics')}
                  </span>
                  <span className="ss-career-mini-node">Capstone</span>
                </div>
              </div>
            </div>

            <dl className="ss-career-hero__stats">
              <div className="ss-career-hero__stat">
                <dt>Estimated Effort</dt>
                <dd>{formatEstimatedEffort(career.estimatedHours, career.estimatedMinutes)}</dd>
              </div>
              <div className="ss-career-hero__stat">
                <dt>Required Topics</dt>
                <dd>{formatCountLabel(career.requiredTopicCount, 'canonical topic', 'canonical topics')}</dd>
              </div>
              <div className="ss-career-hero__stat">
                <dt>Pace Note</dt>
                <dd>Self-paced hours, not a fixed deadline</dd>
              </div>
            </dl>

            <div className="ss-career-hero__actions">
              {isEnrolled ? (
                <>
                  <Link
                    to={`/roadmaps/${career.slug}`}
                    className="ss-career-hero__gold-link"
                  >
                    Open Interactive Roadmap
                  </Link>
                  <Link to="/dashboard" className="ss-career-hero__back-link">
                    View in Dashboard
                  </Link>
                  <Button
                    variant="secondary"
                    disabled={mutating}
                    onClick={() => {
                      setConfirmError(null);
                      setConfirmOpen(true);
                    }}
                  >
                    Unenroll
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="gold"
                    loading={mutating}
                    onClick={handleEnrollClick}
                  >
                    {otherActiveCareer ? 'Switch to this Career' : 'Enroll in this Career'}
                  </Button>
                  <Link
                    to={`/roadmaps/${career.slug}`}
                    className="ss-career-hero__back-link"
                  >
                    Preview Roadmap
                  </Link>
                </>
              )}

              <Link
                to={`/interview/${career.slug}`}
                className="ss-career-hero__back-link"
              >
                Interview Preparation
              </Link>

              <Link
                to={`/categories/${career.category.slug}`}
                className="ss-career-hero__back-link"
              >
                Back to {career.category.name}
              </Link>
            </div>

            {actionMessage ? (
              <p className="ss-career-hero__feedback" role="status" aria-live="polite">
                {actionMessage}
              </p>
            ) : null}

            {actionError ? (
              <p className="ss-career-hero__error" role="alert">
                {actionError}
              </p>
            ) : null}

            <p className="ss-career-hero__notice">
              Students focus on one active career path at a time. Switching tracks later keeps all
              completed canonical topics preserved.
            </p>
          </header>

          <section aria-labelledby="before-you-start-heading" className="ss-onboarding">
            <div className="ss-onboarding__intro">
              <h2 id="before-you-start-heading">Before you start</h2>
              <p className="ss-onboarding__subtitle">
                Review these beginner prerequisites, software tools, and study tips before beginning
                this career path.
              </p>
            </div>

            <div className="ss-onboarding__grid">
              <article className="ss-onboarding__card">
                <h3>Prerequisites</h3>
                <ul className="ss-onboarding__list">
                  {career.onboarding.prerequisites.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>

              <article className="ss-onboarding__card">
                <h3>Required tools</h3>
                <ul className="ss-onboarding__list">
                  {career.onboarding.requiredTools.map((tool) => (
                    <li key={tool}>{tool}</li>
                  ))}
                </ul>
              </article>

              <article className="ss-onboarding__card ss-onboarding__card--full">
                <h3>How to follow this roadmap</h3>
                <p className="ss-onboarding__guide">{career.onboarding.howToFollow}</p>
              </article>
            </div>
          </section>

          <ConfirmDialog
            open={confirmOpen}
            title={`Unenroll from ${career.title}?`}
            message="This removes the career path from your active dashboard. Any completed canonical topics remain preserved if you enroll again later."
            confirmLabel="Yes, unenroll"
            cancelLabel="Keep enrollment"
            confirmVariant="danger"
            loading={mutating}
            error={confirmError}
            onConfirm={handleConfirmUnenroll}
            onCancel={() => setConfirmOpen(false)}
          />

          <ConfirmDialog
            open={Boolean(switchConflict)}
            title={`Switch active course to ${career.title}?`}
            message={`You are currently enrolled in "${switchConflict?.title || 'another course'}". Only one active career course is allowed at a time. Switching will deactivate "${switchConflict?.title || 'your previous course'}" and activate ${career.title}; any completed canonical topics stay saved.`}
            confirmLabel={`Switch to ${career.title}`}
            cancelLabel="Keep current course"
            confirmVariant="primary"
            loading={mutating}
            error={switchError}
            onConfirm={() => executeEnroll({ replaceExisting: true })}
            onCancel={() => {
              if (!mutating) {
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
