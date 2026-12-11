# SkillSync Free-Tier Hosting Guide (College Project)

Architecture:
- **Frontend:** Vercel Free/Hobby (`client/`)
- **Backend:** Render Free Web Service (`server/`)
- **Database:** MongoDB Atlas Free `M0`
- **Media Storage:** Existing Cloudinary Free account (`CLOUDINARY_ENV=development`)
- **Auth & Video:** Existing Firebase Google Sign-In + YouTube Data API v3

## 1. MongoDB Atlas Setup
1. Create a free `M0` cluster and a database user with `readWrite` permissions on the `skillsync` database.
2. Under **Network Access**, add **Render's documented regional outbound IP CIDR ranges** for your chosen Render region (Render Dashboard → Service → **Connect → Outbound**). Avoid permanent `0.0.0.0/0` where possible (only add your temporary local IP briefly when running the one-time transfer/seed CLI from your laptop, then remove your laptop IP afterward).
3. Copy the SRV URI and include your database name, e.g.:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/skillsync?retryWrites=true&w=majority`

## 2. Backend on Render Free (`server/`)
- **Root Directory:** `server`
- **Build Command:** `npm ci`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/v1/health`
- **Environment Variables:**
  - `NODE_ENV=production`
  - `NODE_VERSION=24.23.0`
  - `TRUST_PROXY=1` *(trusts strictly Render's ingress LB hop; prevents `X-Forwarded-For` spoofing and keeps `express-rate-limit` happy)*
  - `CLIENT_ORIGIN=https://skill-sync-iota-steel.vercel.app` *(exact Vercel production origin, no trailing slash)*
  - `MONGODB_URI=<your-atlas-srv-uri>`
  - `DB_CONNECT_TIMEOUT_MS=15000`
  - `SESSION_COOKIE_NAME=skillsync_session`
  - `CLOUDINARY_CLOUD_NAME=<existing>`
  - `CLOUDINARY_API_KEY=<existing>`
  - `CLOUDINARY_API_SECRET=<existing>`
  - `CLOUDINARY_ENV=development` *(required temporarily to preserve access to your 6 existing uploaded PDFs under `skillsync/development/topics/`)*
  - `YOUTUBE_API_KEY=<existing>`
  - `FIREBASE_PROJECT_ID=<existing>`
- Do **not** set `PORT` manually; Render injects `PORT` automatically.

## 3. Frontend on Vercel Free/Hobby (`client/`)
1. `client/vercel.json` is configured with `https://skillsync-yeh6.onrender.com` as the `/api/:path*` rewrite target for `https://skill-sync-iota-steel.vercel.app`.
2. Import the GitHub repo in Vercel with **Root Directory:** `client` (`Framework Preset: Vite`).
3. Add all 6 Vite environment variables in Vercel Project Settings (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`).
4. `client/vercel.json` handles:
   - Same-origin `/api/:path*` proxy rewrites to Render (preserving `HttpOnly; Secure; SameSite=Lax` cookies and strict `CLIENT_ORIGIN` CSRF checks)
   - SPA route fallback without capturing `/api/*` or missing static files
   - Required `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Referrer-Policy: strict-origin-when-cross-origin`, and narrow `Content-Security-Policy` for YouTube + Firebase Google Sign-In.

## 4. Firebase Console
- Open **Authentication → Settings → Authorized domains** and add `skill-sync-iota-steel.vercel.app`.
- Client Google popup uses `inMemoryPersistence` + immediate Firebase `signOut()` after ID token extraction so SkillSync's `HttpOnly` cookie stays the single source of session state.

## 5. Content-Only Transfer & Admin Creation (No PII Migrated)
From `server/` (with your laptop IP temporarily allowed in Atlas Network Access):
1. Preview without writing:
   `npm run db:transfer-content -- --dry-run --target "<ATLAS_URI>"`
2. Execute once counts match (`4` categories, `29` topics, `4` roadmaps, `4` careers, `87` resources w/ `6` PDFs, `20` interview items; `users`/`enrollments`/`topicProgress` excluded):
   `npm run db:transfer-content -- --execute --target "<ATLAS_URI>"`
3. Create your Atlas admin account separately when ready:
   `MONGODB_URI="<ATLAS_URI>" ADMIN_SEED_NAME="<Name>" ADMIN_SEED_EMAIL="<Email>" ADMIN_SEED_PASSWORD="<Password>" npm run seed:admin`
4. Remove your temporary laptop IP from Atlas Network Access afterward.

## 6. Manual Free-Tier Maintenance
- **YouTube Metadata (30-day TTL):** Run `MONGODB_URI="<ATLAS_URI>" npm run resources:refresh-youtube` from `server/` before demos so videos stay verified and visible.
- **Cloudinary Orphan Cleanup:** Disabled by default (`--confirm-shared-namespace` required) while local MongoDB and Atlas share `CLOUDINARY_ENV=development`. Do **not** run orphan cleanup against only one DB while both databases reference files in the same Cloudinary folder.
