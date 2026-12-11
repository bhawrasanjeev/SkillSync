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
import './SignupPage.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

function validateSignup(values) {
  const errors = {};
  const trimmedName = values.fullName.trim();
  const trimmedEmail = values.email.trim();

  if (!trimmedName) {
    errors.fullName = 'Enter your full name.';
  } else if (trimmedName.length < 2 || trimmedName.length > 100) {
    errors.fullName = 'Full name must be between 2 and 100 characters.';
  }

  if (!trimmedEmail) {
    errors.email = 'Enter your email address.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail) || trimmedEmail.length > 254) {
    errors.email = 'Enter a valid email address.';
  }

  if (!values.password) {
    errors.password = 'Create a password.';
  } else if (values.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  } else if (values.password.length > MAX_PASSWORD_LENGTH) {
    errors.password = `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`;
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Confirm your password.';
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}

function getSignupErrorMessage(err) {
  if (err instanceof ApiError) {
    if (err.status === 409) {
      return 'An account with this email already exists. Try signing in instead.';
    }
    if (err.status === 429) {
      return 'Too many registration attempts. Please wait a few minutes and try again.';
    }
    if (err.status === 400) {
      return err.message || 'Check your registration details and try again.';
    }
    if (err.status === 0) {
      return err.message;
    }
    return 'Unable to create account right now. Please try again.';
  }
  return 'Unable to create account right now. Please try again.';
}

/**
 * Accessible student registration screen (no public admin role selector).
 */
export function SignupPage() {
  const [values, setValues] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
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

    const nextErrors = validateSignup(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError(null);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSubmitting(true);

    try {
      const data = await authService.signup({
        name: values.fullName.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      const createdUser = data?.user ?? null;
      setAuthenticatedUser(createdUser);
      const target = resolvePostAuthRedirect(createdUser, location.state?.from);
      navigate(target, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && Array.isArray(err.details)) {
        const apiFieldErrors = {};
        for (const item of err.details) {
          if (item?.field === 'name') apiFieldErrors.fullName = item.message;
          if (item?.field === 'email') apiFieldErrors.email = item.message;
          if (item?.field === 'password') apiFieldErrors.password = item.message;
        }
        if (Object.keys(apiFieldErrors).length > 0) {
          setErrors(apiFieldErrors);
        }
      }
      setSubmitError(getSignupErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="ss-signup" aria-labelledby="signup-title">
      <AuthBackground />

      <div className="ss-signup__card">
        <header className="ss-signup__header">
          <h1 id="signup-title" className="ss-signup__title">
            Create your student account
          </h1>
          <p className="ss-signup__subtitle">
            Register as a student to enroll in IT roadmaps and track your learning progress.
          </p>
        </header>

        <form className="ss-signup__form" onSubmit={handleSubmit} noValidate>
          <FormField
            id="signup-full-name"
            name="fullName"
            label="Full name"
            type="text"
            value={values.fullName}
            onChange={handleChange('fullName')}
            autoComplete="name"
            placeholder="Your full name"
            error={errors.fullName}
            disabled={isBusy}
            required
          />

          <FormField
            id="signup-email"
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
            id="signup-password"
            name="password"
            label="Password"
            type="password"
            value={values.password}
            onChange={handleChange('password')}
            autoComplete="new-password"
            helperText="Use 6 to 128 characters."
            error={errors.password}
            disabled={isBusy}
            required
            allowPasswordToggle
          />

          <FormField
            id="signup-confirm-password"
            name="confirmPassword"
            label="Confirm password"
            type="password"
            value={values.confirmPassword}
            onChange={handleChange('confirmPassword')}
            autoComplete="new-password"
            error={errors.confirmPassword}
            disabled={isBusy}
            required
            allowPasswordToggle
          />

          {submitError ? (
            <StateMessage
              status="error"
              title="Registration failed"
              message={submitError}
            />
          ) : null}

          <div className="ss-signup__actions">
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={googleBusy}
              loadingText="Creating account..."
              className="ss-signup__submit"
            >
              Create Student Account
            </Button>
          </div>
        </form>

        <GoogleAuthButton
          disabled={submitting}
          onBusyChange={setGoogleBusy}
          onError={(msg) => setSubmitError(msg)}
          onSuccess={(createdUser) => {
            setAuthenticatedUser(createdUser);
            const target = resolvePostAuthRedirect(createdUser, location.state?.from);
            navigate(target, { replace: true });
          }}
        />

        <footer className="ss-signup__footer">
          <p className="ss-signup__footer-text">
            Already have an account?{' '}
            <Link to="/login" className="ss-signup__link">
              Sign in
            </Link>
          </p>
        </footer>
      </div>
    </section>
  );
}
