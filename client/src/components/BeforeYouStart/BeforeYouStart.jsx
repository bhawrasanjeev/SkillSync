import { useState } from 'react';
import './BeforeYouStart.css';

function CheckBulletIcon() {
  return (
    <span className="ss-before-start__bullet" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path
          d="M2.5 6.2L5 8.6L9.5 3.6"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/**
 * Collapsible onboarding guidance bar displaying prerequisites, required tools, and pacing tips.
 */
export function BeforeYouStart({ onboarding }) {
  const [open, setOpen] = useState(false);

  if (!onboarding) {
    return null;
  }

  const prerequisites = onboarding.prerequisites || [];
  const requiredTools = onboarding.requiredTools || [];
  const howToFollow = onboarding.howToFollow || '';

  return (
    <section className="ss-before-start" aria-label="Before You Start onboarding">
      <button
        type="button"
        className="ss-before-start__toggle"
        aria-expanded={open}
        aria-controls="roadmap-onboarding-panel"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="ss-before-start__heading">
          Before You Start: Prerequisites, Tools and How to Follow
        </span>
        <span
          className={`ss-before-start__chevron${open ? ' ss-before-start__chevron--open' : ''}`}
          aria-hidden="true"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path
              d="M5 7.5L10 12.5L15 7.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {open ? (
        <div id="roadmap-onboarding-panel" className="ss-before-start__panel">
          <div className="ss-before-start__col">
            <h3 className="ss-before-start__col-title">Prerequisites</h3>
            <ul className="ss-before-start__list">
              {prerequisites.map((item) => (
                <li key={item} className="ss-before-start__item">
                  <CheckBulletIcon />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="ss-before-start__col">
            <h3 className="ss-before-start__col-title">Required tools</h3>
            <ul className="ss-before-start__list">
              {requiredTools.map((tool) => (
                <li key={tool} className="ss-before-start__item">
                  <CheckBulletIcon />
                  <span>{tool}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="ss-before-start__col">
            <h3 className="ss-before-start__col-title">How to follow</h3>
            <ul className="ss-before-start__list">
              <li className="ss-before-start__item">
                <CheckBulletIcon />
                <span>{howToFollow}</span>
              </li>
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}
