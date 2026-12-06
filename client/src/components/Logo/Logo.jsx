import './Logo.css';

/**
 * Reusable SkillSync brand mark (34x34 rounded vector node badge + dual-tone wordmark).
 */
export function Logo() {
  return (
    <span className="ss-logo">
      <svg
        width="34"
        height="34"
        viewBox="0 0 64 64"
        aria-hidden="true"
        className="ss-logo__mark"
      >
        <rect width="64" height="64" rx="15" fill="#0C3B2E" />
        <path
          d="M44 18H27a7 7 0 0 0 0 14h10a7 7 0 0 1 0 14H20"
          fill="none"
          stroke="#fff"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="20" cy="46" r="5.5" fill="#fff" />
        <circle cx="46" cy="18" r="5.5" fill="#FFBA00" />
      </svg>
      <span className="ss-logo__wordmark">
        <span className="ss-logo__skill">Skill</span>
        <span className="ss-logo__sync">Sync</span>
      </span>
    </span>
  );
}
