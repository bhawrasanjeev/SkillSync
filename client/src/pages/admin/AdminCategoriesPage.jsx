import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { getAdminCareers, getAdminCategories } from '../../services/adminService.js';
import {
  DIAGNOSTIC_LABELS,
  formatAdminTimestamp,
} from '../../utils/adminDisplay.js';
import './AdminCategoriesPage.css';

/**
 * Read-only category, career, roadmap version, and publication eligibility diagnostic browser.
 * Preserves operator CLI workflow without exposing forbidden publish/unpublish or graph editing controls.
 */
export function AdminCategoriesPage() {
  const [selectedCategorySlug, setSelectedCategorySlug] = useState('all');

  const fetchCatalog = useCallback(async (signal) => {
    const [categoriesRes, careersRes] = await Promise.all([
      getAdminCategories({ signal }),
      getAdminCareers({ signal }),
    ]);

    return {
      categories: categoriesRes?.categories || [],
      careers: careersRes?.careers || [],
    };
  }, []);

  const { status, data, error, retry } = useAsyncResource(fetchCatalog, []);

  const filteredCareers = useMemo(() => {
    if (!data?.careers) {
      return [];
    }
    if (selectedCategorySlug === 'all') {
      return data.careers;
    }
    return data.careers.filter((career) => career.category?.slug === selectedCategorySlug);
  }, [data, selectedCategorySlug]);

  if (status === 'loading') {
    return (
      <div className="ss-admin-cats">
        <StateMessage
          status="loading"
          title="Loading categories and careers"
          message="Inspecting published and unpublished roadmaps and eligibility checks."
        />
      </div>
    );
  }

  if (status === 'error' || status === 'unavailable') {
    return (
      <div className="ss-admin-cats">
        <StateMessage
          status="error"
          title="Unable to load categories and careers"
          message={error?.message || 'An error occurred while reading the catalog inventory.'}
          actionLabel="Retry"
          onAction={retry}
        />
      </div>
    );
  }

  const { categories, careers } = data;

  return (
    <div className="ss-admin-cats">
      <header className="ss-admin-cats__header">
        <div>
          <p className="ss-admin-cats__eyebrow">Read-Only Catalog Inventory</p>
          <h1 className="ss-admin-cats__title">Categories, Careers & Publication Diagnostics</h1>
          <p className="ss-admin-cats__subtitle">
            Review both published and unpublished career tracks, roadmap review versions, and exact
            blockers preventing student visibility. Roadmap graphs and publication pointers remain read-only.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={retry}>
          Refresh Inventory
        </Button>
      </header>

      <section aria-label="Categories filter" className="ss-admin-cats__category-grid">
        <button
          type="button"
          className={`ss-admin-cats__cat-card ${
            selectedCategorySlug === 'all' ? 'ss-admin-cats__cat-card--active' : ''
          }`}
          onClick={() => setSelectedCategorySlug('all')}
          aria-pressed={selectedCategorySlug === 'all'}
        >
          <span className="ss-admin-cats__cat-name">All Categories</span>
          <span className="ss-admin-cats__cat-counts">
            {careers.length} total careers ({categories.length} categories)
          </span>
        </button>

        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`ss-admin-cats__cat-card ${
              selectedCategorySlug === cat.slug ? 'ss-admin-cats__cat-card--active' : ''
            }`}
            onClick={() => setSelectedCategorySlug(cat.slug)}
            aria-pressed={selectedCategorySlug === cat.slug}
          >
            <span className="ss-admin-cats__cat-name">{cat.name}</span>
            <span className="ss-admin-cats__cat-slug">{cat.slug}</span>
            <span className="ss-admin-cats__cat-counts">
              {cat.eligibleCareerCount} published · {cat.unpublishedCareerCount} unpublished
            </span>
          </button>
        ))}
      </section>

      {filteredCareers.length === 0 ? (
        <StateMessage
          status="empty"
          title="No careers match this category"
          message="Select another category filter to view career roadmaps and diagnostics."
        />
      ) : (
        <div className="ss-admin-cats__career-list">
          {filteredCareers.map((career) => {
            const eligible = Boolean(career.publicationEligibility?.eligible);
            const diagnostics = career.publicationEligibility?.reasons || [];
            const versions = career.versions || [];

            return (
              <article key={career.id} className="ss-admin-career-card">
                <div className="ss-admin-career-card__top">
                  <div>
                    <div className="ss-admin-career-card__badges">
                      <span
                        className={`ss-admin-career-badge ${
                          eligible
                            ? 'ss-admin-career-badge--success'
                            : 'ss-admin-career-badge--warning'
                        }`}
                      >
                        {eligible ? 'Published & Eligible' : 'Unavailable to Students'}
                      </span>
                      <span className="ss-admin-career-badge ss-admin-career-badge--neutral">
                        {career.category?.name || 'Uncategorized'}
                      </span>
                      <span className="ss-admin-career-badge ss-admin-career-badge--mono">
                        {career.publishedRoadmapId ? 'Pointer Assigned' : 'No Published Pointer'}
                      </span>
                    </div>
                    <h2 className="ss-admin-career-card__title">{career.title}</h2>
                    <p className="ss-admin-career-card__desc">{career.description}</p>
                  </div>
                </div>

                <section aria-label={`Roadmap versions for ${career.title}`} className="ss-admin-career-card__section">
                  <h3 className="ss-admin-career-card__section-title">
                    Roadmap Versions (Read-Only)
                  </h3>
                  {versions.length === 0 ? (
                    <p className="ss-admin-career-card__empty-note">
                      No roadmap versions seeded yet for this career.
                    </p>
                  ) : (
                    <div className="ss-admin-career-card__versions-wrap">
                      <table className="ss-admin-career-card__versions-table">
                        <thead>
                          <tr>
                            <th scope="col">Version</th>
                            <th scope="col">Review Status</th>
                            <th scope="col">Publication Target</th>
                            <th scope="col">Required Topics</th>
                            <th scope="col">Approx. Duration</th>
                          </tr>
                        </thead>
                        <tbody>
                          {versions.map((ver) => (
                            <tr key={ver.id}>
                              <td data-label="Version">v{ver.version}</td>
                              <td data-label="Review Status">
                                {ver.reviewedAt
                                  ? `Reviewed (${formatAdminTimestamp(ver.reviewedAt)})`
                                  : 'Draft (unreviewed)'}
                              </td>
                              <td data-label="Publication Target">
                                {ver.isPublishedPointer ? 'Active published pointer' : 'Not pointed'}
                              </td>
                              <td data-label="Required Topics">
                                {ver.requiredTopicCount} topics ({ver.nodeCount} nodes)
                              </td>
                              <td data-label="Approx. Duration">~{ver.estimatedHours} hrs</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section aria-label={`Publication diagnostics for ${career.title}`} className="ss-admin-career-card__section">
                  <h3 className="ss-admin-career-card__section-title">
                    Publication Eligibility Diagnostics
                  </h3>
                  {eligible ? (
                    <p className="ss-admin-career-card__ok">
                      Eligible for student discovery, enrollment, and interactive roadmap viewing.
                    </p>
                  ) : diagnostics.length === 0 ? (
                    <p className="ss-admin-career-card__empty-note">
                      Reason: {career.publicationEligibility?.primaryReason || 'Not published'}
                    </p>
                  ) : (
                    <ul className="ss-admin-diag-list">
                      {diagnostics.map((diag, index) => {
                        const topicIdsToFix = [
                          ...(Array.isArray(diag.uncoveredTopicIds) ? diag.uncoveredTopicIds : []),
                          ...(Array.isArray(diag.expiredVideoTopicIds) ? diag.expiredVideoTopicIds : []),
                        ];
                        const uniqueTopicIds = [...new Set(topicIdsToFix)];

                        return (
                          <li key={`${diag.code}-${index}`} className="ss-admin-diag-item">
                            <p className="ss-admin-diag-item__code">
                              {DIAGNOSTIC_LABELS[diag.code] || diag.code}
                            </p>
                            <p className="ss-admin-diag-item__message">{diag.message}</p>
                            {Array.isArray(diag.missingTopicIds) && diag.missingTopicIds.length > 0 ? (
                              <p className="ss-admin-diag-item__meta">
                                Missing canonical topic references:{' '}
                                <code>{diag.missingTopicIds.join(', ')}</code>
                              </p>
                            ) : null}
                            {uniqueTopicIds.length > 0 ? (
                              <div className="ss-admin-diag-item__topics">
                                <span className="ss-admin-diag-item__topics-label">
                                  Affected canonical topics:
                                </span>
                                {uniqueTopicIds.map((topicId) => (
                                  <Link
                                    key={topicId}
                                    to={`/admin/topics/${encodeURIComponent(topicId)}`}
                                    className="ss-admin-diag-item__topic-link"
                                  >
                                    {topicId}
                                  </Link>
                                ))}
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
