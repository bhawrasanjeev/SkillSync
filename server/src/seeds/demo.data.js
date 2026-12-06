/**
 * Curated demo learning resources (Indian YouTuber lectures verified via YouTube Data API v3,
 * concise original study notes, and official documentation links) plus starter interview items
 * across all 4 launch careers and 29 canonical topics.
 */

export const DEMO_TOPIC_RESOURCES = [
  {
    topicId: 'git-basics',
    video: {
      videoId: 'AB3J8ufDYHQ',
      title: 'Git & GitHub Complete Course in Hindi (CodeWithHarry)',
      description: 'Learn Git repositories, staging, branching, merging, and GitHub collaboration in one full session.',
      language: 'hi',
    },
    note: {
      title: 'Git Workflow & Essential Commands Cheat Sheet',
      description: 'Quick reference covering staging, commits, branches, remotes, and merge conflict checks.',
      content:
        '# Git Core Workflow\n\n- `git status` — inspect modified and staged files\n- `git add <file>` / `git commit -m "message"` — stage and snapshot changes\n- `git switch -c feature/name` — create and switch to a feature branch\n- `git pull origin main` — sync remote updates before opening a pull request\n\nPractice resolving a small two-branch conflict locally before pushing.',
    },
    link: {
      title: 'Official Git Documentation',
      description: 'Reference manual, Pro Git book chapters, and command guides.',
      url: 'https://git-scm.com/doc',
      providerName: 'Git SCM',
    },
  },
  {
    topicId: 'http-api-basics',
    video: {
      videoId: 'cJAyEOZQUQY',
      title: 'What is REST API & HTTP Explained in Hindi (Piyush Garg)',
      description: 'Practical walkthrough of client-server communication, HTTP methods, JSON payloads, and status codes.',
      language: 'hi',
    },
    note: {
      title: 'HTTP Methods & Status Code Quick Guide',
      description: 'Summary of safe/idempotent HTTP methods and common 2xx, 4xx, 5xx responses.',
      content:
        '# HTTP & REST Quick Guide\n\n- **Methods**: `GET` (read), `POST` (create), `PUT`/`PATCH` (update), `DELETE` (remove)\n- **Status Codes**: `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`\n- Always return structured JSON errors with a clear machine code and message.',
    },
    link: {
      title: 'MDN Web Docs — HTTP Overview',
      description: 'Comprehensive guide to HTTP messages, headers, caching, and status codes.',
      url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP',
      providerName: 'MDN Web Docs',
    },
  },
  {
    topicId: 'python-basics',
    video: {
      videoId: 'q3AuP01daL4',
      title: 'Python Full Course for Beginners in Hindi (Apna College)',
      description: 'Step-by-step introduction to Python variables, conditionals, loops, functions, and data structures.',
      language: 'hi',
    },
    note: {
      title: 'Python Core Syntax & Data Structures Summary',
      description: 'Compact notes on lists, tuples, dictionaries, sets, functions, and virtual environments.',
      content:
        '# Python Essentials\n\n- Create isolated environments with `python3 -m venv .venv`\n- Use **lists** for ordered mutable items, **dicts** for key-value lookups, and **sets** for uniqueness checks\n- Prefer list comprehensions cleanly for readable transforms and always catch specific exceptions (`ValueError`, `KeyError`).',
    },
    link: {
      title: 'Official Python 3 Tutorial',
      description: 'Official step-by-step guide to core Python syntax and standard library tools.',
      url: 'https://docs.python.org/3/tutorial/',
      providerName: 'Python Software Foundation',
    },
  },
  {
    topicId: 'sql-basics',
    video: {
      videoId: 'hlGoQC332VM',
      title: 'Complete SQL Course in 3 Hours in Hindi (Apna College)',
      description: 'Hands-on SQL tutorial covering schema creation, filtering, aggregations, and table JOINs.',
      language: 'hi',
    },
    note: {
      title: 'SQL Query Execution Order & JOIN Patterns',
      description: 'Reference for SELECT execution flow, GROUP BY vs HAVING, and INNER vs LEFT JOIN.',
      content:
        '# SQL Execution Order\n\n1. `FROM` & `JOIN`\n2. `WHERE` (filter rows)\n3. `GROUP BY`\n4. `HAVING` (filter groups)\n5. `SELECT` & `ORDER BY` / `LIMIT`\n\nUse `INNER JOIN` when matching keys must exist on both sides, and `LEFT JOIN` to retain unmatched left rows.',
    },
    link: {
      title: 'PostgreSQL Official SQL Tutorial',
      description: 'Structured guide to relational queries, aggregates, joins, and transactions.',
      url: 'https://www.postgresql.org/docs/current/tutorial.html',
      providerName: 'PostgreSQL Docs',
    },
  },
  {
    topicId: 'docker-basics',
    video: {
      videoId: '31k6AtW-b3Y',
      title: 'Docker in One Shot in Hindi (Piyush Garg)',
      description: 'Understand containers vs VMs, writing Dockerfiles, port mapping, volumes, and Docker Compose.',
      language: 'hi',
    },
    note: {
      title: 'Dockerfile & Container CLI Reference',
      description: 'Most-used Docker build, run, log inspection, and Compose commands.',
      content:
        '# Docker Core Commands\n\n- `docker build -t app:local .` — build an image from a `Dockerfile`\n- `docker run -p 5001:5001 --env-file .env app:local` — run container with port publishing\n- `docker compose up --build` — start multi-container services with shared networking\n- Keep `.dockerignore` clean so `node_modules` and secrets stay out of image layers.',
    },
    link: {
      title: 'Docker Get Started Guide',
      description: 'Official hands-on containerization walkthrough and Dockerfile best practices.',
      url: 'https://docs.docker.com/get-started/',
      providerName: 'Docker Docs',
    },
  },
  {
    topicId: 'web-html-css',
    video: {
      videoId: 'k2DSi1zGEc8',
      title: 'Complete HTML & Responsive Foundations in Hindi (CodeWithHarry)',
      description: 'Build semantic, accessible HTML5 pages styled with clean CSS layout rules.',
      language: 'hi',
    },
    note: {
      title: 'Semantic HTML & Flexbox/Grid Checklist',
      description: 'Key accessibility landmarks, heading hierarchy, Flexbox vs CSS Grid tips.',
      content:
        '# Semantic Markup & Layout\n\n- Use `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, and `<footer>` for landmark navigation\n- Keep a single logical `<h1>` per page with sequential `<h2>`/`<h3>` levels\n- Use **Flexbox** for 1D rows/columns (`display: flex; gap`) and **CSS Grid** for 2D page layouts (`grid-template-columns`).',
    },
    link: {
      title: 'MDN CSS & Responsive Design Reference',
      description: 'Official MDN documentation on selectors, Flexbox, Grid, and media queries.',
      url: 'https://developer.mozilla.org/en-US/docs/Web/CSS',
      providerName: 'MDN Web Docs',
    },
  },
  {
    topicId: 'web-javascript',
    video: {
      videoId: 'sscX432bMZo',
      title: 'JavaScript Complete Course in Hindi (Chai aur Code)',
      description: 'Deep dive into JS closures, DOM events, Promises, async/await, and Fetch API workflows.',
      language: 'hi',
    },
    note: {
      title: 'Modern ES6+ & Async JavaScript Notes',
      description: 'Practical guide to array methods, destructuring, Promises, and error-safe fetch calls.',
      content:
        '# Async JavaScript & Fetch\n\n- Prefer `const` by default and `let` only when reassignment is required\n- Wrap `await fetch(...)` in `try { ... } catch` AND check `if (!response.ok)` because `fetch` does not reject on HTTP 4xx/5xx\n- Clean up listeners and use `AbortController` to cancel stale in-flight requests.',
    },
    link: {
      title: 'MDN JavaScript Guide',
      description: 'Authoritative guide to modern JavaScript language features and asynchronous patterns.',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
      providerName: 'MDN Web Docs',
    },
  },
  {
    topicId: 'react-fundamentals',
    video: {
      videoId: 'FxgM9k1rg0Q',
      title: 'Complete React JS Course with Projects in Hindi (Chai aur Code)',
      description: 'Learn React components, props, hooks, state updates, routing, and real UI architecture.',
      language: 'hi',
    },
    note: {
      title: 'React Component & Hooks Guidelines',
      description: 'Key mental models for state ownership, useEffect cleanup, and accessible loading/error UI.',
      content:
        '# React Fundamentals\n\n- Derive computed values directly during render instead of storing redundant state\n- Keep `useEffect` strictly for external synchronization (subscriptions, timers, fetches with cleanup)\n- Always render distinct loading, empty, error-retry, and success states for data-fetching screens.',
    },
    link: {
      title: 'Official React Documentation',
      description: 'Interactive guides on thinking in React, managing state, and effects.',
      url: 'https://react.dev/learn',
      providerName: 'React Docs',
    },
  },
  {
    topicId: 'express-rest',
    video: {
      videoId: 'N2-FyBBxOZA',
      title: 'Node.js & Express REST API Basics in Hindi (Piyush Garg)',
      description: 'Set up clean Express routers, JSON middleware, validation layers, and error handling.',
      language: 'hi',
    },
    note: {
      title: 'Express Middleware & Error Handler Architecture',
      description: 'Clean separation between routes, controllers, services, and centralized error middleware.',
      content:
        '# Express Architecture\n\n1. **Routes**: bind endpoints and attach auth/validation/rate-limit middleware\n2. **Services**: encapsulate business rules and invariants\n3. **Error Middleware**: catch thrown `AppError` instances and return consistent `{ error: { code, message } }` JSON without leaking stack traces.',
    },
    link: {
      title: 'Express.js Official Routing Guide',
      description: 'Official documentation covering Express routing, middleware pipelines, and error handling.',
      url: 'https://expressjs.com/en/guide/routing.html',
      providerName: 'Express.js Docs',
    },
  },
  {
    topicId: 'mongodb-crud',
    video: {
      videoId: 'oSIv-E60NiU',
      title: 'MongoDB Tutorial for Beginners in Hindi (CodeWithHarry)',
      description: 'Understand collections, documents, CRUD queries, indexes, and schema modeling in MongoDB.',
      language: 'hi',
    },
    note: {
      title: 'MongoDB Modeling, Schema Validation & Indexes',
      description: 'Guidelines for embedding vs referencing, `$jsonSchema` validation, and unique indexes.',
      content:
        '# MongoDB Data Modeling\n\n- Reference large unbounded arrays (like enrollments or user progress) in separate collections instead of unbounded embedded arrays\n- Enforce uniqueness at the database layer with unique indexes (`createIndex({ email: 1 }, { unique: true })`)\n- Protect writes with collection `$jsonSchema` validators and explicit projections.',
    },
    link: {
      title: 'MongoDB Official CRUD Manual',
      description: 'Complete manual for inserting, querying, updating, validating, and indexing documents.',
      url: 'https://www.mongodb.com/docs/manual/crud/',
      providerName: 'MongoDB Manual',
    },
  },
  {
    topicId: 'web-auth-basics',
    video: {
      videoId: 'mGrVmEex6_g',
      title: 'Authentication & Security in Node.js in Hindi (Piyush Garg)',
      description: 'Learn cookie sessions, token verification, middleware protection, and secure password practices.',
      language: 'hi',
    },
    note: {
      title: 'Session Security, RBAC & CSRF Checklist',
      description: 'Core web application auth defenses every full-stack developer should verify.',
      content:
        '# Web Authentication Checklist\n\n- Hash passwords with memory-hard algorithms (`argon2id`), never plain hashes\n- Store session tokens in `HttpOnly`, `SameSite`, `Secure` (production) cookies\n- Enforce **RBAC** (`requireRole`) server-side on every protected endpoint\n- Protect state-changing cookie requests with **CSRF tokens** and strict origin validation.',
    },
    link: {
      title: 'OWASP Authentication Cheat Sheet',
      description: 'Industry-standard guidance on secure password storage, sessions, and lockout policies.',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html',
      providerName: 'OWASP Foundation',
    },
  },
  {
    topicId: 'full-stack-project',
    video: {
      videoId: 'fFHyqhmnVfs',
      title: 'Connecting React Frontend & Node Backend in Hindi (Chai aur Code)',
      description: 'Bridge frontend Vite/React apps cleanly with backend Express APIs, proxies, and CORS settings.',
      language: 'hi',
    },
    note: {
      title: 'Full-Stack Integration & Pre-Demo Checklist',
      description: 'Steps to connect UI, API, database indexes, environment variables, and smoke tests.',
      content:
        '# Capstone Integration Checklist\n\n- Keep API secrets exclusively on the backend (`server/.env`) and validate CORS/proxy rules\n- Verify unauthenticated, student, and admin authorization paths with end-to-end tests\n- Run `npm test` and `vite build` cleanly before demonstrating the integrated application.',
    },
    link: {
      title: 'Node.js Official Learning Guide',
      description: 'Structured Node.js guides for production server configuration and testing.',
      url: 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs',
      providerName: 'Node.js Docs',
    },
  },
  {
    topicId: 'llm-fundamentals',
    video: {
      videoId: '8fX3rOjTloc',
      title: 'Large Language Models (LLMs) Explained in Hindi (CampusX)',
      description: 'Clear conceptual journey from tokens and transformers to modern instruction-tuned LLMs.',
      language: 'hi',
    },
    note: {
      title: 'Tokens, Context Windows & Sampling Controls',
      description: 'Core mental model of how LLMs generate text and what temperature/top-p control.',
      content:
        '# LLM Fundamentals\n\n- LLMs operate on **subword tokens**, not characters; context limits govern prompt + response size\n- **Temperature** near `0.0–0.2` produces deterministic, factual outputs; higher values add diversity\n- LLMs can hallucinate plausible facts when ungrounded — verify critical outputs against retrieved sources.',
    },
    link: {
      title: 'Hugging Face LLM Course — Chapter 1',
      description: 'Open-access foundational walkthrough of Transformer architectures and language models.',
      url: 'https://huggingface.co/learn/llm-course/chapter1/1',
      providerName: 'Hugging Face',
    },
  },
  {
    topicId: 'llm-prompting',
    video: {
      videoId: 't2bSApmPzU4',
      title: 'Prompt Engineering & LLM APIs with LangChain (Krish Naik)',
      description: 'Practical patterns for structured system prompts, templates, and programmatic LLM calls.',
      language: 'en',
    },
    note: {
      title: 'Structured Prompting & Function Calling Patterns',
      description: 'Design reliable JSON-output prompts and safe tool-calling interfaces.',
      content:
        '# Prompting & Tool Calling\n\n- Separate **system instructions**, **few-shot examples**, and **untrusted user data** clearly\n- Enforce JSON schema / structured output parsing on responses rather than fragile string splitting\n- Validate tool arguments on the server before executing external API calls or database queries.',
    },
    link: {
      title: 'Gemini API Prompting Strategies',
      description: 'Official best practices for system instructions, structured output, and few-shot prompting.',
      url: 'https://ai.google.dev/gemini-api/docs/prompting-strategies',
      providerName: 'Google AI Docs',
    },
  },
  {
    topicId: 'semantic-retrieval',
    video: {
      videoId: 'o126p1QN_RI',
      title: 'Embeddings, Vector Databases & Retrieval Crash Course (Krish Naik)',
      description: 'Hands-on explanation of dense vector embeddings, cosine similarity, and retrieval indexes.',
      language: 'en',
    },
    note: {
      title: 'Vector Embeddings & Similarity Search Basics',
      description: 'Compare lexical BM25 vs dense vector retrieval and cosine similarity.',
      content:
        '# Embeddings & Semantic Retrieval\n\n- An **embedding model** maps sentences into dense vectors so semantically similar texts sit close together\n- **Cosine similarity** measures vector angle (`-1` to `1`), independent of vector magnitude\n- Hybrid retrieval (keyword + vector search) improves precision on exact identifiers alongside conceptual queries.',
    },
    link: {
      title: 'Chroma Vector Database Documentation',
      description: 'Introduction to collections, embedding functions, and similarity querying.',
      url: 'https://docs.trychroma.com/docs/overview/introduction',
      providerName: 'Chroma Docs',
    },
  },
  {
    topicId: 'rag-basics',
    video: {
      videoId: 'nlz9j-r0U9U',
      title: 'RAG & LangChain Foundations in Hindi (CampusX)',
      description: 'Step-by-step breakdown of document loading, chunking, context injection, and RAG pipelines.',
      language: 'hi',
    },
    note: {
      title: 'Chunking, Overlap & Grounded Citation Design',
      description: 'Practical tradeoffs when sizing chunks and returning cited answers in RAG apps.',
      content:
        '# RAG Pipeline Architecture\n\n1. **Ingest & Clean**: strip navigation boilerplate before indexing\n2. **Chunk with Overlap**: e.g. 400–800 tokens with 10–15% overlap preserves boundary context\n3. **Retrieve & Ground**: attach chunk metadata (`source`, `page`) so the model cites verified passages or refuses when missing.',
    },
    link: {
      title: 'LangChain Official RAG Tutorial',
      description: 'End-to-end guide to indexing documents, retrieving top-k chunks, and generating grounded answers.',
      url: 'https://python.langchain.com/docs/tutorials/rag/',
      providerName: 'LangChain Docs',
    },
  },
  {
    topicId: 'llm-evaluation',
    video: {
      videoId: 'NebOSOTp-zA',
      title: 'RAG & LLM Evaluation Crash Course (Krish Naik)',
      description: 'Learn faithfulness metrics, context recall/precision, and systematic LLM quality evaluation.',
      language: 'en',
    },
    note: {
      title: 'RAG Evaluation Metrics & Guardrails Summary',
      description: 'Measure retrieval recall, answer faithfulness, and mitigate prompt injection risks.',
      content:
        '# Evaluation & Safety Guardrails\n\n- Track **Context Recall**, **Faithfulness** (groundedness against retrieved chunks), and **Answer Relevance**\n- Build a golden evaluation set (`20–50` representative questions) and re-run after prompt or chunking changes\n- Treat retrieved text as untrusted input: enforce strict output validation and never run raw LLM-generated code blindly.',
    },
    link: {
      title: 'Hugging Face Evaluate Documentation',
      description: 'Guide to reproducible NLP and language model evaluation metrics.',
      url: 'https://huggingface.co/docs/evaluate/index',
      providerName: 'Hugging Face Docs',
    },
  },
  {
    topicId: 'rag-project',
    video: {
      videoId: 'hH4WkgILUD4',
      title: 'End-to-End Multi-PDF RAG Application (Krish Naik)',
      description: 'Assemble document indexing, multi-file semantic search, and an evaluated AI Q&A assistant.',
      language: 'en',
    },
    note: {
      title: 'Applied RAG Assistant Build Checklist',
      description: 'Architecture checklist for launching a portfolio-grade RAG assistant.',
      content:
        '# Applied RAG Project Steps\n\n- Version your chunking strategy, embedding model, and prompt template together\n- Log retrieval scores, latency, and citation snippets per query for debugging\n- Include fallback behavior when retrieval similarity falls below threshold ("Not found in provided sources").',
    },
    link: {
      title: 'LlamaIndex Official Documentation',
      description: 'Frameworks and patterns for connecting custom data sources to LLMs cleanly.',
      url: 'https://docs.llamaindex.ai/en/stable/',
      providerName: 'LlamaIndex Docs',
    },
  },
  {
    topicId: 'linux-shell-basics',
    video: {
      videoId: '29eDuMjsEF8',
      title: 'Complete Linux & Shell Scripting Course (Abhishek Veeramalla)',
      description: 'Master Linux filesystems, permissions, processes, systemd, networking checks, and Bash scripting.',
      language: 'en',
    },
    note: {
      title: 'Essential Linux Permissions & Process Commands',
      description: 'Quick cheat-sheet for chmod, systemd, ps/ss/df, and safe bash headers.',
      content:
        '# Linux CLI & Bash Essentials\n\n- Permissions: `chmod 600` for secrets/keys, `chmod 755` for executable directories/scripts\n- Inspection: `ps aux`, `ss -tulpn`, `df -h`, `journalctl -u <service> -n 100`\n- Start production bash scripts with `#!/usr/bin/env bash` and `set -euo pipefail`.',
    },
    link: {
      title: 'GNU Bash Reference Manual',
      description: 'Official reference for shell syntax, variables, pipelines, and conditionals.',
      url: 'https://www.gnu.org/software/bash/manual/bash.html',
      providerName: 'GNU Manual',
    },
  },
  {
    topicId: 'deployment-networking',
    video: {
      videoId: 'NTOcdjMs8E4',
      title: 'NGINX Reverse Proxy, SSL & Networking in Hindi (M Prashant)',
      description: 'Configure reverse proxies, TLS certificates, domain routing, and port forwarding on Linux servers.',
      language: 'hi',
    },
    note: {
      title: 'DNS, TLS Termination & Reverse Proxy Basics',
      description: 'Understand how requests travel from browser DNS lookup through Nginx to Node/Python apps.',
      content:
        '# Reverse Proxy & Networking\n\n- **DNS**: A/AAAA records map domains to IP addresses; CNAME aliases one domain to another\n- **Reverse Proxy**: Nginx listens on ports `80/443`, terminates TLS HTTPS, and forwards traffic cleanly to localhost services (`127.0.0.1:5001`)\n- Keep internal database and runtime ports bound to `127.0.0.1` or private subnets, never open publicly.',
    },
    link: {
      title: 'NGINX Beginner Guide',
      description: 'Official guide to configuring server blocks, static serving, and proxy_pass.',
      url: 'https://nginx.org/en/docs/beginners_guide.html',
      providerName: 'NGINX Docs',
    },
  },
  {
    topicId: 'ci-pipelines',
    video: {
      videoId: 'Ke_Wr5zPE0A',
      title: 'CI/CD Pipeline Implementation Tutorial (Abhishek Veeramalla)',
      description: 'Build automated test, lint, security check, and container release workflows.',
      language: 'en',
    },
    note: {
      title: 'CI/CD Pipeline Stages & Secret Hygiene',
      description: 'Recommended pull-request verification gates and deployment safeguards.',
      content:
        '# CI/CD Stages\n\n1. **Install & Cache**: clean reproducible install (`npm ci`)\n2. **Static Checks & Build**: linter + production bundle compile\n3. **Automated Tests**: fail fast on unit/integration regressions\n4. **Secrets**: store deploy tokens in CI encrypted secrets — never hardcode in `.github/workflows/*.yml`.',
    },
    link: {
      title: 'GitHub Actions Documentation',
      description: 'Official guides for declarative CI/CD workflows, runners, and encrypted secrets.',
      url: 'https://docs.github.com/en/actions',
      providerName: 'GitHub Docs',
    },
  },
  {
    topicId: 'container-deployment',
    video: {
      videoId: 'HGu9sgoHaJ0',
      title: 'Container Deployment & IaC DevOps Walkthrough (Abhishek Veeramalla)',
      description: 'Deploy multi-service containerized apps reproducibly with registries and declarative config.',
      language: 'en',
    },
    note: {
      title: 'Container Production & Intro IaC Notes',
      description: 'Health checks, immutable image tags, environment injection, and declarative infrastructure.',
      content:
        '# Production Containers & IaC\n\n- Pin base images and app tags (`sha-<commit>`) rather than deploying mutable `:latest` blindly\n- Add HTTP `/healthz` probes and non-root container users (`USER node`)\n- **Infrastructure as Code (IaC)** stores servers, networks, and rules in versioned files rather than manual console clicks.',
    },
    link: {
      title: 'Docker Compose Documentation',
      description: 'Official reference for declarative multi-container networks, volumes, and health checks.',
      url: 'https://docs.docker.com/compose/',
      providerName: 'Docker Docs',
    },
  },
  {
    topicId: 'observability-basics',
    video: {
      videoId: 'OfoQMJJSnUs',
      title: 'Metrics, Monitoring & Prometheus Basics (Abhishek Veeramalla)',
      description: 'Track application health, resource metrics, and actionable alerting thresholds.',
      language: 'en',
    },
    note: {
      title: 'Three Pillars: Logs, Metrics & Alerts',
      description: 'Practical debugging guide using structured JSON logs and golden signals.',
      content:
        '# Observability Golden Signals\n\n- **Latency**, **Traffic**, **Errors (5xx)**, and **Saturation** (CPU/Memory/DB connections)\n- Emit structured JSON logs with request correlation IDs, stripping passwords/cookies/tokens\n- Alert on sustained error-rate or health-check failures that require human action.',
    },
    link: {
      title: 'Prometheus Official Overview',
      description: 'Core architecture of time-series metrics collection and alerting rules.',
      url: 'https://prometheus.io/docs/introduction/overview/',
      providerName: 'Prometheus Docs',
    },
  },
  {
    topicId: 'devops-project',
    video: {
      videoId: '-AAcMNncCa4',
      title: 'End-to-End Full-Stack DevOps Project (Abhishek Veeramalla)',
      description: 'Combine Docker packaging, automated CI checks, reverse-proxy routing, and live monitoring.',
      language: 'en',
    },
    note: {
      title: 'DevOps Deployment Project Checklist',
      description: 'End-to-end delivery validation before handing off a production service.',
      content:
        '# Capstone DevOps Checklist\n\n- Automated CI pipeline running tests and security audits on every PR\n- Multi-stage Docker builds + HTTPS reverse proxy routing\n- Verified container health check, log inspection, and zero committed credentials.',
    },
    link: {
      title: 'Kubernetes Official Basics Tutorial',
      description: 'Interactive overview of pods, deployments, services, and self-healing workloads.',
      url: 'https://kubernetes.io/docs/tutorials/kubernetes-basics/',
      providerName: 'Kubernetes Docs',
    },
  },
  {
    topicId: 'spreadsheet-analysis',
    video: {
      videoId: 'SA_SDo-cqpg',
      title: 'Excel & Spreadsheet Data Analysis Course in Hindi (WsCube Tech)',
      description: 'Clean messy sheets, write lookup/SUMIFS formulas, and build executive Pivot Tables.',
      language: 'hi',
    },
    note: {
      title: 'Spreadsheet Formulas & Pivot Table Guide',
      description: 'Must-know lookup, aggregation, and data-hygiene functions for analysts.',
      content:
        '# Spreadsheet Toolkit\n\n- **Clean**: `TRIM()`, `CLEAN()`, `TEXTSPLIT()`, Remove Duplicates\n- **Lookup**: `XLOOKUP()` or `INDEX/MATCH` beats fragile column-count `VLOOKUP`\n- **Summarize**: `SUMIFS()`, `COUNTIFS()`, and **Pivot Tables** slice KPIs quickly by region, month, and category.',
    },
    link: {
      title: 'Google Sheets Functions & Pivot Help',
      description: 'Reference guides for spreadsheets, lookup formulas, conditional formatting, and charts.',
      url: 'https://support.google.com/docs/topic/9054603',
      providerName: 'Google Workspace Support',
    },
  },
  {
    topicId: 'data-cleaning-pandas',
    video: {
      videoId: 'zCDVUyq8lkw',
      title: 'Pandas Data Analysis & Cleaning in Hindi (CampusX)',
      description: 'Work fluently with Series and DataFrames, missing values, filtering, merges, and groupby.',
      language: 'hi',
    },
    note: {
      title: 'Pandas Data Cleaning & GroupBy Idioms',
      description: 'Repeatable patterns for inspecting nulls, parsing dates, and aggregating tables.',
      content:
        '# Pandas Essentials\n\n- Inspect first with `df.info()`, `df.isna().sum()`, and `df.duplicated().sum()`\n- Parse timestamps via `pd.to_datetime(df["date"], errors="coerce")`\n- Summarize metrics cleanly with `df.groupby("segment").agg(revenue=("amount", "sum"), orders=("id", "count"))`.',
    },
    link: {
      title: 'Pandas 10-Minute Official User Guide',
      description: 'Official introduction to DataFrames, indexing, missing data, and merging.',
      url: 'https://pandas.pydata.org/docs/user_guide/10min.html',
      providerName: 'Pandas Docs',
    },
  },
  {
    topicId: 'descriptive-statistics',
    video: {
      videoId: 'y1y1ATTMpaw',
      title: 'Statistics & Probability for Data Science (Krish Naik)',
      description: 'Understand distributions, mean vs median, variance, percentiles, correlation, and sampling.',
      language: 'en',
    },
    note: {
      title: 'Descriptive Statistics & Outlier Guardrails',
      description: 'When to report median/IQR instead of mean, and spotting correlation traps.',
      content:
        '# Statistics Cheat Sheet\n\n- **Skewed metrics** (income, order totals): report **median** and **IQR (P25–P75)** rather than mean alone\n- Spread: **Standard deviation** measures average distance from mean\n- Never infer **causation** from correlation without controlling confounders or running a proper A/B test.',
    },
    link: {
      title: 'NumPy Beginners Statistics & Arrays Guide',
      description: 'Official guide to vectorized numerical calculations, percentiles, and distributions.',
      url: 'https://numpy.org/doc/stable/user/absolute_beginners.html',
      providerName: 'NumPy Docs',
    },
  },
  {
    topicId: 'data-visualization',
    video: {
      videoId: 'L2dvMzLlAqQ',
      title: 'Power BI Dashboard Design in Hindi (WsCube Tech)',
      description: 'Connect datasets, design star-schema relationships, and craft interactive Power BI dashboards.',
      language: 'hi',
    },
    note: {
      title: 'Chart Selection & KPI Storytelling Principles',
      description: 'Match the right visual to trends, comparisons, distributions, and executive dashboards.',
      content:
        '# Chart Selection Guide\n\n- **Trends over time**: Line chart\n- **Category comparison**: Horizontal bar chart (readable labels, zero baseline)\n- **Distribution**: Histogram or box plot\n- Avoid cluttered 3D charts or pie charts with more than 4–5 slices.',
    },
    link: {
      title: 'Microsoft Power BI Overview',
      description: 'Official learning path covering Power Query, semantic models, DAX basics, and visuals.',
      url: 'https://learn.microsoft.com/en-us/power-bi/fundamentals/power-bi-overview',
      providerName: 'Microsoft Learn',
    },
  },
  {
    topicId: 'data-analysis-project',
    video: {
      videoId: 'tTtI2arH214',
      title: 'End-to-End Data Analytics Portfolio Project in Hindi (Rishabh Mishra)',
      description: 'Walk through cleaning raw business data with Python/SQL and delivering executive KPI insights.',
      language: 'hi',
    },
    note: {
      title: 'Analytics Case Study Structure',
      description: 'How to frame business questions, data caveats, SQL/Pandas findings, and recommendations.',
      content:
        '# Case Study Structure\n\n1. **Business Question & KPI Definition** (e.g., repeat-purchase rate)\n2. **Data Cleaning Log** (missing values, duplicates removed, date window)\n3. **Findings & Visuals** — concrete numbers backed by SQL/Pandas queries\n4. **Actionable Recommendation** with quantified impact.',
    },
    link: {
      title: 'SQLite Official Documentation',
      description: 'Lightweight local SQL documentation for reproducible portfolio analysis workflows.',
      url: 'https://sqlite.org/docs.html',
      providerName: 'SQLite Docs',
    },
  },
];

