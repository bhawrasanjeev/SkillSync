import { Button } from '../Button/Button.jsx';
import './StateMessage.css';

/**
 * Accessible status container for loading, empty, and error states.
 */
export function StateMessage({
  status = 'empty',
  title,
  message,
  actionLabel,
  onAction,
}) {
  const isError = status === 'error';
  const role = isError ? 'alert' : 'status';

  return (
    <section
      className={`ss-state ss-state--${status}`}
      role={role}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      <div className="ss-state__content">
        <h3 className="ss-state__title">{title}</h3>
        {message ? <p className="ss-state__message">{message}</p> : null}
      </div>
      {actionLabel && onAction ? (
        <div className="ss-state__actions">
          <Button variant="secondary" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
