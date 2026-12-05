import { useState } from 'react';
import './FormField.css';

/**
 * Accessible form input wrapper with label, helper text, error alert, and optional password toggle.
 */
export function FormField({
  id,
  name,
  label,
  type = 'text',
  value,
  onChange,
  onBlur,
  autoComplete,
  placeholder,
  helperText,
  error,
  required = false,
  disabled = false,
  allowPasswordToggle = false,
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const isPasswordField = type === 'password';
  const effectiveType = isPasswordField && passwordVisible ? 'text' : type;

  const helperId = helperText ? `${id}-helper` : null;
  const errorId = error ? `${id}-error` : null;
  const describedBy = [helperId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`ss-field ${error ? 'ss-field--error' : ''}`}>
      <label htmlFor={id} className="ss-field__label">
        <span>{label}</span>
        {required ? (
          <span className="ss-field__required" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>

      <div className="ss-field__control">
        <input
          id={id}
          name={name}
          type={effectiveType}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
          className={`ss-field__input ${
            isPasswordField && allowPasswordToggle ? 'ss-field__input--with-toggle' : ''
          }`}
        />

        {isPasswordField && allowPasswordToggle ? (
          <button
            type="button"
            className="ss-field__toggle"
            aria-label={passwordVisible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((prev) => !prev)}
          >
            {passwordVisible ? 'Hide' : 'Show'}
          </button>
        ) : null}
      </div>

      {helperText ? (
        <p id={helperId} className="ss-field__helper">
          {helperText}
        </p>
      ) : null}

      {error ? (
        <p id={errorId} className="ss-field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
