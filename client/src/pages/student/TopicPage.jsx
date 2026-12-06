import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog/ConfirmDialog.jsx';
import { LanguageFilterBar } from '../../components/LanguageFilterBar/LanguageFilterBar.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { TopicFilesSection } from '../../components/TopicFilesSection/TopicFilesSection.jsx';
import { TopicLinksSection } from '../../components/TopicLinksSection/TopicLinksSection.jsx';
import { TopicNotesSection } from '../../components/TopicNotesSection/TopicNotesSection.jsx';
import { TopicVideoSection } from '../../components/TopicVideoSection/TopicVideoSection.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { enrollInCareer } from '../../services/enrollmentService.js';
import { markTopicCompleted, unmarkTopicCompleted } from '../../services/progressService.js';
import { getTopicLearning } from '../../services/topicService.js';
import { formatTopicDuration } from '../../utils/adminDisplay.js';
import './TopicPage.css';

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
 * language-filtered sectioned learning resources, and previous/next roadmap navigation.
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

  const [selectedLanguage, setSelectedLanguage] = useState('all');
  const [activeVideoId, setActiveVideoId] = useState(null);

  const [mutating, setMutating] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState(null);
  const [mutationError, setMutationError] = useState(null);
  const [switchConflict, setSwitchConflict] = useState(null);
  const [switchError, setSwitchError] = useState(null);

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
          setActiveVideoId(null);
          refreshSession();
          return null;
        }
        if (err?.status === 404 || err?.status === 400) {
          setActiveVideoId(null);
          setStatus('unavailable');
          setTopicData(null);
          setLoadError(err);
          return null;
        }
        if (!background) {
          setActiveVideoId(null);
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
    setSelectedLanguage('all');
    setActiveVideoId(null);
  }, [topicId]);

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

  const rawResources = topicData?.resources || [];

  const languageCounts = useMemo(() => {
    const counts = { all: rawResources.length, en: 0, hi: 0 };
    for (const item of rawResources) {
      if (item.language === 'en') {
        counts.en += 1;
      } else if (item.language === 'hi') {
        counts.hi += 1;
      }
    }
    return counts;
  }, [rawResources]);

  const filteredResources = useMemo(() => {
    if (selectedLanguage === 'all') {
      return rawResources;
    }
    return rawResources.filter((item) => item.language === selectedLanguage);
  }, [rawResources, selectedLanguage]);

  const groupedResources = useMemo(() => {
    const videos = [];
    const notes = [];
    const files = [];
    const links = [];

    for (const item of filteredResources) {
      if (item.type === 'video') {
        videos.push(item);
      } else if (item.type === 'note') {
        notes.push(item);
      } else if (item.type === 'pdf' || item.type === 'image') {
        files.push(item);
      } else if (item.type === 'link') {
        links.push(item);
      }
    }

    return { videos, notes, files, links };
  }, [filteredResources]);

  useEffect(() => {
    if (!activeVideoId) {
      return;
    }
    const stillVisible = groupedResources.videos.some((video) => video.id === activeVideoId);
    if (!stillVisible) {
      setActiveVideoId(null);
    }
  }, [activeVideoId, groupedResources.videos]);

  const handleLanguageChange = useCallback((nextLanguage) => {
    setSelectedLanguage(nextLanguage);
  }, []);

  const handleAuthExpired = useCallback(() => {
    setActiveVideoId(null);
    refreshSession();
  }, [refreshSession]);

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

  const handleEnrollInContext = async ({ replaceExisting = false } = {}) => {
    if (!topicData?.careerContext?.id || enrolling) {
      return;
    }
    const expectedKey = activeRouteKey;
    const careerTitle = topicData.careerContext.title;
    setEnrolling(true);
    setFeedbackMessage(null);
    setMutationError(null);
    setSwitchError(null);

    try {
      const res = await enrollInCareer(topicData.careerContext.id, { replaceExisting });
      if (activeRouteKeyRef.current !== expectedKey) {
        return;
      }
      setSwitchConflict(null);
      await fetchTopic({ background: true });
      if (activeRouteKeyRef.current === expectedKey) {
        setFeedbackMessage(
          res?.switchedFromCareer?.title
            ? `Switched active course from ${res.switchedFromCareer.title} to ${careerTitle}. Topic completion is now enabled.`
            : `Enrolled in ${careerTitle}. Topic completion controls are now enabled.`,
        );
      }
    } catch (err) {
      if (activeRouteKeyRef.current !== expectedKey) {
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
        setTopicData(null);
        return;
      }
      const message = err?.message || 'Unable to enroll right now. Please try again.';
      if (replaceExisting) {
        setSwitchError(message);
      } else {
        setMutationError(message);
      }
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
                    onClick={() => handleEnrollInContext({ replaceExisting: false })}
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
              Curated Learning Materials ({filteredResources.length}
              {selectedLanguage !== 'all' ? ` of ${resources.length}` : ''})
            </h2>
            <p className="ss-topic-resources__subtitle">
              Verified free study materials for {topic.title}, organized by format and ordered for
              learning clarity.
            </p>
          </div>
          {resources.length > 0 ? (
            <LanguageFilterBar
              selectedLanguage={selectedLanguage}
              counts={languageCounts}
              onChange={handleLanguageChange}
            />
          ) : null}
        </div>

        {resources.length === 0 ? (
          <StateMessage
            status="empty"
            title="No learning materials listed yet"
            message="Verified resources for this topic will appear here once published."
          />
        ) : filteredResources.length === 0 ? (
          <div className="ss-topic-resources__empty-filter">
            <StateMessage
              status="empty"
              title="No materials match this language filter"
              message={`No ${
                selectedLanguage === 'hi' ? 'Hindi' : 'English'
              } resources are currently curated for ${topic.title}.`}
              actionLabel="Reset Language Filter"
              onAction={() => setSelectedLanguage('all')}
            />
          </div>
        ) : (
          <div className="ss-topic-resources__sections">
            {groupedResources.videos.length > 0 ? (
              <TopicVideoSection
                videos={groupedResources.videos}
                topicId={topic.id}
                activeVideoId={activeVideoId}
                onSelectVideo={setActiveVideoId}
              />
            ) : null}

            {groupedResources.notes.length > 0 ? (
              <TopicNotesSection notes={groupedResources.notes} topicId={topic.id} />
            ) : null}

            {groupedResources.files.length > 0 ? (
              <TopicFilesSection
                files={groupedResources.files}
                topicId={topic.id}
                onAuthExpired={handleAuthExpired}
              />
            ) : null}

            {groupedResources.links.length > 0 ? (
              <TopicLinksSection links={groupedResources.links} />
            ) : null}
          </div>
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

      <ConfirmDialog
        open={Boolean(switchConflict)}
        title={`Switch active course to ${careerContext.title}?`}
        message={`You are currently enrolled in "${switchConflict?.title || 'another course'}". Only one active career course is allowed at a time. Switching deactivates "${switchConflict?.title || 'your previous course'}" and activates ${careerContext.title}; completed canonical topics stay saved.`}
        confirmLabel={`Switch to ${careerContext.title}`}
        cancelLabel="Keep current course"
        confirmVariant="primary"
        loading={enrolling}
        error={switchError}
        onConfirm={() => handleEnrollInContext({ replaceExisting: true })}
        onCancel={() => {
          if (!enrolling) {
            setSwitchConflict(null);
            setSwitchError(null);
          }
        }}
      />
    </div>
  );
}
