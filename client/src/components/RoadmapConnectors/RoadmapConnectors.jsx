import { useCallback, useId, useLayoutEffect, useState } from 'react';
import './RoadmapConnectors.css';

function buildRoundedElbowPath(points, radius = 14) {
  if (!points || points.length < 2) {
    return '';
  }
  const cmds = [`M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`];

  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;

    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 1 || len2 < 1) {
      continue;
    }

    const r = Math.min(radius, len1 * 0.45, len2 * 0.45);
    const ux1 = dx1 / len1;
    const uy1 = dy1 / len1;
    const ux2 = dx2 / len2;
    const uy2 = dy2 / len2;

    const pInX = curr.x - ux1 * r;
    const pInY = curr.y - uy1 * r;
    const pOutX = curr.x + ux2 * r;
    const pOutY = curr.y + uy2 * r;

    cmds.push(`L ${pInX.toFixed(1)} ${pInY.toFixed(1)}`);
    cmds.push(`Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}, ${pOutX.toFixed(1)} ${pOutY.toFixed(1)}`);
  }

  const last = points[points.length - 1];
  cmds.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
  return cmds.join(' ');
}

/**
 * SVG overlay rendering a crystal-clear step-by-step progression path between cards and across stages
 * without tangling across intermediate cards or stage headings.
 */
