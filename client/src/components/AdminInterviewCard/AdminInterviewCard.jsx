import { Button } from '../Button/Button.jsx';
import {
  INTERVIEW_KIND_LABELS,
  formatAdminTimestamp,
} from '../../utils/adminDisplay.js';
import './AdminInterviewCard.css';

/**
 * Displays a single career interview question (MCQ or Study Q&A) with status badges,
 * plain-text code-safe rendering, revision metadata, and explicit CRUD + Publish/Unpublish actions.
 */
export function AdminInterviewCard({
  item,
  busy = false,
  onEdit,
  onTogglePublish,
  onRequestDelete,
}) {
  const isPublished = Boolean(item.published);
  const isMcq = item.kind === 'mcq';

  return (
    <article className="ss-admin-iv-card">
      <div className="ss-admin-iv-card__top">
        <div className="ss-admin-iv-card__badges">
          <span className="ss-admin-iv-badge ss-admin-iv-badge--kind">
            {INTERVIEW_KIND_LABELS[item.kind] || item.kind}
          </span>
          <span
            className={`ss-admin-iv-badge ${
              isPublished ? 'ss-admin-iv-badge--success' : 'ss-admin-iv-badge--neutral'
            }`}
          >
            {isPublished ? 'Published' : 'Draft / Unpublished'}
          </span>
        </div>

        <span className="ss-admin-iv-card__meta-code">
          rev {item.contentRevision} · order {item.sortOrder}
        </span>
      </div>

      <h3 className="ss-admin-iv-card__question">{item.question}</h3>

      {isMcq && Array.isArray(item.options) ? (
        <ol className="ss-admin-iv-card__options" aria-label="MCQ answer options">
          {item.options.map((optionText, index) => {
            const isCorrect = index === item.correctOptionIndex;
            return (
              <li
                key={index}
                className={`ss-admin-iv-card__option ${
                  isCorrect ? 'ss-admin-iv-card__option--correct' : ''
                }`}
              >
                <span className="ss-admin-iv-card__option-text">{optionText}</span>
                {isCorrect ? (
                  <span className="ss-admin-iv-card__correct-pill">Correct Answer</span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="ss-admin-iv-card__answer-box">
          <p className="ss-admin-iv-card__section-label">Model Answer</p>
          <pre className="ss-admin-iv-card__pre">{item.answer}</pre>
        </div>
      )}

      {item.explanation ? (
        <div className="ss-admin-iv-card__explanation-box">
          <p className="ss-admin-iv-card__section-label">Educational Explanation</p>
          <pre className="ss-admin-iv-card__pre">{item.explanation}</pre>
        </div>
      ) : null}

      <p className="ss-admin-iv-card__audit">
        Updated {formatAdminTimestamp(item.updatedAt)} · Created{' '}
        {formatAdminTimestamp(item.createdAt)}
      </p>

      <div className="ss-admin-iv-card__actions">
        <Button variant="secondary" size="sm" onClick={() => onEdit(item)} disabled={busy}>
          Edit
        </Button>

        <Button
          variant={isPublished ? 'secondary' : 'primary'}
          size="sm"
          loading={busy}
          disabled={busy}
          onClick={() => onTogglePublish(item, !isPublished)}
        >
          {isPublished ? 'Unpublish' : 'Publish'}
        </Button>

        <Button
          variant="danger"
          size="sm"
          onClick={() => onRequestDelete(item)}
          disabled={busy}
        >
          Delete
        </Button>
      </div>
    </article>
  );
}
