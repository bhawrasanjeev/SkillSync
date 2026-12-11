import { useMemo, useRef } from 'react';
import { buildStagedRoadmapGroups } from '../../utils/roadmapLayout.js';
import { RoadmapConnectors } from '../RoadmapConnectors/RoadmapConnectors.jsx';
import { RoadmapStepCard } from '../RoadmapStepCard/RoadmapStepCard.jsx';
import './RoadmapMap.css';

/**
 * Staged graphical roadmap canvas with dot-grid backdrop, zigzag indentation, SVG edges, and Goal card.
 */
export function RoadmapMap({
  nodes,
  edges,
  careerSlug,
  careerTitle,
  selectedNodeId,
  continueLearningNodeId,
  mutatingTopicId,
  onSelectNode,
  onToggleCompletion,
  registerNodeRef,
}) {
  const canvasRef = useRef(null);
  const goalRef = useRef(null);

  const stages = useMemo(
    () => buildStagedRoadmapGroups(nodes, careerSlug),
    [nodes, careerSlug],
  );

  return (
    <div className="ss-roadmap-map-scroll">
      <div ref={canvasRef} className="ss-roadmap-map">
        <RoadmapConnectors
          containerRef={canvasRef}
          goalRef={goalRef}
          stages={stages}
          continueLearningNodeId={continueLearningNodeId}
        />

        <div className="ss-roadmap-map__stages">
          {stages.map((stage, stageIdx) => {
            const isIndented = stageIdx > 0;
            const stageClasses = [
              'ss-roadmap-map__stage',
              isIndented ? 'ss-roadmap-map__stage--indented' : '',
              isIndented && stage.variant === 'compact'
                ? 'ss-roadmap-map__stage--compact-indented'
                : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <section
                key={`${stage.stageNumber}-${stage.label}`}
                data-stage-index={stageIdx}
                className={stageClasses}
                aria-label={`Stage ${stage.stageNumber}: ${stage.label}`}
              >
                <div className="ss-roadmap-map__stage-head">
                  <h2 className="ss-roadmap-map__stage-label">
                    STAGE {stage.stageNumber}: {stage.label.toUpperCase()}
                  </h2>
                </div>

                <div
                  className={`ss-roadmap-map__row ss-roadmap-map__row--${stage.variant}`}
                >
                  {stage.nodes.map((node) => {
                    const isSelected = node.nodeId === selectedNodeId;
                    const isContinueTarget =
                      node.nodeId === continueLearningNodeId && !node.completed;

                    return (
                      <RoadmapStepCard
                        key={node.nodeId}
                        node={node}
                        careerSlug={careerSlug}
                        variant={stage.variant}
                        isSelected={isSelected}
                        isContinueTarget={isContinueTarget}
                        mutatingTopicId={mutatingTopicId}
                        onSelectNode={onSelectNode}
                        onToggleCompletion={onToggleCompletion}
                        registerNodeRef={registerNodeRef}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })}

          <div
            className={`ss-roadmap-map__goal-wrap${
              stages.length > 1 ? ' ss-roadmap-map__goal-wrap--indented' : ''
            }`}
          >
            <div ref={goalRef} className="ss-roadmap-goal">
              <span className="ss-roadmap-goal__glow" aria-hidden="true" />
              <span className="ss-roadmap-goal__badge" aria-hidden="true">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 21V4" />
                  <path d="M5 4h11l-2.2 4L16 12H5" />
                </svg>
              </span>
              <div className="ss-roadmap-goal__copy">
                <h3 className="ss-roadmap-goal__title">Goal: {careerTitle}</h3>
                <p className="ss-roadmap-goal__sub">
                  Finish all {nodes.length} topics and practise the interview questions
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
