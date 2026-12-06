# SkillSync

Career-oriented IT learning platform for college students and beginners (5th-semester MERN summer training project).

## Documentation

Project specifications, architecture, rules, design system, and phase tracking live in `SkillSync-documentation/`:
- `PRD.md`
- `architecture.md`
- `desgin.md`
- `rules.md`
- `phase.md`
- `memory.md`

## Supported Runtime

- **Target / Pinned Node.js:** `24.23.0` LTS (pinned in `.nvmrc` and `package.json` `engines`)
- **Verified Local Test Host Runtime:** `v24.11.1` (`npm 11.21.2`, MongoDB `8.2.4` via `/opt/homebrew/bin/mongod`)

## Repository Structure

- `client/` — React + Vite + React Router (declarative mode) frontend
- `server/` — Node.js + Express + official MongoDB Node.js driver backend (same-origin API on `/api/v1`)

## Local Setup & Commands

### Backend (`server/`)

1. Copy placeholders into an untracked local `server/.env` file (`cp server/.env.example server/.env`) and set `MONGODB_URI` (local default port is `5001` to avoid macOS ControlCenter on `5000`).
2. Install dependencies and run tests:

```bash
cd server
npm ci
npm test
npm run dev
```

3. Optional controlled CLI seeds & operator workflows (run explicitly only when provisioning or managing a database):

```bash
cd server
npm run seed:admin                                # Provision initial admin account via ADMIN_SEED_* env vars
npm run seed:curriculum                           # Seed 4 categories, 29 canonical topics, and 4 unpublished career shells
npm run seed:roadmaps                             # Seed v1 unreviewed draft roadmap DAGs (reviewedAt: null) after curriculum
npm run roadmap:review -- <careerSlug> <version>  # Explicitly validate and mark a roadmap draft reviewed (reviewedAt)
npm run roadmap:publish -- <careerSlug> <version> # Publish an eligible reviewed roadmap via careers.publishedRoadmapId
npm run roadmap:unpublish -- <careerSlug>         # Clear publishedRoadmapId manually (prevents automatic republication)
npm run resources:refresh-youtube                 # Bounded YouTube Data API v3 metadata refresh/expiration cleanup
npm run resources:cleanup-orphans                 # Bounded paginated Cloudinary `skillsync/<CLOUDINARY_ENV>/topics/` orphan cleanup after 1h grace window
```

Auth endpoints live under `/api/v1/auth` (`signup` `201`, `login` `200`, `logout` `204`, `me` `200`) with `HttpOnly` `SameSite=Lax` opaque session cookies, Argon2id hashing (`19 MiB`, `2` iterations, `1` parallelism, `15–128` char passwords), `Cache-Control: no-store`, CSRF `Origin`/`Referer` enforcement, and `requireRole` RBAC middleware.

Admin inventory, resource management, YouTube metadata, and Cloudinary file endpoints live under `/api/v1/admin` (`GET /categories`, `GET /careers`, `GET /topics`, `GET /topics/:topicId/resources`, `POST /topics/:topicId/resources` [JSON for video/note/link; multipart `file` for PDF/image], `PATCH /resources/:id` [optional `contentRevision` lock], `PUT /resources/:id/file` [multipart replacement requiring `contentRevision`], `DELETE /resources/:id` [optional `contentRevision` query/body lock], `POST /resources/:id/verify`, `POST /videos/metadata`) protected by `authenticateSession`, `requireRole('admin')`, CSRF origin validation, upload/preview rate limiters, a bounded global concurrent-upload limiter, and `Cache-Control: no-store`. Authorized binary retrieval runs through `GET /api/v1/resources/:id/file` (streaming via backend-signed Cloudinary `authenticated` URLs with `private, no-store` and `nosniff`, PDFs as `attachment`, images `inline`, fail-closed `404` for student-inaccessible items).

The protected admin web workspace lives under `/admin` (`Overview`), `/admin/categories` (read-only categories, career roadmap versions, and eligibility diagnostics without graph/publication controls), `/admin/topics` (searchable canonical topic reuse library), and `/admin/topics/:topicId` (5-type resource management workspace, YouTube preview, authenticated PDF/image previews & downloads, confirmation modals, and optimistic `409` conflict recovery).

**Pre-deployment integration & recurring maintenance requirements:**
- Before production deployment, verify live end-to-end integration against configured `YOUTUBE_API_KEY` and `CLOUDINARY_*` credentials in `server/.env` (with **Allow delivery of PDF and ZIP files** enabled in Cloudinary Security settings and a unique `CLOUDINARY_ENV` namespace per deployment/database), while keeping live credentials uncommitted.
- Schedule recurring background jobs in production for `npm run resources:refresh-youtube` (30-day YouTube metadata refresh/expiration cleanup) and `npm run resources:cleanup-orphans` (bounded, paginated Cloudinary orphan cleanup across `skillsync/<CLOUDINARY_ENV>/topics/`). Signature checks validate format boundaries and do not guarantee malware-free payloads.

Student career discovery, enrollment, roadmap, topic learning, and manual progress endpoints live under `/api/v1` (`GET /categories`, `GET /categories/:slug/careers`, `GET /careers/:slug`, `GET /careers/:slug/roadmap`, `GET /topics/:topicId` [with optional validated `?career=<slug>` context and deterministic eligible fallback], `GET /me/enrollments`, `PUT /me/enrollments/:careerId`, `DELETE /me/enrollments/:careerId`, `PUT /me/progress/:topicId`, `DELETE /me/progress/:topicId`), require authenticated `student` access (`Cache-Control: no-store`), and enforce fail-closed publication eligibility (`careers.publishedRoadmapId`, reviewed owned roadmap, DAG/capstone validation, valid required canonical topics, and verified/published/free resource coverage with `verifiedAt` and 30-day video metadata checks). Topic completion (`topicProgress`) synchronizes across all shared career paths (including shared-topic toggles when browsing unenrolled roadmaps/contexts), computes dynamic percentages (never 100% until all required topics are done), calculates deterministic `Continue Learning` targets, and survives unenrollment or temporary unavailability. The frontend `/roadmaps/:careerSlug` view provides a dependency-free CSS Grid + custom SVG connected-node roadmap graph, an accessible sequential `<ol>` list representation (`< 768px` mobile default and desktop toggle), collapsible `Before You Start` guidance, and a topic inspector linking directly to `/topics/:topicId?career=<slug>`. The `/topics/:topicId` canonical learning workspace renders career breadcrumbs, Back to Roadmap, previous/next topic navigation, shared-career context switching, completion controls respecting `canMutateProgress`, and the ordered eligible resource inventory foundation (`Continue Learning` on `/dashboard` opens the first incomplete required topic directly, while `Open Roadmap` / `Open Roadmap Overview` remain preserved separately).

### Frontend (`client/`)

```bash
cd client
npm ci
npm run dev
npm run build
```

In development, Vite proxies `/api` requests to `http://localhost:5001` (override via `VITE_API_PROXY_TARGET`).
