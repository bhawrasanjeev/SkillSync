/**
 * Finalized Checkpoint 05A launch curriculum dataset.
 * Contains 4 categories, 4 career shells (publishedRoadmapId: null until roadmap authoring),
 * 29 lowercase kebab-case canonical topics, and declarative launch roadmap topic assignments.
 */

export const LAUNCH_BASELINE_HOURS = Object.freeze({
  'full-stack-developer': 121,
  'genai-llm-engineer': 95,
  'devops-engineer': 85,
  'data-analyst': 82,
});

export const CURRICULUM_CATEGORIES = [
  {
    slug: 'web-development',
    name: 'Web Development',
    description:
      'Build responsive interfaces, backend APIs, databases, and full-stack web applications from scratch.',
    sortOrder: 1,
  },
  {
    slug: 'artificial-intelligence',
    name: 'Artificial Intelligence',
    description:
      'Learn large language model fundamentals, structured prompting, semantic retrieval, RAG systems, and evaluation.',
    sortOrder: 2,
  },
  {
    slug: 'cloud-and-devops',
    name: 'Cloud & DevOps',
    description:
      'Master Linux administration, cloud networking, CI/CD automation, containers, and system observability.',
    sortOrder: 3,
  },
  {
    slug: 'data-science-and-analytics',
    name: 'Data Science & Analytics',
    description:
      'Turn raw data into decisions using spreadsheets, SQL, Python analysis, statistics, and BI dashboards.',
    sortOrder: 4,
  },
];

export const CURRICULUM_CAREERS = [
  {
    slug: 'full-stack-developer',
    categorySlug: 'web-development',
    title: 'Full-Stack Developer',
    description:
      'Design accessible user interfaces, build Node.js and Express APIs, model MongoDB data, secure sessions, and ship containerized web apps.',
    sortOrder: 1,
    onboarding: {
      prerequisites: [
        'Basic comfort using a computer, browser, and installing desktop software',
        'No prior coding or web development experience required',
      ],
      requiredTools: [
        'VS Code or similar code editor',
        'Git and a free GitHub account',
        'Node.js LTS, modern web browser, and Docker Desktop (for container module)',
      ],
      howToFollow:
        'Start with Git, HTML/CSS, and JavaScript before moving into React and Express. You can jump to any topic freely and mark already-known topics complete.',
    },
  },
  {
    slug: 'genai-llm-engineer',
    categorySlug: 'artificial-intelligence',
    title: 'GenAI / LLM Engineer',
    description:
      'Build practical AI applications with Python, LLM APIs, structured prompting, tool calling, semantic retrieval, RAG pipelines, and evaluation.',
    sortOrder: 1,
    onboarding: {
      prerequisites: [
        'Basic computer literacy and willingness to write small Python scripts',
        'High-school level comfort with reading technical documentation',
      ],
      requiredTools: [
        'Python 3.11+ and VS Code',
        'Git and a free GitHub account',
        'API testing client or terminal plus access to a free-tier or local LLM provider',
      ],
      howToFollow:
        'Begin with Python, Git, and HTTP APIs, then progress through LLM concepts, API-backed prompting/tool calling, semantic search, RAG, and evaluation.',
    },
  },
  {
    slug: 'devops-engineer',
    categorySlug: 'cloud-and-devops',
    title: 'DevOps Engineer',
    description:
      'Automate software delivery and operations across Linux shells, cloud networking, CI/CD pipelines, Docker containers, intro IaC, and observability.',
    sortOrder: 1,
    onboarding: {
      prerequisites: [
        'Basic comfort typing commands in a terminal or command prompt',
        'No prior cloud or system administration experience required',
      ],
      requiredTools: [
        'Linux terminal, WSL2 (Windows), or macOS Terminal',
        'Git and a free GitHub account (for GitHub Actions CI)',
        'Docker Desktop and a code editor',
      ],
      howToFollow:
        'Start with Linux shell and Git fundamentals, learn networking and cloud basics, then connect Docker, CI/CD, container deployment, and observability.',
    },
  },
  {
    slug: 'data-analyst',
    categorySlug: 'data-science-and-analytics',
    title: 'Data Analyst',
    description:
      'Clean, analyze, and communicate business data with Excel or Google Sheets, SQL, Python Pandas, descriptive statistics, and Power BI dashboards.',
    sortOrder: 1,
    onboarding: {
      prerequisites: [
        'Basic comfort reading tables, percentages, and charts',
        'No prior SQL or programming background required',
      ],
      requiredTools: [
        'Microsoft Excel or a free Google Sheets account',
        'SQLite / PostgreSQL browser or local SQL client and Python with Pandas',
        'Power BI Desktop (or equivalent BI environment for dashboarding exercises)',
      ],
      howToFollow:
        'Build confidence with spreadsheets and SQL first, add Python Pandas and statistics, and combine everything in BI visualizations and the capstone project.',
    },
  },
];

