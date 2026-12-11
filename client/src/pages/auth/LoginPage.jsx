import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { AuthBackground } from '../../components/AuthBackground/AuthBackground.jsx';
import { FormField } from '../../components/FormField/FormField.jsx';
import { GoogleAuthButton } from '../../components/GoogleAuthButton/GoogleAuthButton.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { ApiError } from '../../services/apiClient.js';
import { authService } from '../../services/authService.js';
import { resolvePostAuthRedirect } from '../../utils/safeRedirect.js';
import './LoginPage.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateLogin(values) {
  const errors = {};
  const trimmedEmail = values.email.trim();

  if (!trimmedEmail) {
    errors.email = 'Enter your email address.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!values.password) {
    errors.password = 'Enter your password.';
  } else if (values.password.length > 128) {
    errors.password = 'Password must not exceed 128 characters.';
  }

  return errors;
}

function getLoginErrorMessage(err) {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return 'Invalid email or password.';
    }
    if (err.status === 429) {
      return 'Too many sign-in attempts. Please wait a few minutes and try again.';
    }
    if (err.status === 400) {
      return err.message || 'Check your email and password and try again.';
    }
    if (err.status === 0) {
      return err.message;
    }
    return 'Unable to sign in right now. Please try again.';
  }
  return 'Unable to sign in right now. Please try again.';
}

/**
 * Accessible sign-in screen shared by students and administrators.
 */
export function LoginPage() {
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const isBusy = submitting || googleBusy;

  const { setAuthenticatedUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleChange = (field) => (event) => {
    const nextValue = event.target.value;
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isBusy) {
      return;
    }

    const nextErrors = validateLogin(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError(null);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSubmitting(true);

    try {
      const data = await authService.login({
        email: values.email.trim(),
        password: values.password,
      });
      const signedInUser = data?.user ?? null;
      setAuthenticatedUser(signedInUser);
      const target = resolvePostAuthRedirect(signedInUser, location.state?.from);
      navigate(target, { replace: true });
    } catch (err) {
      setSubmitError(getLoginErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="ss-auth" aria-labelledby="login-title">
      <AuthBackground />

      <div className="ss-auth__card">
        <header className="ss-auth__header">
          <h1 id="login-title" className="ss-auth__title">
            Welcome back
          </h1>
          <p className="ss-auth__subtitle">Sign in to continue your roadmap.</p>
        </header>

        <form className="ss-auth__form" onSubmit={handleSubmit} noValidate>
          <FormField
            id="login-email"
            name="email"
            label="Email address"
            type="email"
            value={values.email}
            onChange={handleChange('email')}
            autoComplete="email"
            placeholder="you@example.com"
            error={errors.email}
            disabled={isBusy}
            required
          />

          <FormField
            id="login-password"
            name="password"
            label="Password"
            type="password"
            value={values.password}
            onChange={handleChange('password')}
            autoComplete="current-password"
            error={errors.password}
            disabled={isBusy}
            required
            allowPasswordToggle
          />

          {submitError ? (
            <StateMessage
              status="error"
              title="Sign-in failed"
              message={submitError}
            />
          ) : null}

          <div className="ss-auth__actions">
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={googleBusy}
              loadingText="Signing in..."
              className="ss-auth__submit"
            >
              Sign In
            </Button>
          </div>
        </form>

        <GoogleAuthButton
          disabled={submitting}
          onBusyChange={setGoogleBusy}
          onError={(msg) => setSubmitError(msg)}
          onSuccess={(signedInUser) => {
            setAuthenticatedUser(signedInUser);
            const target = resolvePostAuthRedirect(signedInUser, location.state?.from);
            navigate(target, { replace: true });
          }}
        />

        <footer className="ss-auth__footer">
          <p className="ss-auth__footer-text">
            New to SkillSync?{' '}
            <Link to="/signup" className="ss-auth__link">
              Create a student account
            </Link>
          </p>
        </footer>
      </div>
    </section>
  );
}
