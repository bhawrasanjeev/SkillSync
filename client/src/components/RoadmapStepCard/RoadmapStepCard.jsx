import { Link } from 'react-router-dom';
import { formatTopicDuration } from '../../utils/roadmapLayout.js';
import './RoadmapStepCard.css';

function TopicCategoryIcon({ groupLabel, topicId }) {
  const key = `${groupLabel || ''} ${topicId || ''}`.toLowerCase();

  // Never render padlock icons (topics are never locked); use a shield icon for Security.
  if (key.includes('security') || key.includes('auth')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l7 3v5c0 4.8-3 8.8-7 10-4-1.2-7-5.2-7-10V6l7-3z" />
        <path d="M9.5 12l1.8 1.8L15 10" />
      </svg>
    );
  }

  if (key.includes('foundation') || key.includes('git') || key.includes('workflow')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="6" cy="6" r="2.5" />
        <circle cx="6" cy="18" r="2.5" />
        <circle cx="18" cy="8" r="2.5" />
        <path d="M6 8.5v7M8.5 17c4.5 0 9.5-1.5 9.5-6.5" />
      </svg>
    );
  }

  if (key.includes('frontend') || key.includes('html') || key.includes('javascript') || key.includes('react') || key.includes('python') || key.includes('programming')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5.5l-3 13" />
      </svg>
    );
  }

  if (key.includes('web') || key.includes('http') || key.includes('network')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M3.6 9h16.8M3.6 15h16.8M12 3c2.4 2.6 3.6 5.6 3.6 9s-1.2 6.4-3.6 9c-2.4-2.6-3.6-5.6-3.6-9s1.2-6.4 3.6-9z" />
      </svg>
    );
  }

  if (key.includes('backend') || key.includes('database') || key.includes('sql') || key.includes('mongo') || key.includes('data') || key.includes('spreadsheet') || key.includes('pandas')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="12" cy="6" rx="7.5" ry="3" />
        <path d="M4.5 6v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6" />
        <path d="M4.5 12v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6" />
      </svg>
    );
  }

  if (key.includes('deploy') || key.includes('docker') || key.includes('container') || key.includes('cloud') || key.includes('infra') || key.includes('ci') || key.includes('observ')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7.5 18h9.5a4 4 0 0 0 .8-7.92A5.5 5.5 0 0 0 7.1 8.6 4.2 4.2 0 0 0 7.5 18z" />
      </svg>
    );
  }

  if (key.includes('llm') || key.includes('rag') || key.includes('retrieval') || key.includes('eval')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="6" y="6" width="12" height="12" rx="2.5" />
        <path d="M9.5 6V3.5M14.5 6V3.5M9.5 20.5V18M14.5 20.5V18M6 9.5H3.5M6 14.5H3.5M20.5 9.5H18M20.5 14.5H18" />
      </svg>
    );
  }

  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l8 4.5-8 4.5-8-4.5L12 3z" />
      <path d="M4 12l8 4.5 8-4.5" />
      <path d="M4 16.5L12 21l8-4.5" />
    </svg>
  );
}

/**
 * Interactive stage card representing one roadmap topic in the graphical map.
 */
export function RoadmapStepCard({
  node,
  careerSlug,
  variant = 'compact',
  isSelected,
  isContinueTarget,
  mutatingTopicId,
  onSelectNode,
  onToggleCompletion,
  registerNodeRef,
}) {
  const isCompleted = Boolean(node.completed);
  const isPending = !isCompleted && !isContinueTarget;
  const isMutating = mutatingTopicId === node.topicId;

  const stateClass = isCompleted
    ? 'ss-step-card--completed'
    : isContinueTarget
      ? 'ss-step-card--continue'
      : 'ss-step-card--pending';

  const cardClasses = [
    'ss-step-card',
    `ss-step-card--${variant}`,
    stateClass,
    isSelected ? 'ss-step-card--selected' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const topicPath = `/topics/${encodeURIComponent(node.topicId)}${
    careerSlug ? `?career=${encodeURIComponent(careerSlug)}` : ''
  }`;

  const eyebrowLabel = node.groupLabel
    ? `STEP ${node.displayOrder} · ${node.groupLabel}`
    : `STEP ${node.displayOrder}`;

  return (
    <div className={cardClasses} data-node-id={node.nodeId}>
      {isContinueTarget ? (
        <span className="ss-step-card__active-tag">ACTIVE NOW</span>
      ) : null}

      {isCompleted ? (
        <span className="ss-step-card__check-badge" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 12 12" fill="none">
            <path
              d="M2.2 6.2L4.8 8.8L9.8 3.4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      ) : null}

      {isPending && node.canMutateProgress ? (
        <button
          type="button"
          className="ss-step-card__mark-btn"
          aria-label={`Mark ${node.title} as known`}
          title={`Mark ${node.title} as known`}
          disabled={Boolean(mutatingTopicId)}
          aria-busy={isMutating || undefined}
          onClick={(event) => {
            event.stopPropagation();
            if (onToggleCompletion) {
              onToggleCompletion(node);
            }
          }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              d="M2.4 6.1L4.9 8.5L9.6 3.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ) : isPending ? (
        <span className="ss-step-card__pending-dot" aria-hidden="true" />
      ) : null}

      <button
        ref={(el) => {
          if (registerNodeRef) {
            registerNodeRef(node.nodeId, el);
          }
        }}
        type="button"
        aria-pressed={isSelected}
        className="ss-step-card__select"
        onClick={() => onSelectNode(node.nodeId)}
      >
        <span className="ss-step-card__icon-tile" aria-hidden="true">
          <TopicCategoryIcon groupLabel={node.groupLabel} topicId={node.topicId} />
        </span>

        <span className="ss-step-card__body">
          <span className="ss-step-card__eyebrow">{eyebrowLabel}</span>
          <span className="ss-step-card__title">{node.title}</span>
          <span className="ss-step-card__meta">
            {isCompleted ? (
              <span className="ss-step-card__status-text">Completed</span>
            ) : (
              <span>
                {node.level} · {formatTopicDuration(node.estimatedMinutes)}
              </span>
            )}
          </span>
        </span>
      </button>

      {isContinueTarget ? (
        <div className="ss-step-card__learn-wrap">
          <svg
            className="ss-step-card__arc"
            width="22"
            height="34"
            viewBox="0 0 22 34"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M16 6C8 12 8 22 16 28"
              stroke="#E5A800"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M10 1C0 10 0 24 10 33"
              stroke="#E5A800"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.55"
            />
          </svg>

          <Link to={topicPath} className="ss-step-card__learn-pill">
            LEARN NOW
          </Link>

          <svg
            className="ss-step-card__arc"
            width="22"
            height="34"
            viewBox="0 0 22 34"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 6C14 12 14 22 6 28"
              stroke="#E5A800"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M12 1C22 10 22 24 12 33"
              stroke="#E5A800"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.55"
            />
          </svg>
        </div>
      ) : null}
    </div>
  );
}