export const CURRICULUM_TOPICS = [
  // Shared canonical topic library (5)
  {
    _id: 'git-basics',
    title: 'Git & GitHub Fundamentals',
    scopeSummary: 'Local repositories, commits, branching, merging, pull requests, and GitHub collaboration',
    description:
      'Learn version control workflows from initializing repositories and staging clean commits to resolving merge conflicts and collaborating via pull requests.',
    level: 'Beginner',
    estimatedMinutes: 360,
  },
  {
    _id: 'http-api-basics',
    title: 'HTTP, Web & REST API Basics',
    scopeSummary: 'Client-server requests, DNS/HTTP lifecycle, status codes, headers, REST conventions, and JSON',
    description:
      'Understand how browsers and services communicate over HTTP/HTTPS, design and inspect RESTful endpoints, read status codes, and exchange JSON payloads.',
    level: 'Beginner',
    estimatedMinutes: 360,
  },
  {
    _id: 'python-basics',
    title: 'Python Programming Basics',
    scopeSummary: 'Python syntax, control flow, core data structures, functions, modules, and file handling',
    description:
      'Build solid Python scripting fluency covering variables, loops, lists, dictionaries, functions, error handling, virtual environments, and working with files.',
    level: 'Beginner',
    estimatedMinutes: 900,
  },
  {
    _id: 'sql-basics',
    title: 'SQL & Relational Database Basics',
    scopeSummary: 'Tables, primary/foreign keys, SELECT filtering, sorting, aggregations, and multi-table JOINs',
    description:
      'Query relational databases confidently using WHERE, GROUP BY, HAVING, INNER/LEFT JOINs, and normalized table design for analytical and application data.',
    level: 'Beginner',
    estimatedMinutes: 780,
  },
  {
    _id: 'docker-basics',
    title: 'Docker & Container Basics',
    scopeSummary: 'Container concepts, images, Dockerfiles, ports, volumes, and multi-container Compose',
    description:
      'Package applications consistently across environments by authoring Dockerfiles, managing image layers, wiring container networks, and using Docker Compose.',
    level: 'Intermediate',
    estimatedMinutes: 540,
  },

  // Full-Stack Developer unique topics (7)
  {
    _id: 'web-html-css',
    title: 'HTML5, CSS & Responsive Design',
    scopeSummary: 'Semantic HTML5, accessible landmarks, CSS Flexbox/Grid, media queries, and responsive design',
    description:
      'Craft structured, accessible web pages and adaptive mobile-first layouts using semantic markup, modern CSS layout systems, typography, and breakpoints.',
    level: 'Beginner',
    estimatedMinutes: 960,
  },
  {
    _id: 'web-javascript',
    title: 'JavaScript, Async JS & API Integration',
    scopeSummary: 'ES6+ syntax, DOM manipulation, events, Promises, async/await, and Fetch API integration',
    description:
      'Master browser programming from variables, functions, and DOM events to asynchronous control flow with Promises, async/await, and live HTTP API calls.',
    level: 'Beginner',
    estimatedMinutes: 1320,
  },
  {
    _id: 'react-fundamentals',
    title: 'React & Frontend API Integration',
    scopeSummary: 'Components, props, hooks, client-side routing, forms, and stateful frontend API integration',
    description:
      'Build interactive single-page React applications with reusable components, hooks, declarative routing, loading/error states, and backend API integration.',
    level: 'Intermediate',
    estimatedMinutes: 1080,
  },
  {
    _id: 'express-rest',
    title: 'Node.js, Express REST & Basic Testing',
    scopeSummary: 'Express routing, middleware pipelines, validation, error handling, and basic API testing',
    description:
      'Design structured backend services in Node.js and Express with clean route separation, centralized error handling, input validation, and automated endpoint tests.',
    level: 'Intermediate',
    estimatedMinutes: 960,
  },
  {
    _id: 'mongodb-crud',
    title: 'MongoDB Modeling & CRUD Operations',
    scopeSummary: 'Document data modeling, native CRUD operations, query filters, schema validation, and indexes',
    description:
      'Model application entities in MongoDB collections, enforce data integrity with JSON schema validation and unique indexes, and write reliable CRUD queries.',
    level: 'Intermediate',
    estimatedMinutes: 540,
  },
  {
    _id: 'web-auth-basics',
    title: 'Web Authentication & Security Basics',
    scopeSummary: 'Password hashing, HttpOnly cookie sessions, RBAC enforcement, and CSRF/XSS protections',
    description:
      'Implement secure signup/login flows using strong password hashing, server-verified sessions, role-based access control, and core web defense controls.',
    level: 'Intermediate',
    estimatedMinutes: 480,
  },
  {
    _id: 'full-stack-project',
    title: 'Full-Stack Web Capstone Project',
    scopeSummary: 'End-to-end MERN integration combining React UI, Express APIs, MongoDB, auth, and tests',
    description:
      'Design, build, test, and containerize a complete full-stack web application connecting responsive frontend views with authenticated backend APIs.',
    level: 'Applied',
    estimatedMinutes: 660,
  },

  // GenAI / LLM Engineer unique topics (6)
  {
    _id: 'llm-fundamentals',
    title: 'LLM & Transformer Fundamentals',
    scopeSummary: 'Language model concepts, tokens, context windows, sampling parameters, and model limits',
    description:
      'Understand how modern large language models process tokens, attend over context windows, sample outputs, and exhibit capabilities, latency trade-offs, and limits.',
    level: 'Beginner',
    estimatedMinutes: 600,
  },
  {
    _id: 'llm-prompting',
    title: 'Prompting, Model APIs & Tool Calling',
    scopeSummary: 'Structured prompts, JSON schemas, practical model API integration, tool calling, and intro AI agents',
    description:
      'Integrate hosted or local model APIs into Python apps using system/few-shot prompts, schema-constrained outputs, function tool calling, and simple agent loops.',
    level: 'Intermediate',
    estimatedMinutes: 840,
  },
  {
    _id: 'semantic-retrieval',
    title: 'Embeddings & Semantic Retrieval',
    scopeSummary: 'Dense vector embeddings, similarity metrics, vector indexing, and semantic search workflows',
    description:
      'Represent text chunks as embeddings, compute cosine similarity, and query vector indexes to retrieve contextually relevant passages beyond keyword search.',
    level: 'Intermediate',
    estimatedMinutes: 600,
  },
  {
    _id: 'rag-basics',
    title: 'Retrieval-Augmented Generation (RAG)',
    scopeSummary: 'Document ingestion, chunking strategies, context assembly, citations, and grounded generation',
    description:
      'Combine document parsers, chunkers, and semantic retrieval with LLM generation to build grounded Q&A workflows that cite verified source material.',
    level: 'Intermediate',
    estimatedMinutes: 720,
  },
  {
    _id: 'llm-evaluation',
    title: 'LLM Evaluation, Safety & Guardrails',
    scopeSummary: 'Evaluation test sets, faithfulness/relevance metrics, prompt injection defense, and guardrails',
    description:
      'Measure RAG and prompt quality systematically using repeatable evaluation datasets, faithfulness checks, latency tracking, and input/output safety guardrails.',
    level: 'Intermediate',
    estimatedMinutes: 480,
  },
  {
    _id: 'rag-project',
    title: 'Applied RAG & AI Assistant Project',
    scopeSummary: 'End-to-end Python RAG and tool-calling assistant application with automated evaluation checks',
    description:
      'Build and evaluate a portfolio-ready GenAI application integrating document ingestion, semantic retrieval, model APIs, tool calling, and quality checks.',
    level: 'Applied',
    estimatedMinutes: 840,
  },

  // DevOps Engineer unique topics (6)
  {
    _id: 'linux-shell-basics',
    title: 'Linux Administration & Shell Scripting',
    scopeSummary: 'Linux filesystem, permissions, processes, systemd services, package management, and bash scripts',
    description:
      'Operate Linux servers confidently from the command line, manage users and file permissions, inspect running services, and automate routine tasks in Bash.',
    level: 'Beginner',
    estimatedMinutes: 720,
  },
  {
    _id: 'deployment-networking',
    title: 'Deployment Networking & Cloud Fundamentals',
    scopeSummary: 'DNS, TCP/UDP ports, TLS/HTTPS, reverse proxies, and cloud compute, storage, and IAM basics',
    description:
      'Configure ports, DNS records, Nginx-style reverse proxies, TLS termination, and foundational cloud virtual machines, object storage, and IAM permissions.',
    level: 'Beginner',
    estimatedMinutes: 660,
  },
  {
    _id: 'ci-pipelines',
    title: 'CI/CD Pipelines & Build Automation',
    scopeSummary: 'Continuous integration workflows, automated test/lint gates, artifacts, and CI/CD release steps',
    description:
      'Automate build verification, linting, unit/integration testing, and environment-aware deployment triggers using declarative CI/CD workflow files.',
    level: 'Intermediate',
    estimatedMinutes: 600,
  },
  {
    _id: 'container-deployment',
    title: 'Container Deployment & Intro IaC',
    scopeSummary: 'Container registries, production runtime config, orchestration concepts, and introductory IaC',
    description:
      'Publish versioned images, manage runtime secrets and health checks, understand declarative infrastructure provisioning (intro IaC), and deploy containers reliably.',
    level: 'Intermediate',
    estimatedMinutes: 660,
  },
  {
    _id: 'observability-basics',
    title: 'Logging, Metrics & Observability Basics',
    scopeSummary: 'Structured logging, system metrics, health endpoints, error tracking, and actionable alerts',
    description:
      'Instrument applications and host infrastructure with structured logs, uptime/latency metrics, health checks, and threshold alerts to diagnose outages rapidly.',
    level: 'Intermediate',
    estimatedMinutes: 480,
  },
  {
    _id: 'devops-project',
    title: 'Automated DevOps Deployment Project',
    scopeSummary: 'End-to-end containerized app delivery using CI/CD, intro IaC concepts, and health monitoring',
    description:
      'Automate building, testing, container packaging, declarative provisioning, reverse-proxy routing, and basic observability for a live multi-service app.',
    level: 'Applied',
    estimatedMinutes: 720,
  },

  // Data Analyst unique topics (5)
  {
    _id: 'spreadsheet-analysis',
    title: 'Spreadsheet Analysis (Excel & Google Sheets)',
    scopeSummary: 'Data cleaning, lookup formulas, conditional logic, and pivot tables in Excel or Google Sheets',
    description:
      'Clean tabular datasets, apply lookup and aggregation formulas, build summary pivot tables, and answer structured business questions in spreadsheets.',
    level: 'Beginner',
    estimatedMinutes: 600,
  },
  {
    _id: 'data-cleaning-pandas',
    title: 'Data Cleaning & Analysis with Pandas',
    scopeSummary: 'Pandas DataFrames, NumPy basics, handling missing/duplicate values, joins, and groupby analysis',
    description:
      'Load CSV/JSON datasets into Python with Pandas, normalize inconsistent types and missing fields, reshape tables, and compute grouped analytical summaries.',
    level: 'Intermediate',
    estimatedMinutes: 840,
  },
  {
    _id: 'descriptive-statistics',
    title: 'Descriptive Statistics & Probability Basics',
    scopeSummary: 'Mean/median/variance, percentiles, distributions, correlation, and basic A/B test intuition',
    description:
      'Interpret distributions, outliers, variance, correlation versus causation, and core sampling concepts to avoid misleading analytical conclusions.',
    level: 'Beginner',
    estimatedMinutes: 480,
  },
  {
    _id: 'data-visualization',
    title: 'Data Visualization & Intro Power BI',
    scopeSummary: 'Chart selection, KPI storytelling, data modeling basics, and introductory Power BI dashboards',
    description:
      'Choose effective charts for comparisons and trends, design clear KPI views, and build interactive beginner dashboards using Power BI.',
    level: 'Intermediate',
    estimatedMinutes: 660,
  },
  {
    _id: 'data-analysis-project',
    title: 'End-to-End Business Analytics Project',
    scopeSummary: 'Applied business dataset workflow integrating SQL queries, Pandas cleaning, stats, and BI visuals',
    description:
      'Execute a complete analytical case study from raw messy tables through SQL/Pandas exploration to an executive-ready Power BI / spreadsheet report.',
    level: 'Applied',
    estimatedMinutes: 600,
  },
];

