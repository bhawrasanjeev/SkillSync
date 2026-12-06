import { Outlet } from 'react-router-dom';
import { Navbar } from '../../components/Navbar/Navbar.jsx';
import './StudentLayout.css';

/**
 * Reusable shell for authenticated student learning and discovery routes.
 */
export function StudentLayout() {
  return (
    <div className="ss-student-layout">
      <a href="#main-content" className="ss-skip-link">
        Skip to main content
      </a>
      <Navbar mode="student" />
      <main id="main-content" tabIndex={-1} className="ss-student-layout__main">
        <div className="ss-student-layout__container">
          <Outlet />
        </div>
      </main>
      <footer className="ss-student-layout__footer">
        <div className="ss-student-layout__container">
          <p className="ss-student-layout__footer-text">
            SkillSync · Free, curated learning paths for IT careers
          </p>
        </div>
      </footer>
    </div>
  );
}
