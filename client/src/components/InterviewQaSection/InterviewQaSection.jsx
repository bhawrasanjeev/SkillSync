import { useEffect, useState } from 'react';
import { Button } from '../Button/Button.jsx';
import { StateMessage } from '../StateMessage/StateMessage.jsx';
import './InterviewQaSection.css';

/**
 * Accessible expandable plain-text interview Q&A study cards.
 * Uses pure React state only and escapes all markup safely.
 */
export function InterviewQaSection({ qaItems = [], careerSlug }) {
  const [expandedIds, setExpandedIds] = useState({});

  useEffect(() => {
    setExpandedIds({});
  }, [careerSlug]);

  const toggleItem = (id) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const allExpanded =
    qaItems.length > 0 && qaItems.every((item) => Boolean(expandedIds[item.id]));

  const toggleAll = () => {
    if (allExpanded) {
      setExpandedIds({});
      return;
    }
    const next = {};
    for (const item of qaItems) {
      next[item.id] = true;
    }
    setExpandedIds(next);
  };

  return (
    <section className="ss-interview-section" aria-labelledby="interview-qa-heading">
      <div className="ss-interview-section__header">
        <div>
          <h2 id="interview-qa-heading" className="ss-interview-section__title">
            Questions &amp; Answers ({qaItems.length})
          </h2>
          <p className="ss-interview-section__subtitle">
            Review common career interview prompts and expand each sample answer when ready.
          </p>
        </div>

        {qaItems.length > 1 ? (
          <Button variant="ghost" size="sm" onClick={toggleAll}>
            {allExpanded ? 'Collapse All Answers' : 'Expand All Answers'}
          </Button>
        ) : null}
      </div>

      {qaItems.length === 0 ? (
        <StateMessage
          status="empty"
          title="No Q&amp;A questions published yet"
          message="Published interview Q&amp;A cards for this career path will appear here once curated."
        />
      ) : (
        <ol className="ss-qa-list">
          {qaItems.map((item, idx) => {
            const isOpen = Boolean(expandedIds[item.id]);
            const panelId = `qa-panel-${item.id}`;
            return (
              <li key={item.id} className="ss-qa-card">
                <div className="ss-qa-card__header">
                  <span className="ss-qa-card__number">Q&amp;A {idx + 1}</span>
                  <pre className="ss-qa-card__question">{item.question}</pre>
                </div>

                <div className="ss-qa-card__controls">
                  <button
                    type="button"
                    className="ss-qa-card__toggle"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleItem(item.id)}
                  >
                    {isOpen ? 'Hide Answer' : 'Show Answer'}
                  </button>
                </div>

                {isOpen ? (
                  <div id={panelId} className="ss-qa-card__panel">
                    <div className="ss-qa-card__block">
                      <span className="ss-qa-card__label">Suggested Answer</span>
                      <pre className="ss-qa-card__text">{item.answer}</pre>
                    </div>
                    {item.explanation ? (
                      <div className="ss-qa-card__block ss-qa-card__block--note">
                        <span className="ss-qa-card__label">Interviewer Note</span>
                        <pre className="ss-qa-card__text">{item.explanation}</pre>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
