import { Link } from 'react-router-dom';
import './LandingPage.css';

const LAUNCH_TRACKS = [
  {
    id: 'web',
    category: 'Web Development',
    role: 'Full-Stack Developer',
    topicsCount: '10 topics',
    summary:
      'Build end-to-end web applications from HTML, responsive CSS, and async JavaScript through React, Node.js, databases, and deployment.',
  },
  {
    id: 'ai',
    category: 'Artificial Intelligence',
    role: 'GenAI / LLM Engineer',
    topicsCount: '9 topics',
    summary:
      'Learn Python foundations, practical model APIs, prompt engineering, vector search, RAG workflows, tool calling, and evaluation.',
  },
  {
    id: 'devops',
    category: 'Cloud & DevOps',
    role: 'DevOps Engineer',
    topicsCount: '9 topics',
    summary:
      'Cover Linux administration, cloud networking, Git workflows, Docker containers, CI/CD pipelines, introductory IaC, and observability.',
  },
  {
    id: 'data',
    category: 'Data Science & Analytics',
    role: 'Data Analyst',
    topicsCount: '8 topics',
    summary:
      'Practice Excel or Google Sheets, SQL, Python data analysis, statistics, data visualization, and introductory Power BI dashboards.',
  },
];

const PLATFORM_PILLARS = [
  {
    tone: 'violet',
    title: 'Structured roadmaps',
    description:
      'Follow connected topics and branches tailored to your target IT role, with approximate self-paced hour estimates.',
  },
  {
    tone: 'sky',
    title: 'Curated free resources',
    description:
      'Study from verified videos, notes, and reference links organized by topic rather than scattered across tabs.',
  },
  {
    tone: 'emerald',
    title: 'Synchronized progress',
    description:
      'Mark shared topics like Git, Python, or SQL complete once and see your progress update across every enrolled path.',
  },
  {
    tone: 'amber',
    title: 'Interview preparation',
    description:
      'Review career-focused study Q&A and practice multiple-choice questions with explanations without blocking your roadmap.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    tone: 'violet',
    title: 'Choose one or more career paths',
    description: 'Explore approved IT categories and enroll in the roles that match your goals.',
  },
  {
    step: '02',
    tone: 'emerald',
    title: 'Follow the connected roadmap',
    description: 'See recommended topic order and branches, or jump directly to any topic at your own pace.',
  },
  {
    step: '03',
    tone: 'amber',
    title: 'Track shared topic completion',
    description: 'Mark topics complete manually as you learn and resume anytime from your dashboard.',
  },
];

