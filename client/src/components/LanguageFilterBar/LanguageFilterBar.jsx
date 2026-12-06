import './LanguageFilterBar.css';

const LANGUAGE_OPTIONS = [
  { value: 'all', label: 'All Languages' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
];

/**
 * Accessible language filter control switching across All Languages, English (en), and Hindi (hi)
 * cleanly without mutating topic eligibility or progress state.
 */
export function LanguageFilterBar({
  selectedLanguage = 'all',
  counts = { all: 0, en: 0, hi: 0 },
  onChange,
}) {
  return (
    <div className="ss-lang-filter">
      <span className="ss-lang-filter__label" id="topic-language-filter-label">
        Filter by language:
      </span>
      <div
        className="ss-lang-filter__group"
        role="radiogroup"
        aria-labelledby="topic-language-filter-label"
      >
        {LANGUAGE_OPTIONS.map((option) => {
          const active = selectedLanguage === option.value;
          const count = counts[option.value] ?? 0;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              className={`ss-lang-filter__btn${active ? ' ss-lang-filter__btn--active' : ''}`}
              onClick={() => onChange(option.value)}
            >
              <span>{option.label}</span>
              <span className="ss-lang-filter__count">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
