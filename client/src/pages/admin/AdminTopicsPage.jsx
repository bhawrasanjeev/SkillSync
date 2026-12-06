import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button/Button.jsx';
import { StateMessage } from '../../components/StateMessage/StateMessage.jsx';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { getAdminTopics } from '../../services/adminService.js';
import { formatTopicDuration } from '../../utils/adminDisplay.js';
import './AdminTopicsPage.css';

/**
 * Searchable, filterable canonical topic library showing shared career usage and resource summaries.
 * Curriculum editing, topic creation, and topic deletion are intentionally prohibited.
 */
export function AdminTopicsPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [careerFilter, setCareerFilter] = useState('all');
  const [readinessFilter, setReadinessFilter] = useState('all');

  const fetchTopics = useCallback((signal) => getAdminTopics({ signal }), []);
  const { status, data, error, retry } = useAsyncResource(fetchTopics, []);

  const topics = data?.topics || [];

  const availableCareers = useMemo(() => {
    const careerMap = new Map();
    for (const topic of topics) {
      for (const career of topic.usedInCareers || []) {
        if (!careerMap.has(career.slug)) {
          careerMap.set(career.slug, career.title);
        }
      }
    }
    return [...careerMap.entries()]
      .map(([slug, title]) => ({ slug, title }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [topics]);

  const filteredTopics = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();

    return topics.filter((topic) => {
      if (normalizedSearch) {
        const matchId = String(topic.id || '').toLowerCase().includes(normalizedSearch);
        const matchTitle = String(topic.title || '').toLowerCase().includes(normalizedSearch);
        const matchScope = String(topic.scopeSummary || '').toLowerCase().includes(normalizedSearch);
        if (!matchId && !matchTitle && !matchScope) {
          return false;
        }
      }

      if (levelFilter !== 'all' && topic.level !== levelFilter) {
        return false;
      }

      if (careerFilter === 'shared') {
        if ((topic.usageCount || 0) < 2) {
          return false;
        }
      } else if (careerFilter !== 'all') {
        const used = (topic.usedInCareers || []).some((c) => c.slug === careerFilter);
        if (!used) {
          return false;
        }
      }

      const summary = topic.resourceSummary || {};
      if (readinessFilter === 'missing_eligible' && (summary.verifiedEligibleCount || 0) > 0) {
        return false;
      }
      if (readinessFilter === 'has_expired_video' && (summary.expiredVideoCount || 0) === 0) {
        return false;
      }
      if (
        readinessFilter === 'has_unverified' &&
        (summary.totalCount || 0) <= (summary.verifiedCount || 0)
      ) {
        return false;
      }
      if (readinessFilter === 'ready' && (summary.verifiedEligibleCount || 0) === 0) {
        return false;
      }

      return true;
    });
  }, [topics, searchQuery, levelFilter, careerFilter, readinessFilter]);

  if (status === 'loading') {
    return (
      <div className="ss-admin-topics">
        <StateMessage
          status="loading"
          title="Loading canonical topic library"
          message="Retrieving shared topics, career reuse mapping, and resource summaries."
        />
      </div>
    );
  }

  if (status === 'error' || status === 'unavailable') {
    return (
      <div className="ss-admin-topics">
        <StateMessage
          status="error"
          title="Unable to load canonical topics"
          message={error?.message || 'An error occurred while reading the canonical topic library.'}
          actionLabel="Retry"
          onAction={retry}
        />
      </div>
    );
  }

  const clearFilters = () => {
    setSearchQuery('');
    setLevelFilter('all');
    setCareerFilter('all');
    setReadinessFilter('all');
  };

  return (
    <div className="ss-admin-topics">
      <header className="ss-admin-topics__header">
        <div>
          <p className="ss-admin-topics__eyebrow">Canonical Curriculum Library</p>
          <h1 className="ss-admin-topics__title">Shared Topic Inventory</h1>
          <p className="ss-admin-topics__subtitle">
            Each canonical topic stores one global set of curated resources reused across career paths.
            Topic titles, IDs, and curriculum scope remain locked to the approved launch architecture.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={retry}>
          Refresh Topics
        </Button>
      </header>

      <section aria-label="Search and filter canonical topics" className="ss-admin-topics__filters">
        <div className="ss-admin-topics__filter-field ss-admin-topics__filter-field--search">
          <label htmlFor="topic-search-input" className="ss-admin-topics__filter-label">
            Search Topics
          </label>
          <input
            id="topic-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, canonical ID (e.g. git-basics), or scope"
            className="ss-admin-topics__input"
          />
        </div>

        <div className="ss-admin-topics__filter-field">
          <label htmlFor="topic-level-filter" className="ss-admin-topics__filter-label">
            Level
          </label>
          <select
            id="topic-level-filter"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="ss-admin-topics__select"
          >
            <option value="all">All levels</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
        </div>

        <div className="ss-admin-topics__filter-field">
          <label htmlFor="topic-career-filter" className="ss-admin-topics__filter-label">
            Career Reuse
          </label>
          <select
            id="topic-career-filter"
            value={careerFilter}
            onChange={(e) => setCareerFilter(e.target.value)}
            className="ss-admin-topics__select"
          >
            <option value="all">All career usages</option>
            <option value="shared">Shared across 2+ careers</option>
            {availableCareers.map((career) => (
              <option key={career.slug} value={career.slug}>
                {career.title}
              </option>
            ))}
          </select>
        </div>

        <div className="ss-admin-topics__filter-field">
          <label htmlFor="topic-readiness-filter" className="ss-admin-topics__filter-label">
            Resource Status
          </label>
          <select
            id="topic-readiness-filter"
            value={readinessFilter}
            onChange={(e) => setReadinessFilter(e.target.value)}
            className="ss-admin-topics__select"
          >
            <option value="all">All resource states</option>
            <option value="ready">Has eligible resources</option>
            <option value="missing_eligible">Missing eligible resources</option>
            <option value="has_unverified">Contains unverified items</option>
            <option value="has_expired_video">Has expired video metadata</option>
          </select>
        </div>
      </section>

      <div className="ss-admin-topics__summary-bar">
        <p className="ss-admin-topics__count" aria-live="polite">
          Showing {filteredTopics.length} of {topics.length} canonical topics
        </p>
        {(searchQuery || levelFilter !== 'all' || careerFilter !== 'all' || readinessFilter !== 'all') ? (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear Filters
          </Button>
        ) : null}
      </div>

      {filteredTopics.length === 0 ? (
        <StateMessage
          status="empty"
          title="No canonical topics match your filters"
          message="Adjust your search query or reset filters to view the 29 canonical topics."
          actionLabel="Clear Filters"
          onAction={clearFilters}
        />
      ) : (
        <div className="ss-admin-topics__table-wrap">
          <table className="ss-admin-topics__table">
            <thead>
              <tr>
                <th scope="col">Canonical Topic</th>
                <th scope="col">Level & Duration</th>
                <th scope="col">Reused Across Careers</th>
                <th scope="col">Resource Summary</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredTopics.map((topic) => {
                const summary = topic.resourceSummary || {};
                const byType = summary.byType || {};
                const hasEligible = (summary.verifiedEligibleCount || 0) > 0;
                const expiredCount = summary.expiredVideoCount || 0;

                return (
                  <tr key={topic.id}>
                    <td data-label="Canonical Topic">
                      <span className="ss-admin-topics__topic-title">{topic.title}</span>
                      <code className="ss-admin-topics__topic-id">{topic.id}</code>
                      {topic.scopeSummary ? (
                        <p className="ss-admin-topics__topic-scope">{topic.scopeSummary}</p>
                      ) : null}
                    </td>

                    <td data-label="Level & Duration">
                      <span className="ss-admin-topics__level">{topic.level}</span>
                      <span className="ss-admin-topics__duration">
                        {formatTopicDuration(topic.estimatedMinutes)}
                      </span>
                    </td>

                    <td data-label="Reused Across Careers">
                      <span className="ss-admin-topics__usage-count">
                        Used in {topic.usageCount} {topic.usageCount === 1 ? 'career' : 'careers'}
                      </span>
                      <ul className="ss-admin-topics__career-pills">
                        {(topic.usedInCareers || []).map((career) => (
                          <li key={career.careerId} className="ss-admin-topics__career-pill">
                            {career.title}
                          </li>
                        ))}
                      </ul>
                    </td>

                    <td data-label="Resource Summary">
                      <div className="ss-admin-topics__res-badges">
                        <span
                          className={`ss-admin-topics__status-pill ${
                            hasEligible
                              ? 'ss-admin-topics__status-pill--ready'
                              : 'ss-admin-topics__status-pill--missing'
                          }`}
                        >
                          {hasEligible
                            ? `${summary.verifiedEligibleCount} eligible`
                            : '0 eligible'}
                        </span>
                        {expiredCount > 0 ? (
                          <span className="ss-admin-topics__status-pill ss-admin-topics__status-pill--expired">
                            {expiredCount} expired video
                          </span>
                        ) : null}
                      </div>
                      <p className="ss-admin-topics__res-breakdown">
                        Total: {summary.totalCount || 0} · Verified: {summary.verifiedCount || 0} · Published:{' '}
                        {summary.publishedCount || 0}
                      </p>
                      <p className="ss-admin-topics__type-counts">
                        Video {byType.video || 0} · Note {byType.note || 0} · Link {byType.link || 0} · PDF{' '}
                        {byType.pdf || 0} · Image {byType.image || 0}
                      </p>
                    </td>

                    <td data-label="Action">
                      <Link
                        to={`/admin/topics/${encodeURIComponent(topic.id)}`}
                        className="ss-admin-topics__manage-btn"
                      >
                        Manage Resources
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