function PillarIcon({ tone }) {
  if (tone === 'violet') {
    return (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="5" cy="15" r="2.5" stroke="currentColor" strokeWidth="1.75" />
        <circle cx="15" cy="5" r="2.5" stroke="currentColor" strokeWidth="1.75" />
        <circle cx="15" cy="15" r="2.5" stroke="currentColor" strokeWidth="1.75" />
        <path d="M7.2 13.4L12.8 6.6M7.5 15H12.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  if (tone === 'sky') {
    return (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="3" y="4" width="14" height="12" rx="2" stroke="currentColor" strokeWidth="1.75" />
        <path d="M8.5 7.5L13 10L8.5 12.5V7.5Z" fill="currentColor" />
      </svg>
    );
  }
  if (tone === 'emerald') {
    return (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.75" />
        <path d="M7 10.2L9.1 12.3L13.3 7.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="13" height="13" rx="2.5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M7 8H13M7 12H11" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Public landing page introducing SkillSync and its four approved launch tracks.
 */
export function LandingPage() {
  return (
    <div className="ss-landing">
      <section className="ss-landing__hero" aria-labelledby="landing-hero-title">
        <div className="ss-landing__hero-copy">
          <p className="ss-landing__eyebrow">Structured IT Career Learning</p>
          <h1 id="landing-hero-title" className="ss-landing__title">
            Clear learning roadmaps for entering tech, without the guesswork.
          </h1>
          <p className="ss-landing__lead">
            SkillSync guides college students and beginners through predefined career roadmaps,
            curated free learning resources, manual progress tracking, and role-specific interview
            preparation.
          </p>
          <div className="ss-landing__cta-group">
            <Link to="/signup" className="ss-landing__cta-primary">
              Get Started
            </Link>
            <Link to="/login" className="ss-landing__cta-secondary-dark">
              Sign In
            </Link>
          </div>
        </div>

        <div className="ss-landing__preview" aria-hidden="true">
          <div className="ss-landing__preview-header">
            <span className="ss-landing__preview-label">Sample Roadmap Structure</span>
            <span className="ss-landing__preview-badge">Shared Topics Sync</span>
          </div>

          <div className="ss-landing__preview-graph">
            <div className="ss-landing__node ss-landing__node--done">
              <span>Python Fundamentals</span>
              <span className="ss-landing__node-tag ss-landing__node-tag--done">Completed</span>
            </div>

            <div className="ss-landing__connector-split" />

            <div className="ss-landing__node-row">
              <div className="ss-landing__node ss-landing__node--done">
                <span>Git &amp; GitHub</span>
                <span className="ss-landing__node-tag ss-landing__node-tag--done">Shared</span>
              </div>
              <div className="ss-landing__node ss-landing__node--active">
                <span>HTTP &amp; REST APIs</span>
                <span className="ss-landing__node-tag ss-landing__node-tag--active">In Focus</span>
              </div>
            </div>

            <div className="ss-landing__connector-merge" />

            <div className="ss-landing__node ss-landing__node--pending">
              <span>RAG &amp; Capstone Project</span>
              <span className="ss-landing__node-tag ss-landing__node-tag--pending">~14 hrs</span>
            </div>
          </div>
        </div>
      </section>

      <section className="ss-landing__section" aria-labelledby="pillars-heading">
        <div className="ss-landing__section-header">
          <h2 id="pillars-heading">What SkillSync provides</h2>
          <p className="text-secondary">
            Built for self-paced learning with clear structure and zero unnecessary clutter.
          </p>
        </div>
        <div className="ss-landing__grid ss-landing__grid--two">
          {PLATFORM_PILLARS.map((pillar) => (
            <article key={pillar.title} className="ss-landing__card">
              <div className={`ss-landing__icon-badge ss-landing__icon-badge--${pillar.tone}`}>
                <PillarIcon tone={pillar.tone} />
              </div>
              <h3 className="ss-landing__card-title">{pillar.title}</h3>
              <p className="text-secondary ss-landing__card-copy">{pillar.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="ss-landing__section" aria-labelledby="categories-heading">
        <div className="ss-landing__section-header">
          <h2 id="categories-heading">Approved launch career categories</h2>
          <p className="text-secondary">
            Each category launches with one complete, reviewed career roadmap. Additional roles
            will only appear once fully curated and published.
          </p>
        </div>
        <div className="ss-landing__grid ss-landing__grid--two">
          {LAUNCH_TRACKS.map((track) => (
            <article
              key={track.role}
              className={`ss-landing__card ss-landing__track ss-landing__track--${track.id}`}
            >
              <div className="ss-landing__track-top">
                <span className={`ss-landing__pill ss-landing__pill--${track.id}`}>
                  {track.category}
                </span>
                <span className="text-caption">{track.topicsCount}</span>
              </div>
              <h3 className="ss-landing__card-title">{track.role}</h3>
              <p className="text-secondary ss-landing__card-copy">{track.summary}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="ss-landing__band" aria-labelledby="how-heading">
        <div className="ss-landing__section-header">
          <h2 id="how-heading">How it works</h2>
          <p className="text-secondary">
            Start with beginner onboarding guidance and progress at your own pace.
          </p>
        </div>
        <ol className="ss-landing__steps">
          {HOW_IT_WORKS.map((item) => (
            <li key={item.step} className="ss-landing__step">
              <span
                className={`ss-landing__step-number ss-landing__step-number--${item.tone}`}
                aria-hidden="true"
              >
                {item.step}
              </span>
              <div>
                <h3 className="ss-landing__card-title">{item.title}</h3>
                <p className="text-secondary ss-landing__card-copy">{item.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="ss-landing__bottom-cta" aria-labelledby="bottom-cta-title">
        <div className="ss-landing__bottom-cta-copy">
          <h2 id="bottom-cta-title" className="ss-landing__bottom-cta-title">
            Ready to start a career roadmap?
          </h2>
          <p className="ss-landing__bottom-cta-text">
            Create a student account to explore career roadmaps and track your self-paced
            learning progress, or sign in to continue.
          </p>
        </div>
        <div className="ss-landing__cta-group">
          <Link to="/signup" className="ss-landing__cta-primary">
            Create Student Account
          </Link>
          <Link to="/login" className="ss-landing__cta-secondary-dark">
            Sign In
          </Link>
        </div>
      </section>
    </div>
  );
}
