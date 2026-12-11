import { useMemo } from 'react';
import { formatTopicDuration } from '../../utils/roadmapLayout.js';
import './RoadmapList.css';

/**
 * Accessible vertical timeline representation of roadmap topics with inline quick-complete controls.
 */
export function RoadmapList({
  nodes,
  edges,
  selectedNodeId,
  continueLearningNodeId,
  mutatingTopicId,
  onSelectNode,
  onToggleCompletion,
  registerNodeRef,
}) {
  const titlesByNodeId = useMemo(
    () => new Map(nodes.map((node) => [node.nodeId, node.title])),
    [nodes],
  );

  const previousTitlesByNodeId = useMemo(() => {
    const map = new Map();
    for (const edge of edges || []) {
      const prevTitle = titlesByNodeId.get(edge.fromNodeId);
      if (!prevTitle) {
        continue;
      }
      if (!map.has(edge.toNodeId)) {
        map.set(edge.toNodeId, []);
      }
      map.get(edge.toNodeId).push(prevTitle);
    }
    return map;
  }, [edges, titlesByNodeId]);

  const completedPrefixRatio = useMemo(() => {
    if (!nodes || nodes.length <= 1) {
      return nodes?.[0]?.completed ? 100 : 0;
    }
    let lastCompletedIdx = -1;
    for (let i = 0; i < nodes.length; i += 1) {
      if (nodes[i].completed) {
        lastCompletedIdx = i;
      } else {
        break;
      }
    }
    if (lastCompletedIdx <= 0) {
      return 0;
    }
    return Math.round((lastCompletedIdx / (nodes.length - 1)) * 100);
  }, [nodes]);

  return (
    <ol
      className="ss-roadmap-list"
      style={{ '--completed-ratio': `${completedPrefixRatio}%` }}
    >
      {nodes.map((node) => {
        const isSelected = node.nodeId === selectedNodeId;
        const isContinueTarget = node.nodeId === continueLearningNodeId && !node.completed;
        const isMutating = mutatingTopicId === node.topicId;
        const follows = previousTitlesByNodeId.get(node.nodeId) || [];

        const cardClasses = [
          'ss-roadmap-list__card',
          node.completed ? 'ss-roadmap-list__card--completed' : '',
          isContinueTarget ? 'ss-roadmap-list__card--continue' : '',
          isSelected ? 'ss-roadmap-list__card--selected' : '',
        ]
          .filter(Boolean)
          .join(' ');

        const nodeMarkerClasses = [
          'ss-roadmap-list__node',
          node.completed ? 'ss-roadmap-list__node--completed' : '',
          isContinueTarget ? 'ss-roadmap-list__node--continue' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <li key={node.nodeId} className="ss-roadmap-list__row">
            <span className={nodeMarkerClasses} aria-hidden="true">
              {node.completed ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M3.5 8.2L6.6 11.3L12.7 4.9"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <span>{node.displayOrder}</span>
              )}
            </span>

            <div className={cardClasses}>
              <div className="ss-roadmap-list__head">
                <button
                  ref={(el) => {
                    if (registerNodeRef) {
                      registerNodeRef(node.nodeId, el);
                    }
                  }}
                  type="button"
                  aria-pressed={isSelected}
                  className="ss-roadmap-list__select"
                  onClick={() => onSelectNode(node.nodeId)}
                >
                  <span className="ss-roadmap-list__title">{node.title}</span>
                </button>

                <div className="ss-roadmap-list__status-slot">
                  {node.completed ? (
                    <span className="ss-roadmap-list__chip ss-roadmap-list__chip--completed">
                      Completed
                    </span>
                  ) : isContinueTarget ? (
                    <span className="ss-roadmap-list__chip ss-roadmap-list__chip--continue">
                      Continue Next
                    </span>
                  ) : node.canMutateProgress && onToggleCompletion ? (
                    <button
                      type="button"
                      className="ss-roadmap-list__know-btn"
                      disabled={Boolean(mutatingTopicId)}
                      aria-busy={isMutating || undefined}
                      onClick={() => onToggleCompletion(node)}
                    >
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path
                          d="M3.5 8.2L6.6 11.3L12.7 4.9"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>{isMutating ? 'Saving...' : 'I know this'}</span>
                    </button>
                  ) : (
                    <span className="ss-roadmap-list__chip ss-roadmap-list__chip--pending">
                      Not completed
                    </span>
                  )}
                </div>
              </div>

              {node.description ? (
                <p className="ss-roadmap-list__desc">{node.description}</p>
              ) : null}

              <div className="ss-roadmap-list__meta">
                <span className="ss-roadmap-list__clock">
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.5" />
                    <path
                      d="M8 4.8V8.2L10.3 9.6"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>{formatTopicDuration(node.estimatedMinutes)}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>{node.level}</span>
                {follows.length > 0 ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>After: {follows.join(', ')}</span>
                  </>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
