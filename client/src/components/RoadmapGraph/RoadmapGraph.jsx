import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildRoadmapGridLayout, formatTopicDuration } from '../../utils/roadmapLayout.js';
import './RoadmapGraph.css';

/**
 * Interactive connected-node roadmap canvas using CSS Grid placement and responsive SVG connectors.
 */
export function RoadmapGraph({
  nodes,
  edges,
  selectedNodeId,
  continueLearningNodeId,
  onSelectNode,
  registerNodeRef,
}) {
  const markerId = useId();
  const activeMarkerId = `${markerId}-active`;
  const stageRef = useRef(null);
  const localNodeElementsRef = useRef(new Map());
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });
  const [paths, setPaths] = useState([]);

  const { columnCount, rowCount, placementsByNodeId } = useMemo(
    () => buildRoadmapGridLayout(nodes, edges),
    [nodes, edges],
  );

  const setNodeElement = useCallback(
    (nodeId, element) => {
      if (element) {
        localNodeElementsRef.current.set(nodeId, element);
      } else {
        localNodeElementsRef.current.delete(nodeId);
      }
      if (registerNodeRef) {
        registerNodeRef(nodeId, element);
      }
    },
    [registerNodeRef],
  );

  const measureConnectors = useCallback(() => {
    const stageEl = stageRef.current;
    if (!stageEl) {
      return;
    }

    const stageRect = stageEl.getBoundingClientRect();
    const width = Math.round(stageEl.scrollWidth || stageRect.width);
    const height = Math.round(stageEl.scrollHeight || stageRect.height);

    const nextPaths = [];
    for (const edge of edges || []) {
      const fromEl = localNodeElementsRef.current.get(edge.fromNodeId);
      const toEl = localNodeElementsRef.current.get(edge.toNodeId);
      if (!fromEl || !toEl) {
        continue;
      }

      const fromRect = fromEl.getBoundingClientRect();
      const toRect = toEl.getBoundingClientRect();

      const fromCenterX = fromRect.left - stageRect.left + fromRect.width / 2;
      const fromCenterY = fromRect.top - stageRect.top + fromRect.height / 2;
      const toCenterX = toRect.left - stageRect.left + toRect.width / 2;
      const toCenterY = toRect.top - stageRect.top + toRect.height / 2;

      const sameRow =
        Math.abs(fromCenterY - toCenterY) <=
        Math.min(fromRect.height, toRect.height) * 0.55;

      let d;
      if (sameRow && toRect.left >= fromRect.right - 8) {
        const x1 = fromRect.right - stageRect.left;
        const y1 = fromCenterY;
        const x2 = toRect.left - stageRect.left - 2;
        const y2 = toCenterY;
        const deltaX = Math.max(16, Math.abs(x2 - x1) * 0.45);
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + deltaX).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - deltaX).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else if (sameRow && fromRect.left >= toRect.right - 8) {
        const x1 = fromRect.left - stageRect.left;
        const y1 = fromCenterY;
        const x2 = toRect.right - stageRect.left + 2;
        const y2 = toCenterY;
        const deltaX = Math.max(16, Math.abs(x2 - x1) * 0.45);
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 - deltaX).toFixed(1)} ${y1.toFixed(1)}, ${(x2 + deltaX).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else {
        const x1 = fromCenterX;
        const y1 = fromRect.bottom - stageRect.top;
        const x2 = toCenterX;
        const y2 = toRect.top - stageRect.top;
        const deltaY = Math.max(24, Math.abs(y2 - y1) * 0.52);
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${(y1 + deltaY).toFixed(1)}, ${x2.toFixed(1)} ${(y2 - deltaY).toFixed(1)}, ${x2.toFixed(1)} ${(y2 - 2).toFixed(1)}`;
      }

      const isActive =
        edge.fromNodeId === selectedNodeId || edge.toNodeId === selectedNodeId;

      nextPaths.push({
        key: `${edge.fromNodeId}->${edge.toNodeId}`,
        d,
        isActive,
      });
    }

    setSvgSize((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height },
    );
    setPaths(nextPaths);
  }, [edges, selectedNodeId]);

  useLayoutEffect(() => {
    measureConnectors();

    const stageEl = stageRef.current;
    if (!stageEl || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measureConnectors);
      return () => window.removeEventListener('resize', measureConnectors);
    }

    const observer = new ResizeObserver(() => {
      measureConnectors();
    });
    observer.observe(stageEl);
    for (const el of localNodeElementsRef.current.values()) {
      observer.observe(el);
    }
    window.addEventListener('resize', measureConnectors);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measureConnectors);
    };
  }, [measureConnectors, nodes]);

  return (
    <div
      ref={stageRef}
      className="ss-roadmap-graph"
      style={{
        '--roadmap-cols': columnCount,
        '--roadmap-rows': rowCount,
      }}
    >
      <svg
        className="ss-roadmap-graph__svg"
        width={svgSize.width}
        height={svgSize.height}
        viewBox={`0 0 ${Math.max(1, svgSize.width)} ${Math.max(1, svgSize.height)}`}
        aria-hidden="true"
      >
        <defs>
          <marker
            id={markerId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
          </marker>
          <marker
            id={activeMarkerId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
          </marker>
        </defs>

        {paths.map((edgePath) => (
          <path
            key={edgePath.key}
            d={edgePath.d}
            fill="none"
            className={`ss-roadmap-graph__edge${
              edgePath.isActive ? ' ss-roadmap-graph__edge--active' : ''
            }`}
            markerEnd={`url(#${edgePath.isActive ? activeMarkerId : markerId})`}
          />
        ))}
      </svg>

      {nodes.map((node) => {
        const placement = placementsByNodeId.get(node.nodeId) || { col: 1, row: node.displayOrder };
        const isSelected = node.nodeId === selectedNodeId;
        const isContinueTarget = node.nodeId === continueLearningNodeId && !node.completed;

        const cardClasses = [
          'ss-roadmap-node',
          node.completed ? 'ss-roadmap-node--completed' : 'ss-roadmap-node--pending',
          isSelected ? 'ss-roadmap-node--selected' : '',
          isContinueTarget ? 'ss-roadmap-node--continue' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <button
            key={node.nodeId}
            ref={(el) => setNodeElement(node.nodeId, el)}
            type="button"
            aria-pressed={isSelected}
            className={cardClasses}
            style={{
              gridColumn: placement.col,
              gridRow: placement.row,
            }}
            onClick={() => onSelectNode(node.nodeId)}
          >
            <span className="ss-roadmap-node__meta">
              <span className="ss-roadmap-node__step">Step {node.displayOrder}</span>
              {node.groupLabel ? (
                <span className="ss-roadmap-node__group">{node.groupLabel}</span>
              ) : null}
            </span>

            <span className="ss-roadmap-node__title">{node.title}</span>

            <span className="ss-roadmap-node__footer">
              <span className="ss-roadmap-node__duration">
                {node.level} · {formatTopicDuration(node.estimatedMinutes)}
              </span>
              <span className="ss-roadmap-node__badges">
                {node.completed ? (
                  <span className="ss-roadmap-node__status ss-roadmap-node__status--completed">
                    Completed
                  </span>
                ) : isContinueTarget ? (
                  <span className="ss-roadmap-node__status ss-roadmap-node__status--continue">
                    Continue Next
                  </span>
                ) : (
                  <span className="ss-roadmap-node__status ss-roadmap-node__status--pending">
                    Not completed
                  </span>
                )}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
