import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '../../components/Navbar/Navbar.jsx';
import './PublicLayout.css';

/**
 * Reusable shell for unauthenticated public routes (landing, login, signup, 404).
 */
export function PublicLayout() {
  const { pathname } = useLocation();
  const isAuthPage = pathname === '/login' || pathname === '/signup';

  return (
    <div className="ss-public-layout">
      <a href="#main-content" className="ss-skip-link">
        Skip to main content
      </a>
      <Navbar mode="public" />
      <main
        id="main-content"
        tabIndex={-1}
        className={isAuthPage ? 'ss-public-layout__main ss-public-layout__main--auth' : 'ss-public-layout__main'}
      >
        {isAuthPage ? (
          <Outlet />
        ) : (
          <div className="ss-public-layout__container">
            <Outlet />
          </div>
        )}
      </main>
      {isAuthPage ? null : (
        <footer className="ss-public-layout__footer">
          <div className="ss-public-layout__container">
            <p className="text-helper">
              SkillSync — Guided IT learning roadmaps. Approximate estimates only; no job guarantees.
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}
