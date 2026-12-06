import { useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { Sidebar } from '../../components/Sidebar/Sidebar.jsx';
import { Button } from '../../components/Button/Button.jsx';
import './AdminLayout.css';

/**
 * Reusable shell for protected administrator routes.
 */
export function AdminLayout() {
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(null);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    if (loggingOut) {
      return;
    }
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setLogoutError(
        err?.message || 'Unable to sign out safely. Your session may still be active.',
      );
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="ss-admin-layout">
      <a href="#main-content" className="ss-skip-link">
        Skip to main content
      </a>
      <header className="ss-admin-layout__header">
        <div className="ss-admin-layout__header-inner">
          <Link to="/admin" className="ss-admin-layout__brand" aria-label="SkillSync Admin">
            <img
              src="/logos/skillsync-logo.svg"
              alt="SkillSync"
              className="ss-admin-layout__logo"
              width="120"
              height="32"
            />
            <span className="ss-admin-layout__badge">Admin</span>
          </Link>
          <div className="ss-admin-layout__header-actions">
            {user?.name ? (
              <span className="ss-admin-layout__user">{user.name}</span>
            ) : null}
            <Link to="/" className="ss-admin-layout__switch-link">
              Public Home
            </Link>
            <Button variant="secondary" size="sm" loading={loggingOut} onClick={handleLogout}>
              Sign Out
            </Button>
          </div>
        </div>
        {logoutError ? (
          <div className="ss-admin-layout__error" role="alert">
            {logoutError}
          </div>
        ) : null}
      </header>

      <div className="ss-admin-layout__body">
        <aside className="ss-admin-layout__sidebar">
          <Sidebar />
        </aside>
        <main id="main-content" tabIndex={-1} className="ss-admin-layout__main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
