import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { StateMessage } from '../components/StateMessage/StateMessage.jsx';
import './RouteGuards.css';

function GuardStatus({ children }) {
  return <div className="ss-route-guard-status">{children}</div>;
}

/**
 * Protects authenticated routes without flashing protected content while checking session.
 */
export function ProtectedRoute() {
  const { status, isAuthenticated, error, refreshSession } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <GuardStatus>
        <StateMessage
          status="loading"
          title="Checking session"
          message="Verifying your SkillSync account."
        />
      </GuardStatus>
    );
  }

  if (status === 'error') {
    return (
      <GuardStatus>
        <StateMessage
          status="error"
          title="Unable to verify session"
          message={error?.message || 'Please check your connection and try again.'}
          actionLabel="Retry"
          onAction={() => refreshSession()}
        />
      </GuardStatus>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

/**
 * Protects admin-only routes (UX boundary; backend enforces authorization independently).
 */
export function AdminRoute() {
  const { status, isAuthenticated, user, error, refreshSession } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <GuardStatus>
        <StateMessage
          status="loading"
          title="Checking administrator session"
          message="Verifying permissions."
        />
      </GuardStatus>
    );
  }

  if (status === 'error') {
    return (
      <GuardStatus>
        <StateMessage
          status="error"
          title="Unable to verify session"
          message={error?.message || 'Please check your connection and try again.'}
          actionLabel="Retry"
          onAction={() => refreshSession()}
        />
      </GuardStatus>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}

/**
 * Redirects already signed-in users away from login/signup screens.
 */
export function GuestOnlyRoute() {
  const { status, isAuthenticated, user } = useAuth();

  if (status === 'loading') {
    return (
      <GuardStatus>
        <StateMessage
          status="loading"
          title="Loading"
          message="Checking existing session."
        />
      </GuardStatus>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={user?.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  }

  return <Outlet />;
}
