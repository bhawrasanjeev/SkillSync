import { useMemo } from 'react';
import { formatTopicDuration } from '../../utils/roadmapLayout.js';
import './RoadmapList.css';

/**
 * Accessible sequential list representation of roadmap topics with dependency context.
 */
export function RoadmapList({
  nodes,
  edges,
  selectedNodeId,
  continueLearningNodeId,
  onSelectNode,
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

  return (
    <ol className="ss-roadmap-list">
      {nodes.map((node) => {
        const isSelected = node.nodeId === selectedNodeId;
        const isContinueTarget = node.nodeId === continueLearningNodeId && !node.completed;
        const follows = previousTitlesByNodeId.get(node.nodeId) || [];

        const itemClasses = [
          'ss-roadmap-list__button',
          node.completed ? 'ss-roadmap-list__button--completed' : '',
          isContinueTarget ? 'ss-roadmap-list__button--continue' : '',
          isSelected ? 'ss-roadmap-list__button--selected' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <li key={node.nodeId} className="ss-roadmap-list__item">
            <button
              ref={(el) => {
                if (registerNodeRef) {
                  registerNodeRef(node.nodeId, el);
                }
              }}
              type="button"
              aria-pressed={isSelected}
              className={itemClasses}
              onClick={() => onSelectNode(node.nodeId)}
            >
              <div className="ss-roadmap-list__top">
                <span className="ss-roadmap-list__step">
                  Step {node.displayOrder}
                  {node.groupLabel ? ` · ${node.groupLabel}` : ''}
                </span>
                {node.completed ? (
                  <span className="ss-roadmap-list__badge ss-roadmap-list__badge--completed">
                    Completed
                  </span>
                ) : isContinueTarget ? (
                  <span className="ss-roadmap-list__badge ss-roadmap-list__badge--continue">
                    Continue Next
                  </span>
                ) : (
                  <span className="ss-roadmap-list__badge ss-roadmap-list__badge--pending">
                    Not completed
                  </span>
                )}
              </div>

              <span className="ss-roadmap-list__title">{node.title}</span>

              <span className="ss-roadmap-list__meta">
                {node.level} · {formatTopicDuration(node.estimatedMinutes)} · {node.requirement}
              </span>

              {follows.length > 0 ? (
                <span className="ss-roadmap-list__follows">
                  Recommended after: {follows.join(', ')}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
