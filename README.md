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

3. Optional controlled admin CLI seed (only when provisioning an admin intentionally):

```bash
cd server
npm run seed:admin
```

Auth endpoints live under `/api/v1/auth` (`signup` `201`, `login` `200`, `logout` `204`, `me` `200`) with `HttpOnly` `SameSite=Lax` opaque session cookies, Argon2id hashing (`19 MiB`, `2` iterations, `1` parallelism, `15–128` char passwords), `Cache-Control: no-store`, CSRF `Origin`/`Referer` enforcement, and `requireRole` RBAC middleware.

### Frontend (`client/`)

```bash
cd client
npm ci
npm run dev
npm run build
```

In development, Vite proxies `/api` requests to `http://localhost:5001`.
