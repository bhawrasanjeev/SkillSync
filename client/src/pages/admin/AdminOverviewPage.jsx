import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { Button } from '../../components/Button/Button.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import {
  getAdminCareers,
  getAdminCategories,
  getAdminTopics,
} from '../../services/adminService.js';
import { DIAGNOSTIC_LABELS, formatTopicDuration } from '../../utils/adminDisplay.js';
import './AdminOverviewPage.css';

/**
 * Administrator overview workspace displaying live API-derived catalog, readiness, and resource totals.
 */
export function AdminOverviewPage() {
  const fetchOverview = useCallback(async (signal) => {
    const [categoriesPayload, careersPayload, topicsPayload] = await Promise.all([
      getAdminCategories({ signal }),
      getAdminCareers({ signal }),
      getAdminTopics({ signal }),
    ]);

    return {
      categories: categoriesPayload?.categories || [],
      careers: careersPayload?.careers || [],
      topics: topicsPayload?.topics || [],
    };
  }, []);

  const { status, data, error, retry } = useAsyncResource(fetchOverview, []);

  if (status === 'loading') {
    return (
      <div className="ss-admin-overview">
        <StateMessage
          status="loading"
          title="Loading admin overview"
          message="Retrieving live category, career, topic, and resource inventory."
        />
      </div>
    );
  }

  if (status === 'error' || status === 'unavailable') {
    return (
      <div className="ss-admin-overview">
        <StateMessage
          status="error"
          title="Unable to load admin overview"
          message={error?.message || 'An unexpected error occurred while reading admin inventory.'}
          actionLabel="Retry"
          onAction={retry}
        />
      </div>
    );
  }

  const { categories, careers, topics } = data;
  const eligibleCareers = careers.filter((c) => c.publicationEligibility?.eligible);
  const unpublishedCareers = careers.length - eligibleCareers.length;
  const sharedTopics = topics.filter((t) => (t.usageCount || 0) > 1);

  const resourceTotals = topics.reduce(
    (acc, topic) => {
      const summary = topic.resourceSummary || {};
      acc.total += summary.totalCount || 0;
      acc.verified += summary.verifiedCount || 0;
      acc.eligible += summary.verifiedEligibleCount || 0;
      acc.expiredVideos += summary.expiredVideoCount || 0;
      if ((summary.verifiedEligibleCount || 0) > 0) {
        acc.coveredTopics += 1;
      }
      return acc;
    },
    { total: 0, verified: 0, eligible: 0, expiredVideos: 0, coveredTopics: 0 },
  );

  return (
    <div className="ss-admin-overview">
      <header className="ss-admin-overview__header">
        <div>
          <p className="ss-admin-overview__eyebrow">Administration</p>
          <h1 className="ss-admin-overview__title">Content & Catalog Overview</h1>
          <p className="ss-admin-overview__subtitle">
            Inspect curriculum inventory, resource readiness, and publication eligibility diagnostics.
            Roadmap structure and version publication are managed exclusively via operator CLI controls.
          </p>
        </div>
        <div className="ss-admin-overview__header-actions">
          <Button variant="secondary" size="sm" onClick={retry}>
            Refresh Stats
          </Button>
          <Link to="/admin/topics" className="ss-admin-overview__primary-link">
            Open Topic Library
          </Link>
        </div>
      </header>

      <section aria-label="Inventory summary" className="ss-admin-overview__stats-grid">
        <article className="ss-admin-stat">
          <p className="ss-admin-stat__label">Categories</p>
          <p className="ss-admin-stat__value">{categories.length}</p>
          <p className="ss-admin-stat__detail">
            {categories.filter((c) => (c.eligibleCareerCount || 0) > 0).length} currently visible to students
          </p>
        </article>

        <article className="ss-admin-stat">
          <p className="ss-admin-stat__label">Career Paths</p>
          <p className="ss-admin-stat__value">{careers.length}</p>
          <p className="ss-admin-stat__detail">
            {eligibleCareers.length} published and eligible · {unpublishedCareers} unavailable
          </p>
        </article>

        <article className="ss-admin-stat">
          <p className="ss-admin-stat__label">Canonical Topics</p>
          <p className="ss-admin-stat__value">{topics.length}</p>
          <p className="ss-admin-stat__detail">
            {sharedTopics.length} reused across multiple paths · {resourceTotals.coveredTopics} with eligible resources
          </p>
        </article>

        <article className="ss-admin-stat">
          <p className="ss-admin-stat__label">Curated Resources</p>
          <p className="ss-admin-stat__value">{resourceTotals.total}</p>
          <p className="ss-admin-stat__detail">
            {resourceTotals.verified} verified · {resourceTotals.eligible} eligible for learners
            {resourceTotals.expiredVideos > 0 ? ` · ${resourceTotals.expiredVideos} expired videos` : ''}
          </p>
        </article>
      </section>

      <section className="ss-admin-overview__panel" aria-labelledby="readiness-heading">
        <div className="ss-admin-overview__panel-header">
          <div>
            <h2 id="readiness-heading" className="ss-admin-overview__panel-title">
              Career Publication Readiness
            </h2>
            <p className="ss-admin-overview__panel-copy">
              A career appears to students only when a reviewed roadmap version is assigned by an operator and
              every required canonical topic has at least one verified, free, published resource.
            </p>
          </div>
          <Link to="/admin/categories" className="ss-admin-overview__secondary-link">
            Inspect Full Diagnostics
          </Link>
        </div>

        {careers.length === 0 ? (
          <StateMessage
            status="empty"
            title="No career paths found"
            message="No approved career records exist in this database yet."
          />
        ) : (
          <div className="ss-admin-overview__table-wrap">
            <table className="ss-admin-overview__table">
              <thead>
                <tr>
                  <th scope="col">Career</th>
                  <th scope="col">Category</th>
                  <th scope="col">Status</th>
                  <th scope="col">Active Version</th>
                  <th scope="col">Primary Eligibility Note</th>
                </tr>
              </thead>
              <tbody>
                {careers.map((career) => {
                  const eligible = Boolean(career.publicationEligibility?.eligible);
                  const activeVersion = (career.versions || []).find((v) => v.isPublishedPointer) || null;
                  const primaryCode = career.publicationEligibility?.primaryReason;
                  const firstDiagnostic = (career.publicationEligibility?.reasons || [])[0];

                  return (
                    <tr key={career.id}>
                      <td data-label="Career">
                        <span className="ss-admin-overview__career-name">{career.title}</span>
                        <span className="ss-admin-overview__career-slug">{career.slug}</span>
                      </td>
                      <td data-label="Category">{career.category?.name || 'Uncategorized'}</td>
                      <td data-label="Status">
                        <span
                          className={`ss-admin-badge ${
                            eligible ? 'ss-admin-badge--success' : 'ss-admin-badge--warning'
                          }`}
                        >
                          {eligible ? 'Published' : 'Unavailable'}
                        </span>
                      </td>
                      <td data-label="Active Version">
                        {activeVersion
                          ? `v${activeVersion.version} (${activeVersion.requiredTopicCount} topics)`
                          : 'No pointer assigned'}
                      </td>
                      <td data-label="Eligibility Note">
                        {eligible
                          ? 'All required checks satisfied'
                          : DIAGNOSTIC_LABELS[firstDiagnostic?.code] ||
                            firstDiagnostic?.message ||
                            DIAGNOSTIC_LABELS[primaryCode] ||
                            primaryCode ||
                            'Not published'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {topics.length > 0 ? (
        <section className="ss-admin-overview__panel" aria-labelledby="topics-attention-heading">
          <div className="ss-admin-overview__panel-header">
            <div>
              <h2 id="topics-attention-heading" className="ss-admin-overview__panel-title">
                Shared Canonical Topics Needing Coverage
              </h2>
              <p className="ss-admin-overview__panel-copy">
                Topics shared across multiple roadmaps unlock several careers at once when covered by verified free resources.
              </p>
            </div>
            <Link to="/admin/topics" className="ss-admin-overview__secondary-link">
              View All {topics.length} Topics
            </Link>
          </div>

          <ul className="ss-admin-overview__topic-chips">
            {topics
              .filter((t) => (t.resourceSummary?.verifiedEligibleCount || 0) === 0 || (t.resourceSummary?.expiredVideoCount || 0) > 0)
              .slice(0, 6)
              .map((topic) => (
                <li key={topic.id} className="ss-admin-overview__topic-chip">
                  <div>
                    <p className="ss-admin-overview__topic-title">{topic.title}</p>
                    <p className="ss-admin-overview__topic-meta">
                      <code>{topic.id}</code> · {topic.usageCount} {topic.usageCount === 1 ? 'career' : 'careers'} ·{' '}
                      {formatTopicDuration(topic.estimatedMinutes)}
                    </p>
                  </div>
                  <Link
                    to={`/admin/topics/${encodeURIComponent(topic.id)}`}
                    className="ss-admin-overview__manage-link"
                  >
                    Manage Resources
                  </Link>
                </li>
              ))}
            {topics.every((t) => (t.resourceSummary?.verifiedEligibleCount || 0) > 0 && (t.resourceSummary?.expiredVideoCount || 0) === 0) ? (
              <li className="ss-admin-overview__all-covered">
                All {topics.length} canonical topics currently have at least one eligible free published resource and no expired video metadata.
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
