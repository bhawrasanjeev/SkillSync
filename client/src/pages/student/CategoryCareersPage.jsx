import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useAuth } from '../../hooks/useAuth.js';
import { getCategoryCareers } from '../../services/discoveryService.js';
import {
  formatCountLabel,
  formatEstimatedEffort,
  getCategoryAccentModifier,
} from '../../utils/discoveryDisplay.js';
import './CategoryCareersPage.css';

/**
 * Lists student-eligible career roles within a single career category.
 */
export function CategoryCareersPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();

  const { status, data, error, retry } = useAsyncResource(
    (signal) => getCategoryCareers(slug, { signal }),
    [slug],
  );

  useEffect(() => {
    if (status === 'error' && error?.status === 401) {
      refreshSession();
    }
  }, [status, error, refreshSession]);

  const category = data?.category || null;
  const careers = data?.careers || [];
  const accentModifier = getCategoryAccentModifier(category?.slug || slug);

  return (
    <div className="ss-category-careers">
      <nav aria-label="Breadcrumb" className="ss-breadcrumb">
        <Link to="/categories" className="ss-breadcrumb__link">
          Explore Categories
        </Link>
        <span aria-hidden="true" className="ss-breadcrumb__sep">
          /
        </span>
        <span className="ss-breadcrumb__current" aria-current="page">
          {category?.name || slug}
        </span>
      </nav>

      {status === 'loading' ? (
        <StateMessage
          status="loading"
          title="Loading career roles"
          message="Checking eligible careers and calculating topic effort estimates."
        />
      ) : null}

      {status === 'unavailable' ? (
        <StateMessage
          status="empty"
          title="Category unavailable"
          message="This category does not exist or currently has no published career roadmaps."
          actionLabel="Browse all categories"
          onAction={() => navigate('/categories')}
        />
      ) : null}

      {status === 'error' ? (
        <StateMessage
          status="error"
          title="Unable to load category careers"
          message={error?.message || 'Could not retrieve career roles right now.'}
          actionLabel="Try again"
          onAction={retry}
        />
      ) : null}

      {status === 'success' && category ? (
        <>
          <header className={`ss-category-careers__header ss-category-careers__header--${accentModifier}`}>
            <span className="ss-category-careers__eyebrow">Career Category</span>
            <h1 className="ss-category-careers__title">{category.name}</h1>
            <p className="ss-category-careers__lead">{category.description}</p>
          </header>

          {careers.length === 0 ? (
            <StateMessage
              status="empty"
              title="No published careers available"
              message="Career roles appear here once their roadmap and verified free resources are ready."
              actionLabel="Browse all categories"
              onAction={() => navigate('/categories')}
            />
          ) : (
            <section aria-labelledby="careers-list-heading" className="ss-category-careers__section">
              <h2 id="careers-list-heading" className="ss-category-careers__section-title">
                Published Career Paths ({careers.length})
              </h2>
              <div className="ss-category-careers__grid">
                {careers.map((career) => (
                  <article key={career.id} className="ss-career-card">
                    <div className="ss-career-card__body">
                      <h3 className="ss-career-card__title">{career.title}</h3>
                      <p className="ss-career-card__description">{career.description}</p>
                    </div>

                    <dl className="ss-career-card__metrics">
                      <div className="ss-career-card__metric">
                        <dt>Estimated Effort</dt>
                        <dd>{formatEstimatedEffort(career.estimatedHours, career.estimatedMinutes)}</dd>
                      </div>
                      <div className="ss-career-card__metric">
                        <dt>Roadmap Scope</dt>
                        <dd>{formatCountLabel(career.requiredTopicCount, 'topic', 'topics')}</dd>
                      </div>
                      <div className="ss-career-card__metric">
                        <dt>Prerequisites</dt>
                        <dd>
                          {formatCountLabel(
                            career.onboardingPreview?.prerequisiteCount ?? 0,
                            'item',
                            'items',
                          )}
                        </dd>
                      </div>
                    </dl>

                    <div className="ss-career-card__footer">
                      <Link to={`/careers/${career.slug}`} className="ss-career-card__link">
                        View Overview & Onboarding
                        <span aria-hidden="true"> →</span>
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
