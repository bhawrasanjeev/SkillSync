import './Button.css';

/**
 * Reusable accessible button with 44px minimum touch target.
 */
export function Button({
  type = 'button',
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  loadingText = 'Working...',
  className = '',
  children,
  ...rest
}) {
  const classes = [
    'ss-button',
    `ss-button--${variant}`,
    `ss-button--${size}`,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? loadingText : children}
    </button>
  );
}
