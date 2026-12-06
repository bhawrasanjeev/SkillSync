import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../Button/Button.jsx';
import { formatTopicDuration } from '../../utils/roadmapLayout.js';
import './TopicInspector.css';

function capitalizeLabel(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return '';
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Displays selected roadmap topic details, sequence hints, authorization status, and completion controls.
 */
export function TopicInspector({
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
      <aside className="ss-inspector" aria-label="Selected topic details">
        <p className="ss-inspector__placeholder">
          Select any roadmap node to inspect its learning goals, duration, and completion controls.
        </p>
      </aside>
    );
  }

  const isMutating = mutatingTopicId === node.topicId;

  return (
    <aside className="ss-inspector" aria-label="Selected topic details">
      <div className="ss-inspector__badges">
        <span className="ss-inspector__step">Step {node.displayOrder}</span>
        <span className="ss-inspector__tag">{node.level}</span>
        <span className="ss-inspector__tag">{capitalizeLabel(node.requirement)}</span>
        {node.completed ? (
          <span className="ss-inspector__status ss-inspector__status--completed">Completed</span>
        ) : (
          <span className="ss-inspector__status ss-inspector__status--pending">Not completed</span>
        )}
        {isContinueLearningTarget && !node.completed ? (
          <span className="ss-inspector__status ss-inspector__status--continue">Continue Next</span>
        ) : null}
      </div>

      <h2 className="ss-inspector__title">{node.title}</h2>

      <p className="ss-inspector__estimate">
        Estimated effort: ~{formatTopicDuration(node.estimatedMinutes)} ({node.estimatedMinutes} mins self-paced)
      </p>

      <p className="ss-inspector__description">
        {node.description || 'Canonical curriculum topic details.'}
      </p>

      <div className="ss-inspector__sequence">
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
        <p className="ss-inspector__order-note">
          Roadmap links show recommended pacing only. You may complete topics in any order.
        </p>
      </div>

      <div className="ss-inspector__actions">
        <Link
          to={`/topics/${encodeURIComponent(node.topicId)}${
            careerSlug ? `?career=${encodeURIComponent(careerSlug)}` : ''
          }`}
          className="ss-inspector__learn-link"
        >
          Open Topic Learning
        </Link>

        {node.canMutateProgress ? (
          <>
            <Button
              variant={node.completed ? 'secondary' : 'primary'}
              loading={isMutating}
              disabled={Boolean(mutatingTopicId)}
              onClick={() => onToggleCompletion(node)}
            >
              {node.completed ? 'Mark as Incomplete' : 'Mark as Complete'}
            </Button>
            {!isEnrolledInCareer ? (
              <p className="ss-inspector__shared-note">
                Completion enabled through another active enrolled career path using this shared topic.
              </p>
            ) : null}
          </>
        ) : (
          <div className="ss-inspector__locked-box">
            <p className="ss-inspector__locked-text">
              Enroll in {careerTitle} (or another active eligible path covering this topic) to track
              and update topic completion.
            </p>
            <Button
              variant="primary"
              loading={enrolling}
              onClick={onEnrollCareer}
            >
              Enroll in this Career
            </Button>
          </div>
        )}
      </div>

      {feedbackMessage ? (
        <p className="ss-inspector__feedback" role="status" aria-live="polite">
          {feedbackMessage}
        </p>
      ) : null}

      {mutationError ? (
        <p className="ss-inspector__error" role="alert">
          {mutationError}
        </p>
      ) : null}
    </aside>
  );
}