export const PLANNED_ROADMAP_TOPIC_MAP = Object.freeze({
  'full-stack-developer': [
    'git-basics',
    'web-html-css',
    'web-javascript',
    'http-api-basics',
    'react-fundamentals',
    'express-rest',
    'mongodb-crud',
    'web-auth-basics',
    'docker-basics',
    'full-stack-project',
  ],
  'genai-llm-engineer': [
    'python-basics',
    'git-basics',
    'http-api-basics',
    'llm-fundamentals',
    'llm-prompting',
    'semantic-retrieval',
    'rag-basics',
    'llm-evaluation',
    'rag-project',
  ],
  'devops-engineer': [
    'linux-shell-basics',
    'git-basics',
    'http-api-basics',
    'deployment-networking',
    'docker-basics',
    'ci-pipelines',
    'container-deployment',
    'observability-basics',
    'devops-project',
  ],
  'data-analyst': [
    'spreadsheet-analysis',
    'sql-basics',
    'git-basics',
    'python-basics',
    'data-cleaning-pandas',
    'descriptive-statistics',
    'data-visualization',
    'data-analysis-project',
  ],
});

export function getCurriculumBundle() {
  return {
    categories: CURRICULUM_CATEGORIES,
    topics: CURRICULUM_TOPICS,
    careers: CURRICULUM_CAREERS,
    roadmapTopicMap: PLANNED_ROADMAP_TOPIC_MAP,
  };
}

