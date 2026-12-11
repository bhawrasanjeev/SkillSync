import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { formatTopicDuration, formatVideoDurationBadge } from '../../utils/roadmapLayout.js';
import './StepDetailPanel.css';

function capitalizeLabel(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return '';
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Sticky detail inspector for the currently selected roadmap topic.
 */
export function StepDetailPanel({
  node,
  allNodes,
  edges,
  careerSlug,
  careerTitle,
  isEnrolledInCareer,
  isContinueLearningTarget,
  mutatingTopicId,
  enrolling,
  feedbackMessage,
  mutationError,
  onToggleCompletion,
  onEnrollCareer,
}) {
  const { followsTitles, leadsToTitles } = useMemo(() => {
    if (!node) {
      return { followsTitles: [], leadsToTitles: [] };
    }
    const titleById = new Map((allNodes || []).map((n) => [n.nodeId, n.title]));
    const incoming = [];
    const outgoing = [];
    for (const edge of edges || []) {
      if (edge.toNodeId === node.nodeId && titleById.has(edge.fromNodeId)) {
        incoming.push(titleById.get(edge.fromNodeId));
      }
      if (edge.fromNodeId === node.nodeId && titleById.has(edge.toNodeId)) {
        outgoing.push(titleById.get(edge.toNodeId));
      }
    }
    return { followsTitles: incoming, leadsToTitles: outgoing };
  }, [node, allNodes, edges]);

  if (!node) {
    return (
      <aside className="ss-detail-panel" aria-label="Selected topic details">
        <p className="ss-detail-panel__empty">Select a topic on the map to see details.</p>
      </aside>
    );
  }

  const isMutating = mutatingTopicId === node.topicId;
  const topicUrl = `/topics/${encodeURIComponent(node.topicId)}${
    careerSlug ? `?career=${encodeURIComponent(careerSlug)}` : ''
  }`;
  const videoDurationLabel = formatVideoDurationBadge(node.videoPreview?.durationSeconds);

  return (
    <aside className="ss-detail-panel" aria-label="Selected topic details">
      {node.videoPreview?.thumbnailUrl ? (
        <Link
          to={topicUrl}
          className="ss-detail-panel__thumb"
          aria-label={`Open video lecture for ${node.title}`}
        >
          <img
            src={node.videoPreview.thumbnailUrl}
            alt={`${node.title} video lecture thumbnail`}
            className="ss-detail-panel__thumb-img"
            loading="lazy"
          />
          <span className="ss-detail-panel__play-badge" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              <path d="M5 3.4L13 8L5 12.6V3.4Z" />
            </svg>
          </span>
          {videoDurationLabel ? (
            <span className="ss-detail-panel__duration-badge">{videoDurationLabel}</span>
          ) : null}
        </Link>
      ) : null}

      <div className="ss-detail-panel__chips">
        <span className="ss-detail-panel__chip">STEP {node.displayOrder}</span>
        <span className="ss-detail-panel__chip">{node.level}</span>
        <span className="ss-detail-panel__chip">{capitalizeLabel(node.requirement)}</span>
        <span
          className={`ss-detail-panel__chip ${
            node.completed
              ? 'ss-detail-panel__chip--completed'
              : 'ss-detail-panel__chip--pending'
          }`}
        >
          {node.completed ? 'Completed' : 'Not completed'}
        </span>
        {isContinueLearningTarget && !node.completed ? (
          <span className="ss-detail-panel__chip ss-detail-panel__chip--continue">
            Continue Next
          </span>
        ) : null}
      </div>

      <h2 className="ss-detail-panel__title">{node.title}</h2>

      <p className="ss-detail-panel__estimate">
        Estimated effort: ~{formatTopicDuration(node.estimatedMinutes)} ({node.estimatedMinutes}{' '}
        mins self-paced)
      </p>

      <p className="ss-detail-panel__description">
        {node.description || 'Canonical curriculum topic details.'}
      </p>

      <div className="ss-detail-panel__sequence">
        {followsTitles.length > 0 ? (
          <p>
            <strong>Recommended after:</strong> {followsTitles.join(', ')}
          </p>
        ) : null}
        {leadsToTitles.length > 0 ? (
          <p>
            <strong>Leads into:</strong> {leadsToTitles.join(', ')}
          </p>
        ) : null}
        <p className="ss-detail-panel__order-note">
          Roadmap links show recommended pacing only. You may complete topics in any order.
        </p>
      </div>

      <div className="ss-detail-panel__actions">
        <Link to={topicUrl} className="ss-detail-panel__primary-btn">
          Open Topic Learning
        </Link>

        {node.canMutateProgress ? (
          node.completed ? (
            <div className="ss-detail-panel__completed-controls">
              <div className="ss-detail-panel__completed-banner">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="7" fill="currentColor" />
                  <path
                    d="M4.8 8.1L7 10.3L11.4 5.7"
                    stroke="#FFFFFF"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>Completed</span>
              </div>
              <button
                type="button"
                className="ss-detail-panel__text-btn"
                disabled={Boolean(mutatingTopicId)}
                aria-busy={isMutating || undefined}
                onClick={() => onToggleCompletion(node)}
              >
                {isMutating ? 'Updating...' : 'Mark as incomplete'}
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="ss-detail-panel__secondary-btn"
                disabled={Boolean(mutatingTopicId)}
                aria-busy={isMutating || undefined}
                onClick={() => onToggleCompletion(node)}
              >
                {isMutating ? 'Updating...' : 'Mark as Complete'}
              </button>
              {!isEnrolledInCareer ? (
                <p className="ss-detail-panel__shared-note">
                  Completion enabled through another active enrolled career path using this shared
                  topic.
                </p>
              ) : null}
            </>
          )
        ) : (
          <div className="ss-detail-panel__enroll-box">
            <p className="ss-detail-panel__enroll-note">
              Enroll in {careerTitle} (or another active eligible path covering this topic) to track
              and update topic completion.
            </p>
            <button
              type="button"
              className="ss-detail-panel__secondary-btn"
              disabled={enrolling}
              aria-busy={enrolling || undefined}
              onClick={onEnrollCareer}
            >
              {enrolling ? 'Enrolling...' : 'Enroll in this Career'}
            </button>
          </div>
        )}
      </div>

      {feedbackMessage ? (
        <p className="ss-detail-panel__feedback" role="status" aria-live="polite">
          {feedbackMessage}
        </p>
      ) : null}

      {mutationError ? (
        <p className="ss-detail-panel__error" role="alert">
          {mutationError}
        </p>
      ) : null}
    </aside>
  );
}
