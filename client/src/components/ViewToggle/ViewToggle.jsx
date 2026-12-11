import './ViewToggle.css';

/**
 * Accessible segmented control switching between Graphical view and Sequential list.
 */
export function ViewToggle({ viewMode, onChangeViewMode }) {
  return (
    <div className="ss-view-toggle" role="group" aria-label="Roadmap layout view">
      <button
        type="button"
        aria-pressed={viewMode === 'graph'}
        className={`ss-view-toggle__btn${
          viewMode === 'graph' ? ' ss-view-toggle__btn--active' : ''
        }`}
        onClick={() => onChangeViewMode('graph')}
      >
        Graphical view
      </button>
      <button
        type="button"
        aria-pressed={viewMode === 'list'}
        className={`ss-view-toggle__btn${
          viewMode === 'list' ? ' ss-view-toggle__btn--active' : ''
        }`}
        onClick={() => onChangeViewMode('list')}
      >
        Sequential list
      </button>
    </div>
  );
}
