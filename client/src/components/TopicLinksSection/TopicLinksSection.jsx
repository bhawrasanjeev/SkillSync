import { parseSafeExternalLink } from '../../utils/topicResourceUtils.js';
import './TopicLinksSection.css';

const LANGUAGE_LABELS = Object.freeze({
  en: 'English',
  hi: 'Hindi',
});

/**
 * Reference Links section displaying provider names, destination domains,
 * and safe HTTP/HTTPS new-tab links with noopener protection.
 */
export function TopicLinksSection({ links = [] }) {
  if (links.length === 0) {
    return null;
  }

  return (
    <section className="ss-links-section" aria-labelledby="topic-links-heading">
      <div className="ss-links-section__header">
        <h2 id="topic-links-heading" className="ss-links-section__title">
          Reference Links ({links.length})
        </h2>
        <p className="ss-links-section__subtitle">
          External documentation and readings opening safely in a new tab.
        </p>
      </div>

      <ul className="ss-links-section__list">
        {links.map((item) => {
          const parsed = parseSafeExternalLink(item.link?.url);
          const providerLabel = item.link?.providerName || 'External Source';

          return (
            <li key={item.id} className="ss-link-card">
              <div className="ss-link-card__top">
                <span className="ss-link-card__provider">{providerLabel}</span>
                <span className="ss-link-card__lang">
                  {LANGUAGE_LABELS[item.language] || item.language}
                </span>
              </div>

              <h3 className="ss-link-card__title">{item.title}</h3>
              {item.description ? (
                <p className="ss-link-card__desc">{item.description}</p>
              ) : null}

              {parsed.valid ? (
                <div className="ss-link-card__footer">
                  <span className="ss-link-card__domain">
                    Destination domain: <code>{parsed.domain}</code>
                  </span>
                  <a
                    href={parsed.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ss-link-card__cta"
                  >
                    Open Reference Link
                  </a>
                </div>
              ) : (
                <p className="ss-link-card__invalid" role="status">
                  External destination link is currently unavailable.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
