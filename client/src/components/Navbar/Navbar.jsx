import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { Button } from '../Button/Button.jsx';
import { Logo } from '../Logo/Logo.jsx';
import './Navbar.css';

const PUBLIC_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/login', label: 'Sign In', end: false },
  { to: '/signup', label: 'Get Started', end: false, isPill: true },
];

const STUDENT_LINKS = [
  { to: '/dashboard', label: 'Dashboard', end: true },
  { to: '/categories', label: 'Explore Careers', end: false },
];

function getUserInitial(name) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  return trimmed ? trimmed.charAt(0).toUpperCase() : 'S';
}

/**
 * Accessible top navigation bar using SkillSync SVG brand assets and responsive mobile menu.
 */
export function Navbar({ mode = 'public' }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(null);
  const { user, isAuthenticated, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toggleButtonRef = useRef(null);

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
        toggleButtonRef.current?.focus();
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
          aria-label="SkillSync Home"
        >
          <Logo />
        </Link>

        <button
          ref={toggleButtonRef}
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
                    [
                      'ss-navbar__link',
                      item.isPill ? 'ss-navbar__link--pill' : '',
                      isActive ? 'ss-navbar__link--active' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')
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
                  Admin Workspace
                </NavLink>
              ) : null}
              <span className="ss-navbar__user" aria-label="Signed in user">
                <span className="ss-navbar__avatar" aria-hidden="true">
                  {getUserInitial(user?.name)}
                </span>
                <span className="ss-navbar__username">{user?.name}</span>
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
