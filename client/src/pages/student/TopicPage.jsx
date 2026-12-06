import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { enrollInCareer } from '../../services/enrollmentService.js';
import { markTopicCompleted, unmarkTopicCompleted } from '../../services/progressService.js';
import { getTopicLearning } from '../../services/topicService.js';
import { formatByteSize, formatTopicDuration, formatVideoDuration } from '../../utils/adminDisplay.js';
import './TopicPage.css';

const TYPE_LABELS = Object.freeze({
  video: 'Video Lecture',
  note: 'Study Note',
  link: 'Reference Link',
  pdf: 'PDF Material',
  image: 'Diagram / Image',
});

const LANGUAGE_LABELS = Object.freeze({
  en: 'English',
  hi: 'Hindi',
});

function formatCompletedDate(isoValue) {
  if (!isoValue) {
    return null;
  }
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function capitalizeLabel(value) {
  if (typeof value !== 'string' || !value) {
    return '';
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Student canonical topic learning page displaying career context, synchronized progress controls,
 * previous/next roadmap navigation, and curated eligible resource inventory foundation.
 */
export function TopicPage() {
  const { topicId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();

  const requestedCareerSlug = searchParams.get('career') || '';

  const [status, setStatus] = useState('loading');
  const [topicData, setTopicData] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const [mutating, setMutating] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState(null);
  const [mutationError, setMutationError] = useState(null);

  const activeRouteKey = `${topicId}::${requestedCareerSlug}`;
  const activeRouteKeyRef = useRef(activeRouteKey);
  const requestSeqRef = useRef(0);

  const fetchTopic = useCallback(
    async ({ signal, background = false } = {}) => {
      const requestSeq = ++requestSeqRef.current;
      const expectedKey = `${topicId}::${requestedCareerSlug}`;

      if (!background) {
        setStatus('loading');
        setLoadError(null);
      }

      try {
        const result = await getTopicLearning(topicId, {
          careerSlug: requestedCareerSlug,
          signal,
        });
        if (
          signal?.aborted ||
          activeRouteKeyRef.current !== expectedKey ||
          requestSeqRef.current !== requestSeq
        ) {
          return null;
        }
        setTopicData(result);
        setStatus('success');
        setLoadError(null);
        return result;
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          return null;
        }
        if (activeRouteKeyRef.current !== expectedKey || requestSeqRef.current !== requestSeq) {
          return null;
        }
        if (err?.status === 401) {
          refreshSession();
          return null;
        }
        if (err?.status === 404 || err?.status === 400) {
          setStatus('unavailable');
          setTopicData(null);
          setLoadError(err);
          return null;
        }
        if (!background) {
          setStatus('error');
          setTopicData(null);
          setLoadError(err);
        }
        throw err;
      }
    },
    [topicId, requestedCareerSlug, refreshSession],
  );

  useEffect(() => {
    activeRouteKeyRef.current = activeRouteKey;
    setMutating(false);
    setEnrolling(false);
    setFeedbackMessage(null);
    setMutationError(null);

    const controller = new AbortController();
    fetchTopic({ signal: controller.signal }).catch(() => {});
    return () => controller.abort();
  }, [activeRouteKey, fetchTopic]);

  const handleToggleCompletion = async () => {
    if (!topicData || mutating || !topicData.progress?.canMutateProgress) {
      return;
    }
    const expectedKey = activeRouteKey;
    const wasCompleted = Boolean(topicData.progress.completed);
    setMutating(true);
    setFeedbackMessage(null);
    setMutationError(null);

    try {
      if (wasCompleted) {
        await unmarkTopicCompleted(topicData.topic.id);
      } else {
        await markTopicCompleted(topicData.topic.id);
      }

      if (activeRouteKeyRef.current !== expectedKey) {
        return;
      }

      const refreshed = await fetchTopic({ background: true });
      if (refreshed && activeRouteKeyRef.current === expectedKey) {
        setFeedbackMessage(
          wasCompleted
            ? `Marked ${topicData.topic.title} as incomplete across your enrolled paths.`
            : `Marked ${topicData.topic.title} as complete across all shared enrolled paths.`,
        );
      }
    } catch (err) {
      if (activeRouteKeyRef.current !== expectedKey) {
        return;
      }
      if (err?.status === 401) {
        refreshSession();
        return;
      }
      if (err?.status === 404) {
        setStatus('unavailable');
        setTopicData(null);
        return;
      }
      setMutationError(err?.message || 'Unable to update completion right now. Please try again.');
    } finally {
      if (activeRouteKeyRef.current === expectedKey) {
        setMutating(false);
      }
    }
  };

  const handleEnrollInContext = async () => {
    if (!topicData?.careerContext?.id || enrolling) {
      return;
    }
    const expectedKey = activeRouteKey;
    const careerTitle = topicData.careerContext.title;
    setEnrolling(true);
    setFeedbackMessage(null);
    setMutationError(null);

    try {
      await enrollInCareer(topicData.careerContext.id);
      if (activeRouteKeyRef.current !== expectedKey) {
        return;
      }
      await fetchTopic({ background: true });
      if (activeRouteKeyRef.current === expectedKey) {
        setFeedbackMessage(`Enrolled in ${careerTitle}. Topic completion controls are now enabled.`);
      }
    } catch (err) {
      if (activeRouteKeyRef.current !== expectedKey) {
        return;
      }
      if (err?.status === 401) {
        refreshSession();
        return;
      }
      if (err?.status === 404) {
        setStatus('unavailable');
        setTopicData(null);
        return;
      }
      setMutationError(err?.message || 'Unable to enroll right now. Please try again.');
    } finally {
      if (activeRouteKeyRef.current === expectedKey) {
        setEnrolling(false);
      }
    }
  };

  if (status === 'loading') {
    return (
      <div className="ss-topic-page">
        <StateMessage
          status="loading"
          title="Loading topic workspace"
          message="Fetching canonical topic details, career context, and curated materials."
        />
      </div>
    );
  }

  if (status === 'unavailable') {
    return (
      <div className="ss-topic-page">
        <StateMessage
          status="empty"
          title="Topic unavailable"
          message="This topic does not exist or is not currently part of a published career roadmap."
          actionLabel="Back to Dashboard"
          onAction={() => navigate('/dashboard')}
        />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="ss-topic-page">
        <StateMessage
          status="error"
          title="Unable to load topic"
          message={loadError?.message || 'Could not load learning materials right now.'}
          actionLabel="Try again"
          onAction={() => fetchTopic().catch(() => {})}
        />
      </div>
    );
  }

  const {
    topic,
    progress,
    careerContext,
    contextFallbackApplied,
    eligibleCareerContexts = [],
    navigation = {},
    resources = [],
  } = topicData;

  const roadmapBackHref = `/roadmaps/${encodeURIComponent(careerContext.slug)}${
    careerContext.nodeId ? `?focusNode=${encodeURIComponent(careerContext.nodeId)}` : ''
  }`;
  const completedDateLabel = formatCompletedDate(progress.completedAt);

  return (
    <div className="ss-topic-page">
      <nav aria-label="Breadcrumb" className="ss-topic-breadcrumb">
        <Link to="/dashboard" className="ss-topic-breadcrumb__link">
          Dashboard
        </Link>
        {careerContext.category ? (
          <>
            <span aria-hidden="true">/</span>
            <Link
              to={`/categories/${encodeURIComponent(careerContext.category.slug)}`}
              className="ss-topic-breadcrumb__link"
            >
              {careerContext.category.name}
            </Link>
          </>
        ) : null}
        <span aria-hidden="true">/</span>
        <Link
          to={`/careers/${encodeURIComponent(careerContext.slug)}`}
          className="ss-topic-breadcrumb__link"
        >
          {careerContext.title}
        </Link>
        <span aria-hidden="true">/</span>
        <Link to={roadmapBackHref} className="ss-topic-breadcrumb__link">
          Roadmap
        </Link>
        <span aria-hidden="true">/</span>
        <span className="ss-topic-breadcrumb__current" aria-current="page">
          {topic.title}
        </span>
      </nav>

      {contextFallbackApplied ? (
        <div className="ss-topic-notice" role="status" aria-live="polite">
          The requested career context is unavailable or does not include this topic. Showing
          navigation context for <strong>{careerContext.title}</strong>.
        </div>
      ) : null}

      <header className="ss-topic-hero">
        <div className="ss-topic-hero__top">
          <div className="ss-topic-hero__badges">
            <span className="ss-topic-badge ss-topic-badge--career">
              {careerContext.title}
            </span>
            {careerContext.displayOrder ? (
              <span className="ss-topic-badge ss-topic-badge--neutral">
                Step {careerContext.displayOrder}
              </span>
            ) : null}
            <span className="ss-topic-badge ss-topic-badge--neutral">
              {capitalizeLabel(topic.level)}
            </span>
            {careerContext.requirement ? (
              <span className="ss-topic-badge ss-topic-badge--neutral">
                {capitalizeLabel(careerContext.requirement)}
              </span>
            ) : null}
            <span
              className={`ss-topic-badge ${
                progress.completed ? 'ss-topic-badge--success' : 'ss-topic-badge--pending'
              }`}
            >
              {progress.completed ? 'Completed' : 'Not completed'}
            </span>
          </div>

          <Link to={roadmapBackHref} className="ss-topic-hero__back-link">
            Back to {careerContext.title} Roadmap
          </Link>
        </div>

        <h1 className="ss-topic-hero__title">{topic.title}</h1>
        {topic.description ? (
          <p className="ss-topic-hero__description">{topic.description}</p>
        ) : null}

        <div className="ss-topic-hero__footer">
          <div className="ss-topic-hero__estimate">
            <span className="ss-topic-hero__estimate-label">Approximate Learning Time:</span>
            <strong>{formatTopicDuration(topic.estimatedMinutes)}</strong> (self-paced estimate)
          </div>

          <div className="ss-topic-hero__controls">
            {progress.canMutateProgress ? (
              <div className="ss-topic-progress-box">
                <Button
                  type="button"
                  variant={progress.completed ? 'secondary' : 'primary'}
                  loading={mutating}
                  disabled={mutating}
                  onClick={handleToggleCompletion}
                >
                  {progress.completed ? 'Mark as Incomplete' : 'Mark as Complete'}
                </Button>
                <p className="ss-topic-progress-box__hint">
                  {progress.completed
                    ? completedDateLabel
                      ? `Completed on ${completedDateLabel}. Progress syncs across all matching roadmaps.`
                      : 'Progress syncs across all matching roadmaps.'
                    : careerContext.enrolled
                      ? 'Manual completion — you can explore topics in any order.'
                      : 'Completion enabled via another active enrolled career using this shared topic.'}
                </p>
              </div>
            ) : (
              <div className="ss-topic-locked-box">
                <p className="ss-topic-locked-box__copy">
                  You can browse curated materials freely in preview mode. Enroll in{' '}
                  <strong>{careerContext.title}</strong> (or another active path covering this
                  topic) to mark it complete and save progress.
                </p>
                <div className="ss-topic-locked-box__actions">
                  <Button
                    type="button"
                    variant="primary"
                    loading={enrolling}
                    disabled={enrolling}
                    onClick={handleEnrollInContext}
                  >
                    Enroll in {careerContext.title}
                  </Button>
                  <Link
                    to={`/careers/${encodeURIComponent(careerContext.slug)}`}
                    className="ss-topic-locked-box__link"
                  >
                    Career Overview
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {feedbackMessage ? (
          <p className="ss-topic-alert ss-topic-alert--success" role="status" aria-live="polite">
            {feedbackMessage}
          </p>
        ) : null}

        {mutationError ? (
          <p className="ss-topic-alert ss-topic-alert--error" role="alert">
            {mutationError}
          </p>
        ) : null}
      </header>

      {eligibleCareerContexts.length > 1 ? (
        <section className="ss-topic-shared" aria-label="Shared canonical topic paths">
          <div className="ss-topic-shared__copy">
            <h2 className="ss-topic-shared__title">
              Shared Across {eligibleCareerContexts.length} Career Paths
            </h2>
            <p className="ss-topic-shared__desc">
              Completion status on this canonical topic synchronizes automatically across every
              enrolled career path below. Switch viewing context without leaving this topic:
            </p>
          </div>
          <ul className="ss-topic-shared__list">
            {eligibleCareerContexts.map((ctx) => {
              const isCurrent = ctx.slug === careerContext.slug;
              return (
                <li key={ctx.id}>
                  <Link
                    to={`/topics/${encodeURIComponent(topic.id)}?career=${encodeURIComponent(ctx.slug)}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    className={`ss-topic-shared__chip${
                      isCurrent ? ' ss-topic-shared__chip--active' : ''
                    }`}
                  >
                    <span>{ctx.title}</span>
                    {ctx.enrolled ? (
                      <span className="ss-topic-shared__enrolled-dot">Enrolled</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="ss-topic-resources" aria-labelledby="resources-heading">
        <div className="ss-topic-resources__header">
          <div>
            <h2 id="resources-heading" className="ss-topic-resources__title">
              Curated Learning Materials ({resources.length})
            </h2>
            <p className="ss-topic-resources__subtitle">
              Verified free study materials curated for {topic.title}, ordered by learning sequence.
            </p>
          </div>
        </div>

        {resources.length === 0 ? (
          <StateMessage
            status="empty"
            title="No learning materials listed yet"
            message="Verified resources for this topic will appear here once published."
          />
        ) : (
          <ul className="ss-topic-resources__list">
            {resources.map((res) => (
              <li key={res.id} className="ss-topic-resource-item">
                <div className="ss-topic-resource-item__top">
                  <span className="ss-topic-resource-item__type">
                    {TYPE_LABELS[res.type] || res.type}
                  </span>
                  <span className="ss-topic-resource-item__lang">
                    {LANGUAGE_LABELS[res.language] || res.language}
                  </span>
                </div>

                <h3 className="ss-topic-resource-item__title">{res.title}</h3>
                {res.description ? (
                  <p className="ss-topic-resource-item__desc">{res.description}</p>
                ) : null}

                {res.type === 'video' && res.video ? (
                  <p className="ss-topic-resource-item__meta">
                    Channel: <strong>{res.video.channelName || 'Verified Video'}</strong> · Duration:{' '}
                    {formatVideoDuration(res.video.durationSeconds)}
                  </p>
                ) : null}

                {res.type === 'note' && res.note ? (
                  <pre className="ss-topic-resource-item__note-preview">{res.note.content}</pre>
                ) : null}

                {res.type === 'link' && res.link ? (
                  <p className="ss-topic-resource-item__meta">
                    Source: <strong>{res.link.providerName || 'External Resource'}</strong> ·{' '}
                    <a href={res.link.url} target="_blank" rel="noopener noreferrer">
                      Open Reference Link
                    </a>
                  </p>
                ) : null}

                {(res.type === 'pdf' || res.type === 'image') && res.file ? (
                  <p className="ss-topic-resource-item__meta">
                    File: <strong>{res.file.originalName}</strong> ·{' '}
                    {formatByteSize(res.file.sizeBytes)} ·{' '}
                    <a href={res.file.fileUrl} target="_blank" rel="noopener noreferrer">
                      {res.type === 'pdf' ? 'Download Authorized PDF' : 'Open Authorized Image'}
                    </a>
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav className="ss-topic-pagination" aria-label="Recommended career topic navigation">
        <div className="ss-topic-pagination__slot">
          {navigation.previousTopic ? (
            <Link
              to={`/topics/${encodeURIComponent(
                navigation.previousTopic.topicId,
              )}?career=${encodeURIComponent(careerContext.slug)}`}
              className="ss-topic-pagination__link"
            >
              <span className="ss-topic-pagination__dir">Previous Topic</span>
              <span className="ss-topic-pagination__name">{navigation.previousTopic.title}</span>
            </Link>
          ) : (
            <span className="ss-topic-pagination__empty">Start of {careerContext.title} roadmap</span>
          )}
        </div>

        <Link to={roadmapBackHref} className="ss-topic-pagination__roadmap">
          All Roadmap Topics
        </Link>

        <div className="ss-topic-pagination__slot ss-topic-pagination__slot--next">
          {navigation.nextTopic ? (
            <Link
              to={`/topics/${encodeURIComponent(
                navigation.nextTopic.topicId,
              )}?career=${encodeURIComponent(careerContext.slug)}`}
              className="ss-topic-pagination__link"
            >
              <span className="ss-topic-pagination__dir">Next Recommended Topic</span>
              <span className="ss-topic-pagination__name">{navigation.nextTopic.title}</span>
            </Link>
          ) : (
            <span className="ss-topic-pagination__empty">End of {careerContext.title} roadmap</span>
          )}
        </div>
      </nav>
    </div>
  );
}
