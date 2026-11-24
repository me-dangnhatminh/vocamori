---
id: DOC-OPS-001
title: Lingora Operations, Local Development & Deployment Runbook
type: runbook
status: draft
owner: operations
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-ARCH-001
  - DOC-ARCH-002
  - DOC-STD-003
---

# `docs/operations/runbook.md` — Operations & Deployment Runbook

This runbook consolidates operational procedures from `README.md`, `package.json`, `scripts/*.mjs`, `apps/extension/scripts/package_extension.py`, `supabase/config.toml`, and `apps/web/vercel.json`.

---

## 1. Prerequisites (`Observed`)

- **Node.js**: `20.9+` (`README.md`)
- **Package Manager**: `pnpm@12.5.1` (`package.json` `packageManager` field)
- **Python**: `python3` (used by `apps/extension/scripts/package_extension.py`)
- **Docker**: Required for running the local Supabase stack (`scripts/start-local-supabase.mjs`)
- **Google Chrome**: Version `116+` (`apps/extension/wxt.config.ts` `minimum_chrome_version: "116"`)

---

## 2. Local Development Setup

### 2.1 Install Dependencies & Start Local Supabase
```sh
pnpm install --frozen-lockfile
pnpm supabase:start
```
- `pnpm supabase:start` executes `node scripts/start-local-supabase.mjs`:
  - Creates or inspects the Docker bridge network `lingora-supabase-local` bound strictly to `127.0.0.1` (`com.docker.network.bridge.host_binding_ipv4=127.0.0.1`).
  - Starts the local Supabase stack (`supabase/config.toml`):
    - API Port: `55321`
    - PostgreSQL 17 DB Port: `55322` (Shadow Port: `55320`)
    - Studio Port: `55323` (disabled by default)

### 2.2 Start the Next.js Web Application
```sh
pnpm dev:web
```
- Runs `node scripts/write-local-supabase-env.mjs && pnpm --filter @lingora/web dev`.
- `write-local-supabase-env.mjs` reads `pnpm exec supabase status --output json` and writes `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to `apps/web/.env.local` with file mode `0600`.
- Next.js starts on `http://localhost:3000`.

### 2.3 Build & Load the Chrome Extension Locally
```sh
pnpm build:ext
```
- Runs `wxt build -b chrome --mv3`, producing the unpacked extension in `apps/extension/.output/chrome-mv3/`.
- In Chrome:
  1. Open `chrome://extensions`.
  2. Enable **Developer mode**.
  3. Click **Load unpacked** and select `apps/extension/.output/chrome-mv3/`.

### 2.4 Cross-Surface Browser Smoke Test

With the local Supabase stack running, `apps/web/.env.local` generated and port 3000 free, run:

```sh
pnpm test:phase2a:browser
```

This opt-in test requires Node.js 22+, Docker and a headless Chrome/Chromium executable; set `CHROME_BIN` if it is not found automatically. It builds the Extension, starts an isolated Web server and Chrome profile, and creates and removes a disposable local account. It checks caption handoff and video switching, Deck selection in Studio and Popup, Inspector retry and keyboard dismissal, worker restart, Web word and sentence Undo after reload, sentence deletion after expiry, lexical identity during deletion, and Add Vocab auto-fill. External lookup is stubbed where needed; Deck and vocabulary operations use the local API. It rejects non-local Supabase configuration.

---

## 3. Database Migration & Upgrade Procedures (`Observed`)

### 3.1 Applying Migrations to a Fresh or Existing Database
Apply the five ordered migrations in `supabase/migrations/`:
1. `20261025000000_core_v1.sql`
2. `20261026000000_learning_center.sql`
3. `20261027000000_deck_management.sql`
4. `20261028000000_vocab_sync_and_crud.sql`
5. `20261030000000_vocab_mutation_revision.sql`

### 3.2 Repairing Legacy Migration History (`20261025000001` / `20261025000002`)
Per `README.md`:
- If upgrading a database that previously recorded legacy migration versions `20261025000001` or `20261025000002` in `supabase_migrations.schema_migrations`:
  1. Mark **only the applied legacy versions** as `reverted` using `supabase migration repair --status reverted <version>` before running `supabase db push`.
  2. `20261026000000_learning_center.sql` automatically renames legacy tables (`vocabulary` → `vocabs`, `saved_sentences` → `sentences`, `review_events` → `reviews`) and migrates data in place.
  3. **Warning**: Never run `pnpm supabase:reset` on a database containing user data you wish to keep (`supabase:reset` wipes all local data).

