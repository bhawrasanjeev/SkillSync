import { Link } from 'react-router-dom';
import './NotFoundPage.css';

/**
 * Fallback 404 screen for unknown client routes.
 */
export function NotFoundPage() {
  return (
    <section className="ss-not-found" aria-labelledby="not-found-title">
      <p className="ss-not-found__code">404</p>
      <h1 id="not-found-title">Page not found</h1>
      <p className="text-secondary ss-not-found__message">
        The page you requested does not exist or is not available.
      </p>
      <div className="ss-not-found__actions">
        <Link to="/" className="ss-not-found__primary">
          Return to Home
        </Link>
        <Link to="/login" className="ss-not-found__secondary">
          Sign In
        </Link>
      </div>
    </section>
  );
}
