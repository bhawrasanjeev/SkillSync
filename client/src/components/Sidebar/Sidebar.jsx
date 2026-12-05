import { NavLink } from 'react-router-dom';
import './Sidebar.css';

const ADMIN_LINKS = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/categories', label: 'Categories & Careers', end: false },
  { to: '/admin/topics', label: 'Topic Library', end: false },
  { to: '/admin/interview', label: 'Interview Preparation', end: false },
];

/**
 * Accessible navigation sidebar for the protected admin workspace.
 */
export function Sidebar() {
  return (
    <nav className="ss-sidebar" aria-label="Admin navigation">
      <p className="ss-sidebar__heading">Admin Workspace</p>
      <ul className="ss-sidebar__list">
        {ADMIN_LINKS.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `ss-sidebar__link ${isActive ? 'ss-sidebar__link--active' : ''}`
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
