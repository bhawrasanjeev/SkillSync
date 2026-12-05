import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { Button } from '../Button/Button.jsx';
import './Navbar.css';

const PUBLIC_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/login', label: 'Sign In', end: false },
  { to: '/signup', label: 'Get Started', end: false },
];

const STUDENT_LINKS = [
  { to: '/dashboard', label: 'Dashboard', end: true },
  { to: '/categories', label: 'Explore Careers', end: false },
];

/**
 * Accessible top navigation bar adapting to guest, student, and admin session state.
 */
export function Navbar({ mode = 'public' }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(null);
  const { user, isAuthenticated, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const showAuthenticatedNav = mode === 'student' || isAuthenticated;
  const links = showAuthenticatedNav ? STUDENT_LINKS : PUBLIC_LINKS;

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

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
    <header className="ss-navbar">
      <div className="ss-navbar__inner">
        <Link
          to={showAuthenticatedNav ? (user?.role === 'admin' ? '/admin' : '/dashboard') : '/'}
          className="ss-navbar__brand"
        >
          <svg
            className="ss-navbar__mark"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <rect x="2" y="2" width="20" height="20" rx="6" stroke="currentColor" strokeWidth="2" />
            <circle cx="8" cy="15" r="2" fill="currentColor" />
            <circle cx="16" cy="9" r="2" fill="currentColor" />
            <path d="M9.6 13.8L14.4 10.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <span>SkillSync</span>
        </Link>

        <button
          type="button"
          className="ss-navbar__toggle"
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            {menuOpen ? (
              <path
                d="M5 5L15 15M15 5L5 15"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M3 6H17M3 10H17M3 14H17"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            )}
          </svg>
          <span className="ss-navbar__toggle-text">{menuOpen ? 'Close' : 'Menu'}</span>
        </button>

        <nav
          id="primary-navigation"
          className={`ss-navbar__nav ${menuOpen ? 'ss-navbar__nav--open' : ''}`}
          aria-label={showAuthenticatedNav ? 'Authenticated navigation' : 'Primary navigation'}
        >
          <ul className="ss-navbar__list">
            {links.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `ss-navbar__link ${isActive ? 'ss-navbar__link--active' : ''}`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>

          {showAuthenticatedNav && isAuthenticated ? (
            <div className="ss-navbar__account">
              {user?.role === 'admin' ? (
                <NavLink
                  to="/admin"
                  className={({ isActive }) =>
                    `ss-navbar__link ${isActive ? 'ss-navbar__link--active' : ''}`
                  }
                >
                  Admin
                </NavLink>
              ) : null}
              <span className="ss-navbar__user" aria-label="Signed in user">
                {user?.name}
              </span>
              <Button variant="secondary" size="sm" loading={loggingOut} onClick={handleLogout}>
                Sign Out
              </Button>
            </div>
          ) : null}
        </nav>
      </div>

      {logoutError ? (
        <div className="ss-navbar__error" role="alert">
          {logoutError}
        </div>
      ) : null}
    </header>
  );
}
