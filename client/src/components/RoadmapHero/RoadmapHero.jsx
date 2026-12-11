import { Link } from 'react-router-dom';
import { formatCountLabel, formatEstimatedEffort } from '../../utils/discoveryDisplay.js';
import './RoadmapHero.css';

/**
 * Deep-forest roadmap hero with atmospheric lighting, key effort/progress stats, and Continue Learning jump CTA.
 */
export function RoadmapHero({
  career,
  version,
  enrollment,
  progress,
  continueLearning,
  enrolling,
  onEnrollCareer,
  onJumpToNext,
}) {
  return (
    <header className="ss-roadmap-hero">
      <div className="ss-roadmap-hero__decor" aria-hidden="true">
        <span className="ss-roadmap-hero__glow ss-roadmap-hero__glow--sage" />
        <span className="ss-roadmap-hero__glow ss-roadmap-hero__glow--tan" />
        <svg
          className="ss-roadmap-hero__rings"
          viewBox="0 0 340 340"
          width="340"
          height="340"
          fill="none"
        >
          <circle cx="220" cy="120" r="88" stroke="rgba(157, 192, 163, 0.25)" strokeWidth="1.2" />
          <circle cx="220" cy="120" r="142" stroke="rgba(157, 192, 163, 0.25)" strokeWidth="1" />
          <circle cx="220" cy="120" r="198" stroke="rgba(157, 192, 163, 0.18)" strokeWidth="1" />
        </svg>
      </div>

      <div className="ss-roadmap-hero__inner">
        <div className="ss-roadmap-hero__top">
          <div className="ss-roadmap-hero__copy">
            <div className="ss-roadmap-hero__chips">
              <span className="ss-roadmap-hero__chip ss-roadmap-hero__chip--category">
                {career.category.name}
              </span>
              <span
                className={`ss-roadmap-hero__chip ${
                  enrollment?.enrolled
                    ? 'ss-roadmap-hero__chip--enrolled'
                    : 'ss-roadmap-hero__chip--browsing'
                }`}
              >
                {enrollment?.enrolled ? 'Enrolled' : 'Browsing mode'}
              </span>
              <span className="ss-roadmap-hero__chip ss-roadmap-hero__chip--version">
                v{version}
              </span>
            </div>

            <h1 className="ss-roadmap-hero__title">{career.title} Roadmap</h1>
            <p className="ss-roadmap-hero__description">{career.description}</p>
          </div>

          <div className="ss-roadmap-hero__actions">
            {!enrollment?.enrolled ? (
              <button
                type="button"
                className="ss-roadmap-hero__enroll-btn"
                disabled={enrolling}
                onClick={onEnrollCareer}
              >
                {enrolling ? 'Enrolling...' : 'Enroll in Career'}
              </button>
            ) : null}
            <Link to={`/careers/${career.slug}`} className="ss-roadmap-hero__ghost-btn">
              Career Overview
            </Link>
            <Link to={`/interview/${career.slug}`} className="ss-roadmap-hero__ghost-btn">
              Interview Preparation
            </Link>
          </div>
        </div>

        <div className="ss-roadmap-hero__metrics">
          <div className="ss-roadmap-hero__stat">
            <span className="ss-roadmap-hero__stat-label">Required scope</span>
            <span className="ss-roadmap-hero__stat-value">
              {formatCountLabel(career.requiredTopicCount, 'canonical topic', 'canonical topics')}
            </span>
          </div>

          <div className="ss-roadmap-hero__stat">
            <span className="ss-roadmap-hero__stat-label">Estimated effort</span>
            <span className="ss-roadmap-hero__stat-value">
              {formatEstimatedEffort(career.estimatedHours, career.estimatedMinutes)}
            </span>
          </div>

          <div className="ss-roadmap-hero__stat">
            <div className="ss-roadmap-hero__progress-head">
              <span className="ss-roadmap-hero__stat-label">Completion progress</span>
              <span className="ss-roadmap-hero__stat-value">
                {progress.completedRequired} of {progress.totalRequired} ({progress.percentage}%)
              </span>
            </div>
            <div
              className="ss-roadmap-hero__progress-track"
              role="progressbar"
              aria-valuenow={progress.percentage}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${career.title} roadmap completion progress`}
            >
              <div
                className="ss-roadmap-hero__progress-fill"
                style={{ width: `${progress.percentage}%` }}
              />
            </div>
          </div>
        </div>

        <div className="ss-roadmap-hero__bottom">
          {continueLearning?.type === 'topic' ? (
            <>
              <p className="ss-roadmap-hero__continue-text">
                <strong>Continue Learning:</strong> {continueLearning.title}
              </p>
              <button
                type="button"
                className="ss-roadmap-hero__focus-btn"
                onClick={onJumpToNext}
              >
                Focus Next Topic
              </button>
            </>
          ) : (
            <p className="ss-roadmap-hero__continue-text">
              <strong>All required topics completed</strong> — review any topic below or return to
              your dashboard.
            </p>
          )}
        </div>
      </div>
    </header>
  );
}
