import { useEffect, useState } from 'react';
import { Button } from '../Button/Button.jsx';
import './TopicNotesSection.css';

const LANGUAGE_LABELS = Object.freeze({
  en: 'English',
  hi: 'Hindi',
});

const COLLAPSE_CHAR_THRESHOLD = 320;
const COLLAPSE_LINE_THRESHOLD = 6;

function isLongNoteContent(text) {
  if (typeof text !== 'string') {
    return false;
  }
  return text.length > COLLAPSE_CHAR_THRESHOLD || text.split('\n').length > COLLAPSE_LINE_THRESHOLD;
}

/**
 * Study Notes section rendering administrator-authored notes as escaped plain text
 * with preserved line breaks, code snippet readability on mobile, and expandable long-note toggles.
 */
export function TopicNotesSection({ notes = [], topicId }) {
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  useEffect(() => {
    setExpandedIds(new Set());
  }, [topicId]);

  if (notes.length === 0) {
    return null;
  }

  const toggleExpand = (noteId) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(noteId)) {
        next.delete(noteId);
      } else {
        next.add(noteId);
      }
      return next;
    });
  };

  return (
    <section className="ss-notes-section" aria-labelledby="topic-notes-heading">
      <div className="ss-notes-section__header">
        <h2 id="topic-notes-heading" className="ss-notes-section__title">
          Study Notes ({notes.length})
        </h2>
        <p className="ss-notes-section__subtitle">
          Curated plain-text summaries and practical syntax examples.
        </p>
      </div>

      <ul className="ss-notes-section__list">
        {notes.map((note) => {
          const content = note.note?.content || '';
          const longNote = isLongNoteContent(content);
          const isExpanded = !longNote || expandedIds.has(note.id);
          const bodyId = `note-body-${note.id}`;

          return (
            <li key={note.id} className="ss-note-card">
              <div className="ss-note-card__top">
                <span className="ss-note-card__lang">
                  {LANGUAGE_LABELS[note.language] || note.language}
                </span>
              </div>

              <h3 className="ss-note-card__title">{note.title}</h3>
              {note.description ? (
                <p className="ss-note-card__desc">{note.description}</p>
              ) : null}

              <div
                id={bodyId}
                className={`ss-note-card__body${
                  !isExpanded ? ' ss-note-card__body--collapsed' : ''
                }`}
              >
                <pre className="ss-note-card__pre">{content}</pre>
              </div>

              {longNote ? (
                <div className="ss-note-card__actions">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-expanded={isExpanded}
                    aria-controls={bodyId}
                    onClick={() => toggleExpand(note.id)}
                  >
                    {isExpanded ? 'Collapse Note' : 'Expand Note'}
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
