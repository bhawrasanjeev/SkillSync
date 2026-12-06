import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { InterviewQaSection } from '../../components/InterviewQaSection/InterviewQaSection.jsx';
import { InterviewQuizResult } from '../../components/InterviewQuizResult/InterviewQuizResult.jsx';
import { InterviewQuizSection } from '../../components/InterviewQuizSection/InterviewQuizSection.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { getCareerInterview, gradeCareerQuiz } from '../../services/interviewService.js';
import './InterviewPage.css';

/**
 * Student career interview preparation page displaying expandable Q&A study cards and
 * repeatable server-graded MCQ practice without storing attempt history or altering roadmap progress.
 */
export function InterviewPage() {
  const { careerSlug } = useParams();
  const navigate = useNavigate();
  const { user, refreshSession } = useAuth();

  const [status, setStatus] = useState('loading');
  const [interviewData, setInterviewData] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [gradeResult, setGradeResult] = useState(null);
  const [revisionConflictNotice, setRevisionConflictNotice] = useState(null);
  const [practicingAgain, setPracticingAgain] = useState(false);

  const activeSlugRef = useRef(careerSlug);
  const requestSeqRef = useRef(0);

  const fetchInterview = useCallback(
    async ({ signal, background = false } = {}) => {
      const requestSeq = ++requestSeqRef.current;
      const expectedSlug = careerSlug;

      if (!background) {
        setStatus('loading');
        setLoadError(null);
      }

      try {
        const result = await getCareerInterview(expectedSlug, { signal });
        if (
          signal?.aborted ||
          activeSlugRef.current !== expectedSlug ||
          requestSeqRef.current !== requestSeq
        ) {
          return null;
        }
        setInterviewData(result);
        setStatus('success');
        setLoadError(null);
        return result;
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          return null;
        }
        if (activeSlugRef.current !== expectedSlug || requestSeqRef.current !== requestSeq) {
          return null;
        }
        if (err?.status === 401) {
          refreshSession();
          return null;
        }
        if (err?.status === 404 || err?.status === 400) {
          setInterviewData(null);
          setSelectedAnswers({});
          setGradeResult(null);
          setStatus('unavailable');
          setLoadError(err);
          return null;
        }
        if (!background) {
          setInterviewData(null);
          setStatus('error');
          setLoadError(err);
        }
        throw err;
      }
    },
    [careerSlug, refreshSession],
  );

  useEffect(() => {
    activeSlugRef.current = careerSlug;
    setSelectedAnswers({});
    setSubmitting(false);
    setSubmitError(null);
    setGradeResult(null);
    setRevisionConflictNotice(null);
    setPracticingAgain(false);

    const controller = new AbortController();
    fetchInterview({ signal: controller.signal }).catch(() => {});
    return () => controller.abort();
  }, [careerSlug, fetchInterview]);

  // Clear local temporary quiz state immediately when user signs out
  useEffect(() => {
    if (!user) {
      setSelectedAnswers({});
      setGradeResult(null);
      setSubmitError(null);
      setRevisionConflictNotice(null);
    }
  }, [user]);

  const handleSelectOption = useCallback((questionId, optionIndex) => {
    setSubmitError(null);
    setRevisionConflictNotice(null);
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex,
    }));
  }, []);

  const handleSubmitQuiz = async () => {
    if (!interviewData || submitting) {
      return;
    }

    const expectedSlug = careerSlug;
    const answersPayload = (interviewData.mcqs || []).map((mcq) => ({
      questionId: mcq.id,
      selectedOptionIndex: selectedAnswers[mcq.id],
    }));

    setSubmitting(true);
    setSubmitError(null);
    setRevisionConflictNotice(null);

    try {
      const result = await gradeCareerQuiz(expectedSlug, {
        quizRevision: interviewData.quizRevision,
        answers: answersPayload,
      });

      if (activeSlugRef.current !== expectedSlug) {
        return;
      }

      setGradeResult(result);
    } catch (err) {
      if (activeSlugRef.current !== expectedSlug) {
        return;
      }

      if (err?.status === 401) {
        setSelectedAnswers({});
        setGradeResult(null);
        refreshSession();
        return;
      }

      if (err?.status === 404) {
        setInterviewData(null);
        setSelectedAnswers({});
        setGradeResult(null);
        setStatus('unavailable');
        return;
      }

      if (err?.status === 409) {
        // Clear old answers before reloading changed questions so answers never map to shifted items
        setSelectedAnswers({});
        setGradeResult(null);
        setSubmitError(null);
        try {
          await fetchInterview({ background: true });
          if (activeSlugRef.current === expectedSlug) {
            setRevisionConflictNotice(
              'The interview questions for this career have changed. The latest quiz has been loaded — please select your answers on the updated questions.',
            );
          }
        } catch {
          if (activeSlugRef.current === expectedSlug) {
            setSubmitError('Questions changed, and reloading failed. Please try again.');
          }
        }
        return;
      }

      // Recoverable network/rate-limit failure keeps selectedAnswers intact for retry
      setSubmitError(
        err?.message || 'Unable to grade your quiz right now. Your answers are preserved to retry.',
      );
    } finally {
      if (activeSlugRef.current === expectedSlug) {
        setSubmitting(false);
      }
    }
  };

  const handlePracticeAgain = async () => {
    if (practicingAgain) {
      return;
    }
    const expectedSlug = careerSlug;
    setPracticingAgain(true);
    setSelectedAnswers({});
    setGradeResult(null);
    setSubmitError(null);
    setRevisionConflictNotice(null);

    try {
      await fetchInterview({ background: true });
    } catch (err) {
      if (activeSlugRef.current === expectedSlug) {
        setSubmitError(err?.message || 'Unable to refresh quiz right now. Please try again.');
      }
    } finally {
      if (activeSlugRef.current === expectedSlug) {
        setPracticingAgain(false);
      }
    }
  };

  if (status === 'loading') {
    return (
      <div className="ss-interview-page">
        <StateMessage
          status="loading"
          title="Loading interview preparation"
          message="Fetching curated Q&A cards and multiple-choice practice questions."
        />
      </div>
    );
  }

  if (status === 'unavailable') {
    return (
      <div className="ss-interview-page">
        <StateMessage
          status="empty"
          title="Interview preparation unavailable"
          message="Interview preparation for this career path is unavailable or under review."
          actionLabel="Explore Careers"
          onAction={() => navigate('/categories')}
        />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="ss-interview-page">
        <StateMessage
          status="error"
          title="Unable to load interview preparation"
          message={loadError?.message || 'Could not retrieve interview practice questions right now.'}
          actionLabel="Try again"
          onAction={() => fetchInterview().catch(() => {})}
        />
      </div>
    );
  }

  const career = interviewData?.career;
  const qaItems = interviewData?.qaItems || [];
  const mcqs = interviewData?.mcqs || [];

  return (
    <div className="ss-interview-page">
      <nav aria-label="Breadcrumb" className="ss-interview-breadcrumb">
        <Link to="/dashboard" className="ss-interview-breadcrumb__link">
          Dashboard
        </Link>
        <span aria-hidden="true">/</span>
        <Link to={`/categories/${career.category.slug}`} className="ss-interview-breadcrumb__link">
          {career.category.name}
        </Link>
        <span aria-hidden="true">/</span>
        <Link to={`/careers/${career.slug}`} className="ss-interview-breadcrumb__link">
          {career.title}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="ss-interview-breadcrumb__current" aria-current="page">
          Interview Preparation
        </span>
      </nav>

      <header className="ss-interview-hero">
        <div className="ss-interview-hero__copy">
          <span className="ss-interview-hero__eyebrow">{career.category.name}</span>
          <h1 className="ss-interview-hero__title">{career.title} Interview Preparation</h1>
          <p className="ss-interview-hero__lead">
            Strengthen concept recall with expandable study Q&amp;A cards and repeatable,
            server-graded multiple-choice practice. Interview practice does not affect your roadmap
            progress percentage, and attempts are never stored.
          </p>
        </div>

        <div className="ss-interview-hero__actions">
          <Link to={`/careers/${career.slug}`} className="ss-interview-hero__nav-link">
            Back to Career
          </Link>
          <Link to={`/roadmaps/${career.slug}`} className="ss-interview-hero__nav-link">
            Back to Roadmap
          </Link>
        </div>
      </header>

      <InterviewQaSection qaItems={qaItems} careerSlug={career.slug} />

      {gradeResult ? (
        <InterviewQuizResult
          gradeResult={gradeResult}
          practicingAgain={practicingAgain}
          onPracticeAgain={handlePracticeAgain}
        />
      ) : (
        <InterviewQuizSection
          mcqs={mcqs}
          selectedAnswers={selectedAnswers}
          submitting={submitting}
          submitError={submitError}
          revisionConflictNotice={revisionConflictNotice}
          onSelectOption={handleSelectOption}
          onSubmit={handleSubmitQuiz}
        />
      )}
    </div>
  );
}