export const DEMO_INTERVIEW_ITEMS = [
  // Full-Stack Developer (3 MCQ + 2 Q&A)
  {
    careerSlug: 'full-stack-developer',
    kind: 'mcq',
    sortOrder: 1,
    question: 'Which HTTP status code is most appropriate when creating a new resource succeeds via a POST API endpoint?',
    options: ['200 No Content', '201 Created', '304 Not Modified', '409 Conflict'],
    correctOptionIndex: 1,
    explanation: '201 Created specifically signals that a POST request succeeded and created a new server resource.',
  },
  {
    careerSlug: 'full-stack-developer',
    kind: 'mcq',
    sortOrder: 2,
    question: 'In React, what happens if fetch returns an HTTP 404 or 500 response inside an async try/catch block?',
    options: [
      'fetch automatically throws a TypeError caught by catch',
      'fetch resolves with response.ok === false, so your code must check response.ok explicitly',
      'React catches it inside ErrorBoundary automatically',
      'Browser retries the request three times before rejecting',
    ],
    correctOptionIndex: 1,
    explanation: 'fetch only rejects on network failures or aborts; HTTP error status codes resolve with response.ok set to false.',
  },
  {
    careerSlug: 'full-stack-developer',
    kind: 'mcq',
    sortOrder: 3,
    question: 'Why should authenticated session tokens be stored in HttpOnly cookies rather than localStorage?',
    options: [
      'localStorage is cleared on every page reload',
      'HttpOnly cookies cannot be read by injected JavaScript via XSS attacks',
      'Cookies bypass all TLS encryption checks',
      'localStorage cannot store strings longer than 100 bytes',
    ],
    correctOptionIndex: 1,
    explanation: 'HttpOnly hides session cookies from document.cookie, protecting session credentials from XSS token exfiltration.',
  },
  {
    careerSlug: 'full-stack-developer',
    kind: 'qa',
    sortOrder: 4,
    question: 'How does CSRF protection work when your API authenticates requests using HttpOnly cookies?',
    answer:
      'Because browsers attach cookies automatically on cross-origin requests, pair SameSite cookies with a CSRF token stored separately or submitted via a custom request header (such as X-CSRF-Token) verified server-side on state-changing routes (POST, PATCH, DELETE).',
    explanation: 'Cross-site scripts cannot read custom anti-CSRF secrets across origins under CORS protections.',
  },
  {
    careerSlug: 'full-stack-developer',
    kind: 'qa',
    sortOrder: 5,
    question: 'When should you normalize data into separate MongoDB collections versus embedding subdocuments?',
    answer:
      'Embed small, bounded data that is always read and updated together with the parent document. Normalize into separate collections with indexed foreign IDs when records grow unboundedly (such as progress logs or comments) or need independent queries and atomic constraints.',
    explanation: 'Bounded embedding keeps reads single-query while separate collections prevent 16MB document limits and write contention.',
  },

  // GenAI / LLM Engineer (3 MCQ + 2 Q&A)
  {
    careerSlug: 'genai-llm-engineer',
    kind: 'mcq',
    sortOrder: 1,
    question: 'What primary problem does Retrieval-Augmented Generation (RAG) solve compared to standalone prompting?',
    options: [
      'It compiles Python into GPU machine code',
      'It grounds LLM responses in up-to-date or private external documents without retraining weights',
      'It removes all tokenization limits permanently',
      'It guarantees zero latency regardless of document count',
    ],
    correctOptionIndex: 1,
    explanation: 'RAG retrieves relevant passages from external indexes at query time so the model answers from current, verifiable context.',
  },
  {
    careerSlug: 'genai-llm-engineer',
    kind: 'mcq',
    sortOrder: 2,
    question: 'When querying a vector store for technical Q&A, what setting helps make model extraction responses more deterministic?',
    options: [
      'Setting temperature close to 0 (e.g., 0.0 to 0.2)',
      'Setting temperature to 1.8',
      'Doubling chunk size without overlap',
      'Disabling system prompts completely',
    ],
    correctOptionIndex: 0,
    explanation: 'Lower sampling temperature concentrates probability on the highest-likelihood grounded tokens.',
  },
  {
    careerSlug: 'genai-llm-engineer',
    kind: 'mcq',
    sortOrder: 3,
    question: 'What does a "faithfulness" metric measure in a RAG evaluation suite?',
    options: [
      'Whether the generated claims are supported strictly by the retrieved context passages',
      'Total USD cost per 1,000 embeddings',
      'Number of HTML tags returned in markdown',
      'The size of the vector database on disk',
    ],
    correctOptionIndex: 0,
    explanation: 'Faithfulness checks whether the model stayed grounded in retrieved evidence rather than inventing unsupported claims.',
  },
  {
    careerSlug: 'genai-llm-engineer',
    kind: 'qa',
    sortOrder: 4,
    question: 'Why do RAG chunkers include overlap (such as 10–15% shared tokens) between adjacent text chunks?',
    answer:
      'Fixed-size splits can cut definitions, tables, or sentence pronouns in half. Adding overlap keeps cross-boundary sentences intact inside at least one chunk so semantic embeddings retain full meaning.',
    explanation: 'Chunk overlap trades modest index growth for higher retrieval recall near paragraph boundaries.',
  },
  {
    careerSlug: 'genai-llm-engineer',
    kind: 'qa',
    sortOrder: 5,
    question: 'How do you mitigate prompt injection when building a tool-calling assistant over user-uploaded documents?',
    answer:
      'Treat retrieved documents strictly as untrusted data wrapped in clear delimiters, restrict tool execution with least-privilege allowlists, validate tool arguments with strict JSON schemas server-side, and confirm destructive actions explicitly.',
    explanation: 'Instruction-data separation plus server-side validation ensures injected text cannot trigger unauthorized tools.',
  },

  // DevOps Engineer (3 MCQ + 2 Q&A)
  {
    careerSlug: 'devops-engineer',
    kind: 'mcq',
    sortOrder: 1,
    question: 'What is the purpose of a reverse proxy such as NGINX in front of a containerized web backend?',
    options: [
      'It compiles React JSX inside MongoDB',
      'It terminates HTTPS/TLS, routes requests safely by path or host, and hides internal backend ports',
      'It replaces Git version control during builds',
      'It disables firewall rules automatically',
    ],
    correctOptionIndex: 1,
    explanation: 'Reverse proxies centralize TLS certificates, buffering, and routing while keeping app services bound internally.',
  },
  {
    careerSlug: 'devops-engineer',
    kind: 'mcq',
    sortOrder: 2,
    question: 'Which command checks active TCP/UDP listening sockets and their owning processes on Linux?',
    options: ['df -h', 'ss -tulpn', 'chmod 644', 'tail -n 10'],
    correctOptionIndex: 1,
    explanation: 'ss -tulpn lists listening TCP (-t) and UDP (-u) sockets with numeric ports (-n) and process info (-p).',
  },
  {
    careerSlug: 'devops-engineer',
    kind: 'mcq',
    sortOrder: 3,
    question: 'Why are Docker image releases tagged with commit SHAs or semantic versions rather than mutable :latest tags?',
    options: [
      'Immutable tags guarantee reproducible deployments and rapid exact rollbacks',
      'Docker refuses to run any image without a SHA tag',
      ':latest tags automatically disable TLS',
      'Commit SHAs compress images by 90%',
    ],
    correctOptionIndex: 0,
    explanation: 'Immutable tags ensure staging and production run the exact tested build artifact and enable reliable rollbacks.',
  },
  {
    careerSlug: 'devops-engineer',
    kind: 'qa',
    sortOrder: 4,
    question: 'Explain the benefit of multi-stage Dockerfiles for Node.js or Go applications.',
    answer:
      'Multi-stage Dockerfiles use a build stage with compilers and dev dependencies to produce compiled assets or production artifacts, then copy only the minimal runtime files into a lightweight final image—reducing image size, build cache churn, and attack surface.',
    explanation: 'Excluding build toolchains and dev packages produces smaller, faster, and safer production containers.',
  },
  {
    careerSlug: 'devops-engineer',
    kind: 'qa',
    sortOrder: 5,
    question: 'What are the four golden signals of observability and why should logs exclude secrets?',
    answer:
      'The four golden signals are Latency, Traffic, Errors, and Saturation. Structured logs must redact passwords, API keys, and session cookies so centralized log systems or bug reports never expose credentials.',
    explanation: 'Golden signals pinpoint user-facing degradation fast while secret redaction prevents credential leaks.',
  },

  // Data Analyst (3 MCQ + 2 Q&A)
  {
    careerSlug: 'data-analyst',
    kind: 'mcq',
    sortOrder: 1,
    question: 'In SQL, what is the difference between WHERE and HAVING?',
    options: [
      'WHERE filters individual rows before grouping; HAVING filters aggregated groups after GROUP BY',
      'HAVING executes before FROM',
      'WHERE only works on numeric columns',
      'They are identical aliases in standard SQL',
    ],
    correctOptionIndex: 0,
    explanation: 'Row-level predicates belong in WHERE; predicates referencing aggregate functions like SUM or COUNT belong in HAVING.',
  },
  {
    careerSlug: 'data-analyst',
    kind: 'mcq',
    sortOrder: 2,
    question: 'Why is the median often preferred over the mean when summarizing customer order values or salaries?',
    options: [
      'Median runs faster in Excel',
      'Median resists distortion from extreme high or low outliers in skewed distributions',
      'Mean cannot handle decimals',
      'Median always equals standard deviation',
    ],
    correctOptionIndex: 1,
    explanation: 'Right-skewed metrics pull the arithmetic mean upward, whereas median reflects the typical middle observation.',
  },
  {
    careerSlug: 'data-analyst',
    kind: 'mcq',
    sortOrder: 3,
    question: 'Which Pandas pattern removes rows with missing email values without mutating unrelated columns unexpectedly?',
    options: [
      'df.dropna(subset=["email"])',
      'df.fillna(0)',
      'df.sort_values("email")',
      'df.describe()',
    ],
    correctOptionIndex: 0,
    explanation: 'Passing subset=["email"] drops only rows missing the required email column.',
  },
  {
    careerSlug: 'data-analyst',
    kind: 'qa',
    sortOrder: 4,
    question: 'How would you investigate a sudden 20% drop in weekly conversion rate in an e-commerce dataset?',
    answer:
      'First verify data pipeline completeness (missing events, duplicate filters, or timezone changes). Next segment conversion by device, traffic channel, geography, and checkout step using SQL/Pandas to isolate where the drop occurred before comparing against recent site releases.',
    explanation: 'Rule out instrumentation bugs first, then slice funnels across dimensions to locate the root driver.',
  },
  {
    careerSlug: 'data-analyst',
    kind: 'qa',
    sortOrder: 5,
    question: 'Explain LEFT JOIN vs INNER JOIN with a practical analytics example.',
    answer:
      'An INNER JOIN between customers and orders returns only customers who placed at least one order. A LEFT JOIN from customers to orders keeps all customers, showing NULL order totals for zero-order signups so activation and zero-purchase rates remain accurate.',
    explanation: 'Using INNER JOIN carelessly hides non-converting records and biases denominator counts.',
  },
];
