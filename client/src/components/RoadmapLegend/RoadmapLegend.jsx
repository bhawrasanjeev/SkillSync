import './RoadmapLegend.css';

/**
 * Node visual state legend matching graphical map card indicators.
 */
export function RoadmapLegend() {
  return (
    <ul className="ss-roadmap-legend" aria-label="Node status legend">
      <li className="ss-roadmap-legend__item">
        <span className="ss-roadmap-legend__marker ss-roadmap-legend__marker--completed" aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
            <path
              d="M2.2 6.2L4.8 8.8L9.8 3.4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span>Completed</span>
      </li>

      <li className="ss-roadmap-legend__item">
        <span
          className="ss-roadmap-legend__marker ss-roadmap-legend__marker--continue"
          aria-hidden="true"
        />
        <span>Continue Next</span>
      </li>

      <li className="ss-roadmap-legend__item">
        <span
          className="ss-roadmap-legend__marker ss-roadmap-legend__marker--pending"
          aria-hidden="true"
        />
        <span>Not completed</span>
      </li>

      <li className="ss-roadmap-legend__item">
        <span
          className="ss-roadmap-legend__marker ss-roadmap-legend__marker--selected"
          aria-hidden="true"
        />
        <span>Selected</span>
      </li>
    </ul>
  );
}