/**
 * Derive total minutes and hours for each planned career from distinct canonical topic estimates.
 */
export function summarizeCurriculumDurations(bundle = getCurriculumBundle()) {
  const topicById = new Map(bundle.topics.map((topic) => [topic._id, topic]));
  const sharedUsage = new Map();

  for (const [careerSlug, topicIds] of Object.entries(bundle.roadmapTopicMap || {})) {
    for (const topicId of topicIds) {
      if (!sharedUsage.has(topicId)) {
        sharedUsage.set(topicId, []);
      }
      sharedUsage.get(topicId).push(careerSlug);
    }
  }

  const careers = bundle.careers.map((career) => {
    const topicIds = bundle.roadmapTopicMap?.[career.slug] || [];
    const totalMinutes = topicIds.reduce((sum, topicId) => {
      const topic = topicById.get(topicId);
      if (!topic) {
        throw new Error(`Unknown topic "${topicId}" in roadmapTopicMap.${career.slug}`);
      }
      return sum + topic.estimatedMinutes;
    }, 0);

    return {
      slug: career.slug,
      title: career.title,
      topicCount: topicIds.length,
      totalMinutes,
      calculatedHours: Number((totalMinutes / 60).toFixed(2)),
      baselineHours: LAUNCH_BASELINE_HOURS[career.slug] ?? null,
    };
  });

  return {
    categoriesCount: bundle.categories.length,
    topicsCount: bundle.topics.length,
    careersCount: bundle.careers.length,
    careers,
    sharedTopics: [...sharedUsage.entries()]
      .filter(([, slugs]) => slugs.length > 1)
      .map(([topicId, slugs]) => ({ topicId, careers: slugs })),
  };
}
