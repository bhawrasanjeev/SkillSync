import { Button } from '../Button/Button.jsx';
import { StateMessage } from '../StateMessage/StateMessage.jsx';
import './InterviewQuizSection.css';

/**
 * Repeatable MCQ quiz practice form. Answers remain strictly in temporary React state until
 * submitted to the server grading endpoint.
 */
export function InterviewQuizSection({
  mcqs = [],
  selectedAnswers = {},
  submitting = false,
  submitError = null,
  revisionConflictNotice = null,
  onSelectOption,
  onSubmit,
}) {
  const totalCount = mcqs.length;
  const answeredCount = mcqs.reduce(
    (count, item) => (Number.isInteger(selectedAnswers[item.id]) ? count + 1 : count),
    0,
  );
  const allAnswered = totalCount > 0 && answeredCount === totalCount;

  const handleFormSubmit = (event) => {
    event.preventDefault();
    if (!allAnswered || submitting) {
      return;
    }
    onSubmit();
  };

  return (
    <section className="ss-interview-section" aria-labelledby="interview-mcq-heading">
      <div className="ss-interview-section__header">
        <div>
          <h2 id="interview-mcq-heading" className="ss-interview-section__title">
            MCQ Practice ({totalCount})
          </h2>
          <p className="ss-interview-section__subtitle">
            Select an option for each question below and submit for instant server-side grading.
          </p>
        </div>

        {totalCount > 0 ? (
          <span className="ss-quiz-progress-badge" aria-live="polite">
            {answeredCount} of {totalCount} answered
          </span>
        ) : null}
      </div>

      {revisionConflictNotice ? (
        <div className="ss-quiz-alert ss-quiz-alert--warning" role="alert">
          <p>{revisionConflictNotice}</p>
        </div>
      ) : null}

      {totalCount === 0 ? (
        <StateMessage
          status="empty"
          title="No MCQ questions published yet"
          message="Multiple-choice practice questions for this career path will appear here once published."
        />
      ) : (
        <form className="ss-quiz-form" onSubmit={handleFormSubmit} noValidate>
          <ol className="ss-quiz-list">
            {mcqs.map((mcq, qIdx) => {
              const chosen = selectedAnswers[mcq.id];
              return (
                <li key={mcq.id} className="ss-quiz-card">
                  <fieldset className="ss-quiz-card__fieldset" disabled={submitting}>
                    <legend className="ss-quiz-card__legend">
                      <span className="ss-quiz-card__number">
                        Question {qIdx + 1} of {totalCount}
                      </span>
                    </legend>
                    <pre className="ss-quiz-card__question">{mcq.question}</pre>

                    <div className="ss-quiz-options">
                      {mcq.options.map((optionText, optIdx) => {
                        const inputId = `mcq-${mcq.id}-opt-${optIdx}`;
                        const isChecked = chosen === optIdx;
                        return (
                          <label
                            key={inputId}
                            htmlFor={inputId}
                            className={`ss-quiz-option${
                              isChecked ? ' ss-quiz-option--selected' : ''
                            }`}
                          >
                            <input
                              id={inputId}
                              type="radio"
                              name={`question-${mcq.id}`}
                              value={optIdx}
                              checked={isChecked}
                              onChange={() => onSelectOption(mcq.id, optIdx)}
                            />
                            <span className="ss-quiz-option__text">{optionText}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                </li>
              );
            })}
          </ol>

          {submitError ? (
            <div className="ss-quiz-alert ss-quiz-alert--error" role="alert">
              <p>{submitError}</p>
            </div>
          ) : null}

          <div className="ss-quiz-submit-bar">
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={!allAnswered || submitting}
            >
              {submitError ? 'Retry Quiz Submission' : 'Submit Answers for Grading'}
            </Button>
            {!allAnswered ? (
              <p className="ss-quiz-submit-bar__hint">
                Answer all {totalCount} questions above before submitting ({totalCount - answeredCount}{' '}
                remaining).
              </p>
            ) : (
              <p className="ss-quiz-submit-bar__hint">
                All {totalCount} questions answered. Submit to view verified answers and
                explanations.
              </p>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
