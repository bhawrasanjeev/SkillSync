import { Button } from '../Button/Button.jsx';
import './InterviewQuizResult.css';

/**
 * Displays server-graded MCQ results, accessible correctness badges, explanations,
 * and a clean repeatable Practice Again reset trigger.
 */
export function InterviewQuizResult({
  gradeResult,
  practicingAgain = false,
  onPracticeAgain,
}) {
  if (!gradeResult) {
    return null;
  }

  const { totalQuestions, correctCount, incorrectCount, percentage, results = [] } = gradeResult;

  return (
    <section className="ss-interview-section" aria-labelledby="interview-results-heading">
      <div className="ss-quiz-result-summary">
        <div className="ss-quiz-result-summary__top">
          <div>
            <span className="ss-quiz-result-summary__eyebrow">Server-Graded Practice</span>
            <h2 id="interview-results-heading" className="ss-quiz-result-summary__title">
              Score: {correctCount} of {totalQuestions} ({percentage}%)
            </h2>
          </div>

          <Button
            type="button"
            variant="primary"
            loading={practicingAgain}
            disabled={practicingAgain}
            onClick={onPracticeAgain}
          >
            Practice Again
          </Button>
        </div>

        <dl className="ss-quiz-result-stats">
          <div className="ss-quiz-result-stat">
            <dt>Total Questions</dt>
            <dd>{totalQuestions}</dd>
          </div>
          <div className="ss-quiz-result-stat ss-quiz-result-stat--correct">
            <dt>Correct</dt>
            <dd>{correctCount}</dd>
          </div>
          <div className="ss-quiz-result-stat ss-quiz-result-stat--incorrect">
            <dt>Incorrect</dt>
            <dd>{incorrectCount}</dd>
          </div>
          <div className="ss-quiz-result-stat">
            <dt>Percentage</dt>
            <dd>{percentage}%</dd>
          </div>
        </dl>

        <p className="ss-quiz-result-summary__note">
          Practice attempts are stateless and do not affect your curriculum roadmap progress.
        </p>
      </div>

      <ol className="ss-quiz-review-list">
        {results.map((item, idx) => (
          <li
            key={item.questionId}
            className={`ss-quiz-review-card${
              item.isCorrect ? ' ss-quiz-review-card--correct' : ' ss-quiz-review-card--incorrect'
            }`}
          >
            <div className="ss-quiz-review-card__top">
              <span className="ss-quiz-review-card__number">Question {idx + 1}</span>
              <span
                className={`ss-quiz-review-card__status ${
                  item.isCorrect
                    ? 'ss-quiz-review-card__status--correct'
                    : 'ss-quiz-review-card__status--incorrect'
                }`}
              >
                <span aria-hidden="true">{item.isCorrect ? '✓' : '✕'}</span>{' '}
                {item.isCorrect ? 'Correct' : 'Incorrect'}
              </span>
            </div>

            <pre className="ss-quiz-review-card__question">{item.question}</pre>

            <dl className="ss-quiz-review-card__answers">
              <div className="ss-quiz-review-card__row">
                <dt>Your Selected Answer</dt>
                <dd>{item.selectedAnswer}</dd>
              </div>
              <div className="ss-quiz-review-card__row">
                <dt>Correct Answer</dt>
                <dd>{item.correctAnswer}</dd>
              </div>
            </dl>

            {item.explanation ? (
              <div className="ss-quiz-review-card__explanation">
                <span className="ss-quiz-review-card__exp-label">Explanation</span>
                <pre className="ss-quiz-review-card__exp-text">{item.explanation}</pre>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