---

## 4. Packaging & Production Deployment (Vercel + Supabase)

### 4.1 Environment Variables
Configure the following in your production environment (see `.env.example`):

| Variable | Required | Scope | Description |
| :--- | :--- | :--- | :--- |
| `SUPABASE_URL` | Yes | `apps/web` Server | HTTPS URL of the Supabase project (`https://<project>.supabase.co`). |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | `apps/web` Server | Supabase anon / publishable key (`sb_publishable_...`). Never use `service_role`. |
| `EXTENSION_API_ORIGIN` | Required for release builds unless `VERCEL_URL` is set | Build (`wxt.config.ts` & `package_extension.py`) | Canonical HTTPS origin of the deployed Next.js API. A local extension build defaults to `http://localhost:3000`, but release packaging rejects it. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Required in production | `apps/web` Server | Upstash REST endpoint and token for a shared rate-limit store. Missing or unavailable configuration returns HTTP 503 in production; local development uses per-instance limits. |
| `SILICONFLOW_API_KEY` | Optional | `apps/web` Server | Server-side API key for SiliconFlow AI translation (`apps/web/src/features/translation/server.ts:276`). Only usable by authenticated users. |
| `SILICONFLOW_MODEL` | Optional | `apps/web` Server | Defaults to `Qwen/Qwen2.5-7B-Instruct` (`translation/server.ts:127`). |

### 4.2 Vercel Build Configuration
- Set Vercel **Root Directory** to `apps/web` (`README.md`, `apps/web/vercel.json`).
- `apps/web/package.json` runs `"prebuild": "pnpm --dir ../.. package:extension"` before `next build`, which:
  1. Compiles the WXT Chrome MV3 extension with `EXTENSION_API_ORIGIN`.
  2. Runs `python3 apps/extension/scripts/package_extension.py` to validate the bundle and generate `apps/web/public/lingora-extension.zip`.
- **Fail-Safe**: Release packaging rejects a non-HTTPS origin in every environment. For local testing, build the extension and run `python3 apps/extension/scripts/package_extension.py --dev`; this writes a separate archive under `apps/extension/.output/`. The public release archive is generated at build time and is not tracked.
- CSP is report-only. Validate all routes, Next.js hydration and the YouTube player on a Vercel preview before enforcing it; update the bootstrap hash when the inline theme script changes.

---

## 5. Troubleshooting Common Operational Errors

| Symptom / Error Message | Root Cause | Resolution |
| :--- | :--- | :--- |
| `Local Supabase is not running. Start it with pnpm supabase:start` | `scripts/write-local-supabase-env.mjs` could not get JSON output from `supabase status`. | Start Docker and run `pnpm supabase:start`, then retry `pnpm dev:web`. |
| `Docker network lingora-supabase-local exists without the required localhost-only binding` | Existing Docker network `lingora-supabase-local` was created without `host_binding_ipv4=127.0.0.1`. | Run `pnpm supabase:stop`, remove the network (`docker network rm lingora-supabase-local`), and re-run `pnpm supabase:start`. |
| `WXT build API origin differs from packaging origin; rebuild the extension` | `package_extension.py` was invoked with a different `EXTENSION_API_ORIGIN` than was present during `pnpm build:ext`. | Run `pnpm package:extension` (which runs `pnpm build:ext` first with the current env). |
| `Refusing to package possible credentials in <file>` | An environment variable matching `SECRET\|TOKEN\|PASSWORD\|PRIVATE_KEY\|SERVICE_ROLE` (`>= 16` chars) has a value that appears in a build asset. | Inspect environment variables and ensure no secret values are embedded into public assets or Vite `define` strings. |
| `Cannot reach Lingora API at http://localhost:3000. Start pnpm dev:web or rebuild with EXTENSION_API_ORIGIN.` | Extension could not connect to `/api/translate` AND direct browser fallback also failed. | Ensure `pnpm dev:web` is running locally or rebuild the extension with your deployed `EXTENSION_API_ORIGIN`. |
