import { Link } from 'react-router-dom';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { getCategories } from '../../services/discoveryService.js';
import {
  formatCountLabel,
  getCategoryAccentModifier,
} from '../../utils/discoveryDisplay.js';
import './CategoriesPage.css';

/**
 * Displays career categories containing at least one student-eligible published career.
 */
export function CategoriesPage() {
  const { status, data, error, retry } = useAsyncResource(
    (signal) => getCategories({ signal }),
    [],
  );

  const categories = data?.categories || [];

  return (
    <div className="ss-categories">
      <header className="ss-categories__hero">
        <span className="ss-categories__eyebrow">Career Discovery</span>
        <h1 className="ss-categories__title">Explore IT Career Categories</h1>
        <p className="ss-categories__lead">
          Browse published career tracks backed by curated free resources and structured roadmaps.
          Choose a category to compare beginner prerequisites and estimated learning effort.
        </p>
      </header>

      {status === 'loading' ? (
        <StateMessage
          status="loading"
          title="Loading career categories"
          message="Checking eligible tracks and published roadmaps."
        />
      ) : null}

      {status === 'error' ? (
        <StateMessage
          status="error"
          title="Unable to load categories"
          message={error?.message || 'Could not retrieve career categories right now.'}
          actionLabel="Try again"
          onAction={retry}
        />
      ) : null}

      {status === 'success' && categories.length === 0 ? (
        <StateMessage
          status="empty"
          title="No published career categories yet"
          message="Categories become visible to students once a career roadmap and verified free resources are ready."
          actionLabel="Refresh catalog"
          onAction={retry}
        />
      ) : null}

      {status === 'success' && categories.length > 0 ? (
        <section aria-labelledby="categories-grid-heading" className="ss-categories__section">
          <h2 id="categories-grid-heading" className="ss-categories__section-title">
            Available Categories ({categories.length})
          </h2>
          <div className="ss-categories__grid">
            {categories.map((category) => {
              const modifier = getCategoryAccentModifier(category.slug);
              return (
                <article
                  key={category.id}
                  className={`ss-category-card ss-category-card--${modifier}`}
                >
                  <div className="ss-category-card__top">
                    <span className="ss-category-card__count">
                      {formatCountLabel(category.careerCount, 'career path', 'career paths')}
                    </span>
                  </div>
                  <h3 className="ss-category-card__title">{category.name}</h3>
                  <p className="ss-category-card__description">{category.description}</p>
                  <div className="ss-category-card__footer">
                    <Link
                      to={`/categories/${category.slug}`}
                      className="ss-category-card__link"
                    >
                      Browse roles
                      <span aria-hidden="true"> →</span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
