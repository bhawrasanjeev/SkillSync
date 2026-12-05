import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import './PlaceholderPage.css';

/**
 * Minimal route placeholder used before feature phases (5-9) are implemented.
 */
export function PlaceholderPage({ title, description, checkpointNote }) {
  const params = useParams();
  const paramEntries = Object.entries(params);
  const { isAuthenticated, user } = useAuth();

  return (
    <section className="ss-placeholder" aria-labelledby="page-title">
      <p className="ss-placeholder__eyebrow">Route Shell</p>
      <h1 id="page-title">{title}</h1>
      <p className="text-secondary ss-placeholder__description">{description}</p>

      {paramEntries.length > 0 ? (
        <dl className="ss-placeholder__params">
          {paramEntries.map(([key, value]) => (
            <div key={key} className="ss-placeholder__param-row">
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {checkpointNote ? (
        <p className="text-helper ss-placeholder__note">{checkpointNote}</p>
      ) : null}

      <div className="ss-placeholder__links">
        {isAuthenticated ? (
          <>
            <Link to="/dashboard" className="ss-placeholder__link">
              Student Dashboard
            </Link>
            <Link to="/categories" className="ss-placeholder__link">
              Explore Careers
            </Link>
            {user?.role === 'admin' ? (
              <Link to="/admin" className="ss-placeholder__link">
                Admin Overview
              </Link>
            ) : null}
          </>
        ) : (
          <>
            <Link to="/" className="ss-placeholder__link">
              Home
            </Link>
            <Link to="/login" className="ss-placeholder__link">
              Sign In
            </Link>
            <Link to="/signup" className="ss-placeholder__link">
              Create Account
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
