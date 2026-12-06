import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useAuth } from '../../hooks/useAuth.js';
import { getCategories } from '../../services/discoveryService.js';
import {
  formatCountLabel,
  getCategoryAccentModifier,
} from '../../utils/discoveryDisplay.js';
import './CategoriesPage.css';

function CategoryIcon({ slug }) {
  if (slug === 'web-development') {
    return (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M7 6L3 10L7 14M13 6L17 10L13 14M11 4L9 16"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (slug === 'artificial-intelligence') {
    return (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="6" y="6" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M8 2V6M12 2V6M8 14V18M12 14V18M2 8H6M2 12H6M14 8H18M14 12H18"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (slug === 'cloud-and-devops') {
    return (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M6.5 15H14.2C15.9 15 17 13.8 17 12.2C17 10.7 15.9 9.5 14.3 9.4C13.8 6.8 11.7 5 9.2 5C6.5 5 4.4 7.1 4.4 9.7C3.4 10.1 2.8 11.1 2.8 12.2C2.8 13.8 4 15 6.5 15Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4 15V9M10 15V5M16 15V11"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Displays career categories containing at least one student-eligible published career.
 */
export function CategoriesPage() {
  const { refreshSession } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const { status, data, error, retry } = useAsyncResource(
    (signal) => getCategories({ signal }),
    [],
  );

  useEffect(() => {
    if (status === 'error' && error?.status === 401) {
      refreshSession();
    }
  }, [status, error, refreshSession]);

  const categories = data?.categories || [];
  const filteredCategories = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return categories;
    }
    return categories.filter((cat) =>
      `${cat.name} ${cat.description} ${cat.slug}`.toLowerCase().includes(query),
    );
  }, [categories, searchQuery]);

  return (
    <div className="ss-categories">
      <header className="ss-categories__hero">
        <div className="ss-categories__hero-copy">
          <span className="ss-categories__eyebrow">Career Discovery</span>
          <h1 className="ss-categories__title">Explore IT career categories</h1>
          <p className="ss-categories__lead">
            Browse curated career tracks backed by free resources and structured roadmaps. Choose a
            category to compare beginner prerequisites and estimated learning effort.
          </p>

          <div className="ss-categories__search-wrap">
            <label htmlFor="category-search" className="ss-categories__sr-only">
              Search categories
            </label>
            <input
              id="category-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search categories or skills, e.g. Web, AI, DevOps, Data..."
              className="ss-categories__search-input"
            />
          </div>
        </div>

        <div className="ss-categories__orbit" aria-hidden="true">
          <div className="ss-categories__orbit-ring">
            <img src="/logos/skillsync-icon.svg" alt="" width="44" height="44" />
          </div>
          <span className="ss-categories__orbit-pill ss-categories__orbit-pill--top">Web</span>
          <span className="ss-categories__orbit-pill ss-categories__orbit-pill--right">AI &amp; LLM</span>
          <span className="ss-categories__orbit-pill ss-categories__orbit-pill--bottom">DevOps</span>
          <span className="ss-categories__orbit-pill ss-categories__orbit-pill--left">Data</span>
        </div>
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
            Available categories ({filteredCategories.length})
          </h2>

          {filteredCategories.length === 0 ? (
            <StateMessage
              status="empty"
              title="No matching categories"
              message={`No published categories matched "${searchQuery.trim()}".`}
              actionLabel="Clear search"
              onAction={() => setSearchQuery('')}
            />
          ) : (
            <div className="ss-categories__grid">
              {filteredCategories.map((category) => {
                const modifier = getCategoryAccentModifier(category.slug);
                return (
                  <article
                    key={category.id}
                    className={`ss-category-card ss-category-card--${modifier}`}
                  >
                    <div className="ss-category-card__top">
                      <span className="ss-category-card__icon">
                        <CategoryIcon slug={category.slug} />
                      </span>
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
          )}
        </section>
      ) : null}
    </div>
  );
}