export function RoadmapConnectors({
  containerRef,
  goalRef,
  stages,
  continueLearningNodeId,
}) {
  const baseId = useId();
  const completedMarkerId = `${baseId}-arrow-completed`;
  const activeMarkerId = `${baseId}-arrow-active`;
  const pendingMarkerId = `${baseId}-arrow-pending`;

  const [svgBounds, setSvgBounds] = useState({ width: 1, height: 1 });
  const [connectors, setConnectors] = useState([]);

  const computePaths = useCallback(() => {
    const containerEl = containerRef?.current;
    if (!containerEl) {
      return;
    }

    const containerRect = containerEl.getBoundingClientRect();
    const width = Math.max(1, Math.round(containerEl.scrollWidth || containerRect.width));
    const height = Math.max(1, Math.round(containerEl.scrollHeight || containerRect.height));

    const cardRects = new Map();
    for (const el of containerEl.querySelectorAll('[data-node-id]')) {
      const id = el.getAttribute('data-node-id');
      if (id) {
        cardRects.set(id, el.getBoundingClientRect());
      }
    }

    const stageLabelTops = new Map();
    for (const stageEl of containerEl.querySelectorAll('[data-stage-index]')) {
      const idx = stageEl.getAttribute('data-stage-index');
      const labelEl = stageEl.querySelector('.ss-roadmap-map__stage-label');
      if (idx && labelEl) {
        stageLabelTops.set(Number(idx), labelEl.getBoundingClientRect().top - containerRect.top);
      }
    }

    const orderedEntries = [];
    (stages || []).forEach((stage, stageIdx) => {
      (stage.nodes || []).forEach((node) => {
        orderedEntries.push({ node, stageIdx });
      });
    });

    const nextConnectors = [];

    for (let i = 0; i < orderedEntries.length - 1; i += 1) {
      const fromEntry = orderedEntries[i];
      const toEntry = orderedEntries[i + 1];
      const fromNode = fromEntry.node;
      const toNode = toEntry.node;
      const fromRect = cardRects.get(fromNode.nodeId);
      const toRect = cardRects.get(toNode.nodeId);
      if (!fromRect || !toRect) {
        continue;
      }

      const fromCenterY = fromRect.top - containerRect.top + fromRect.height / 2;
      const toCenterY = toRect.top - containerRect.top + toRect.height / 2;
      const sameRow =
        Math.abs(fromCenterY - toCenterY) <=
        Math.min(fromRect.height, toRect.height) * 0.55;

      const isFromContinue =
        fromNode.nodeId === continueLearningNodeId && !fromNode.completed;
      const isToContinue =
        toNode.nodeId === continueLearningNodeId && !toNode.completed;

      const state = fromNode.completed
        ? isToContinue
          ? 'active'
          : 'completed'
        : isToContinue
          ? 'active'
          : 'pending';

      let d;
      if (sameRow && toRect.left >= fromRect.right - 6) {
        const x1 = fromRect.right - containerRect.left + 4;
        const y1 = fromCenterY;
        const x2 = toRect.left - containerRect.left - 7;
        const y2 = toCenterY;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else {
        const fromBottomY = fromRect.bottom - containerRect.top;
        const startX = fromRect.left - containerRect.left + fromRect.width / 2;
        // Clear the floating "LEARN NOW" pill cleanly when leaving an active Continue Next card
        const startY = fromBottomY + (isFromContinue ? 26 : 5);

        const nextLabelTop = stageLabelTops.get(toEntry.stageIdx);
        const targetTopY = toRect.top - containerRect.top;
        const headerClearedTop =
          typeof nextLabelTop === 'number' ? nextLabelTop - 16 : targetTopY - 26;
        const channelY = Math.max(
          startY + 14,
          Math.min(headerClearedTop, startY + (headerClearedTop - startY) * 0.55),
        );

        const toLeftX = toRect.left - containerRect.left;
        const leftChannelX = Math.max(18, Math.min(toLeftX - 30, 44));
        const targetEndX = toLeftX - 7;
        const targetEndY = toCenterY;

        if (toLeftX > leftChannelX + 18) {
          d = buildRoundedElbowPath(
            [
              { x: startX, y: startY },
              { x: startX, y: channelY },
              { x: leftChannelX, y: channelY },
              { x: leftChannelX, y: targetEndY },
              { x: targetEndX, y: targetEndY },
            ],
            16,
          );
        } else {
          // Fallback smooth curve when a narrow viewport collapses stage indentation
          const targetCenterX = toLeftX + toRect.width / 2;
          const endY = targetTopY - 6;
          const midY = startY + (endY - startY) * 0.5;
          d = buildRoundedElbowPath(
            [
              { x: startX, y: startY },
              { x: startX, y: midY },
              { x: targetCenterX, y: midY },
              { x: targetCenterX, y: endY },
            ],
            14,
          );
        }
      }

      nextConnectors.push({
        key: `${fromNode.nodeId}->${toNode.nodeId}`,
        d,
        state,
      });
    }

    // Connect the final topic cleanly down into the Goal card
    const goalEl = goalRef?.current;
    const lastEntry = orderedEntries[orderedEntries.length - 1];
    const lastRect = lastEntry ? cardRects.get(lastEntry.node.nodeId) : null;
    if (goalEl && lastRect) {
      const goalRect = goalEl.getBoundingClientRect();
      const lastNode = lastEntry.node;
      const isLastContinue =
        lastNode.nodeId === continueLearningNodeId && !lastNode.completed;
      const x1 = lastRect.left - containerRect.left + lastRect.width / 2;
      const y1 = lastRect.bottom - containerRect.top + (isLastContinue ? 26 : 5);
      const x2 = goalRect.left - containerRect.left + goalRect.width / 2;
      const y2 = goalRect.top - containerRect.top - 7;
      const midY = y1 + (y2 - y1) * 0.5;

      nextConnectors.push({
        key: `${lastNode.nodeId}->goal`,
        d: buildRoundedElbowPath(
          [
            { x: x1, y: y1 },
            { x: x1, y: midY },
            { x: x2, y: midY },
            { x: x2, y: y2 },
          ],
          14,
        ),
        state: lastNode.completed ? 'completed' : 'pending',
      });
    }

    setSvgBounds((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height },
    );
    setConnectors(nextConnectors);
  }, [containerRef, goalRef, stages, continueLearningNodeId]);

  useLayoutEffect(() => {
    let active = true;
    const runMeasure = () => {
      if (active) {
        computePaths();
      }
    };

    runMeasure();
    const rafId =
      typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame(runMeasure)
        : null;

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(runMeasure).catch(() => {});
    }

    const containerEl = containerRef?.current;
    if (!containerEl) {
      return () => {
        active = false;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
        }
      };
    }

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', runMeasure);
      return () => {
        active = false;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
        }
        window.removeEventListener('resize', runMeasure);
      };
    }

    const observer = new ResizeObserver(() => {
      runMeasure();
    });
    observer.observe(containerEl);
    for (const card of containerEl.querySelectorAll('[data-node-id]')) {
      observer.observe(card);
    }
    if (goalRef?.current) {
      observer.observe(goalRef.current);
    }
    window.addEventListener('resize', runMeasure);

    return () => {
      active = false;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      observer.disconnect();
      window.removeEventListener('resize', runMeasure);
    };
  }, [computePaths, containerRef, goalRef, stages]);

  const strokeByState = {
    completed: '#6D9773',
    active: '#D99B00',
    pending: '#A8AEA0',
  };

  const markerByState = {
    completed: completedMarkerId,
    active: activeMarkerId,
    pending: pendingMarkerId,
  };

  return (
    <svg
      className="ss-roadmap-connectors"
      width={svgBounds.width}
      height={svgBounds.height}
      viewBox={`0 0 ${svgBounds.width} ${svgBounds.height}`}
      aria-hidden="true"
    >
      <defs>
        <marker
          id={completedMarkerId}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#6D9773" />
        </marker>
        <marker
          id={activeMarkerId}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#D99B00" />
        </marker>
        <marker
          id={pendingMarkerId}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#A8AEA0" />
        </marker>
      </defs>

      {connectors.map((connector) => (
        <path
          key={connector.key}
          d={connector.d}
          fill="none"
          stroke={strokeByState[connector.state] || '#A8AEA0'}
          strokeWidth={connector.state === 'active' ? '2.5' : '2.2'}
          strokeDasharray="6 6"
          strokeLinecap="round"
          markerEnd={`url(#${markerByState[connector.state] || pendingMarkerId})`}
        />
      ))}
    </svg>
  );
}
