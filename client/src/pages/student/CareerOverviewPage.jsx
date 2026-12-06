import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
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
 * Displays career summary, derived learning effort, beginner onboarding guidance, and enrollment actions.
 */
export function CareerOverviewPage() {
  const { slug } = useParams();
  const navigate = useNavigate();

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

  const [isEnrolled, setIsEnrolled] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmError, setConfirmError] = useState(null);

  useEffect(() => {
    setIsEnrolled(serverEnrolled);
  }, [serverEnrolled, slug]);

  useEffect(() => {
    setActionMessage(null);
    setActionError(null);
    setConfirmOpen(false);
    setConfirmError(null);
  }, [slug]);

  const handleEnroll = async () => {
    if (!career || mutating) {
      return;
    }
    setMutating(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await enrollInCareer(career.id);
      setIsEnrolled(true);
      setActionMessage(`Enrolled in ${career.title}. You can view and switch paths from your dashboard.`);
    } catch (err) {
      setActionError(err?.message || 'Unable to enroll right now. Please try again.');
    } finally {
      setMutating(false);
    }
  };

  const handleConfirmUnenroll = async () => {
    if (!career || mutating) {
      return;
    }
    setMutating(true);
    setConfirmError(null);
    setActionMessage(null);
    try {
      await unenrollFromCareer(career.id);
      setIsEnrolled(false);
      setConfirmOpen(false);
      setActionMessage(`Unenrolled from ${career.title}. Your topic progress remains preserved.`);
    } catch (err) {
      setConfirmError(err?.message || 'Unable to unenroll right now. Please try again.');
    } finally {
      setMutating(false);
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
            <div className="ss-career-hero__copy">
              <div className="ss-career-hero__badges">
                <span className="ss-career-hero__category">{career.category.name}</span>
                {isEnrolled ? (
                  <span className="ss-career-hero__enrolled-badge">Enrolled</span>
                ) : null}
              </div>
              <h1 className="ss-career-hero__title">{career.title}</h1>
              <p className="ss-career-hero__description">{career.description}</p>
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
                <dd>Approximate self-paced hours, not a fixed deadline</dd>
              </div>
            </dl>

            <div className="ss-career-hero__actions">
              {isEnrolled ? (
                <>
                  <Link
                    to={`/roadmaps/${career.slug}`}
                    className="ss-career-hero__dashboard-link"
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
                    variant="primary"
                    loading={mutating}
                    onClick={handleEnroll}
                  >
                    Enroll in this Career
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
              Self-paced estimates come from distinct required topics. You can enroll in multiple
              career paths at the same time and manage active paths from your dashboard.
            </p>
          </header>

          <section aria-labelledby="before-you-start-heading" className="ss-onboarding">
            <div className="ss-onboarding__intro">
              <h2 id="before-you-start-heading">Before You Start</h2>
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
                <h3>Required Tools</h3>
                <ul className="ss-onboarding__list">
                  {career.onboarding.requiredTools.map((tool) => (
                    <li key={tool}>{tool}</li>
                  ))}
                </ul>
              </article>

              <article className="ss-onboarding__card ss-onboarding__card--full">
                <h3>How to Follow This Roadmap</h3>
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
        </>
      ) : null}
    </div>
  );
}
