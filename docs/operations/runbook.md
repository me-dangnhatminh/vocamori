---
id: DOC-OPS-001
title: VocaMori Operations, Local Development & Deployment Runbook
type: runbook
status: draft
owner: operations
version: 1.0.0
last_reviewed: 2026-12-17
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

Start with the [local quickstart](../../README.md). See the [workspace scripts](../../package.json), [extension packaging checks](../../apps/ext/scripts/package-extension.ts), [Supabase configuration](../../supabase/config.toml) and [Web build settings](../../apps/web/vercel.json) for the implementation.

---

## 1. Prerequisites (`Observed`)

- **Node.js**: `^22.18.0 || >=24.11.0` for the [Web test suite](../../apps/web/package.json) and Node tooling. See the [CI runtime](../../.github/workflows/ci.yml).
- Use the Bun version in the [workspace manifest](../../package.json) under `packageManager`.
- Install `unzip` with support for `-p` and `-Z1` for the [Extension archive tests](../../apps/ext/tests/extension.test.ts).
- **Docker**: Required for running the local Supabase stack (`scripts/supabase/start-local-supabase.ts`)
- Check `minimum_chrome_version` in the [extension manifest configuration](../../apps/ext/wxt.config.ts) before loading the extension.

The root [`gulpfile.ts`](../../gulpfile.ts) defines the `check`, `test` and `test:browser:phase2a` workflows. Run `bun run gulp --tasks` to see their steps.

---

## Orca Mobile on GitHub Codespaces

At each Codespace start the [lifecycle hook](../../.devcontainer/devcontainer.json) queues a detached worker. The editor can connect while the tools are still installing. The [bootstrap](../../.devcontainer/orca.sh) checks [Node.js 26, Bun and Codex CLI](../../.devcontainer/tools.sh), verifies the Orca archive on install, starts the server on loopback and registers the checkout. Bun follows the root package manager version. Tools are installed under `~/.local/share/lingora-orca` independently of application dependencies. Local dev containers skip the bootstrap.

### Upgrade an existing Codespace

1. Save your work and finish active tasks before stopping the Codespace. If you used the previous setup, **stop and start it once before rebuilding**. In the existing container run `bash .devcontainer/orca.sh` from the updated checkout. The script leaves a live profile alone.
2. Confirm `readlink ~/.local/share/lingora-orca/profile` prints `/workspaces/.lingora-orca/profile`. The first migration retains a local backup named `profile.before-migration` until rebuild. If migration fails, resolve the error before rebuilding.
3. Run **Codespaces: Rebuild Container** once to activate the [new configuration](../../.devcontainer/devcontainer.json). New Codespaces use it automatically. Check `bun --version`, `codex --version`, `bash .devcontainer/orca.sh status` and `bash .devcontainer/orca.sh repo list`.

### Connect a phone

Run `bash .devcontainer/orca.sh pair` from the repository root. Approve the matching code in your browser and scan the QR in Orca Mobile or paste the link into Pair. Keep the link secret and port 6768 private. Relay requires an Orca sign-in. To add a Codex account use `bash .devcontainer/orca.sh account add --agent codex`.

The private directory `/workspaces/.lingora-orca` survives rebuilds of this Codespace outside the Git checkout. Treat it as sensitive. It does not migrate accounts from other machines, preserve the entire home directory or survive Codespace deletion. A changed machine identity may require signing in or pairing again. Stopping the Codespace interrupts agent processes. Restart it from GitHub to reconnect.

### Recover after a container replacement

Keep this profile private to one Codespace. After Orca starts, the bootstrap records the Codespace name and a digest of its lock outside the checkout. On a fresh home it can archive a matching lock only if the recorded PID is absent, the lock is at least five minutes old and port 6768 is unused. Backups stay in `/workspaces/.lingora-orca/lock-backup.*/`.

For a legacy lock without a matching record, confirm the previous container is gone and no other host uses the profile. Inspect the previous PID and exact UTC timestamp in the server log. Run `bash .devcontainer/orca.sh recover <previous-pid> <acquired-at-ISO>` with those values. If the checks fail, keep the lock and investigate. After recovery, verify `bash .devcontainer/orca.sh account list --agent codex` and check authentication separately.

Startup and recovery run `bun install --frozen-lockfile` after Orca starts if the local Supabase CLI is missing. The tool directory takes precedence in new Codespaces terminals. In an existing shell run `export PATH="$HOME/.local/share/lingora-orca/bin:$PATH"` and verify `node -v`.

### Diagnose background startup

Run `bash .devcontainer/orca.sh doctor` to check Node, Bun, Codex, Docker Engine and Compose, unzip, the project Supabase CLI, profile storage and Orca. This command skips installation, migration and server startup. It returns a nonzero exit code if any check fails. Docker and the project dependencies are separate from Orca readiness.

- Follow `tail -n 50 -f ~/.local/share/lingora-orca/startup.log` until Orca reports ready or an error. Check `~/.local/share/lingora-orca/server.log` for server errors. If the lifecycle hook has not run yet, use the Codespaces creation log.
- The startup lock waits up to 15 seconds. Tool setup and server download have separate limits of 150 and 180 seconds. Each status or repository lookup has a five-second limit. A timeout (exit 124) aborts that attempt. Interactive sign-in remains manual.
- After resolving a failure, run `bash .devcontainer/orca.sh` for a foreground retry. Run `bash .devcontainer/test-orca.sh` to exercise startup, migration, rebuild, stalled probes and diagnostics with mock CLIs in a temporary directory.

## Workspace verification

Run these commands at the workspace root. See the [testing standard](../standards/testing.md) for selecting cases and the [test suite guide](traceability.md#test-suite-guide) for implementation evidence.

| Command                                        | Scope                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| `bun run check:docs`                           | Documentation structure, metadata, references, links and anchors                      |
| `bun run typecheck`                            | Test and browser script types, then workspace source types                            |
| `bun run check`                                | Documentation, Vercel configuration and type checks                                   |
| `bun run test`                                 | Documentation tooling tests, Extension build and workspace suites including packaging |
| `bun run --filter @vocamori/web test:coverage` | Coverage for the configured Web components                                            |

For a focused run, use `bun run --filter @vocamori/shared test`, `bun run --filter @vocamori/ui test`, `bun run --filter @vocamori/web test` or `bun run --filter @vocamori/extension test`. Build the Extension first with `bun run build:ext` for tests that inspect its output.

For schema or RPC changes, run the transactional PostgreSQL suite separately after starting the local stack and applying the migrations. It rolls back its fixtures.

```sh
psql postgresql://postgres@127.0.0.1:55322/postgres -v ON_ERROR_STOP=1 -f supabase/tests/learning_center.sql
```

Also run the deletion and retry checks against the migrated local stack. The [parity script](../../scripts/testing/check-srs-parity.ts) uses the local Docker container `supabase_db_lingora` and rolls back all fixtures.

```sh
psql postgresql://postgres@127.0.0.1:55322/postgres -v ON_ERROR_STOP=1 -f supabase/tests/vocab_deletion_conflicts.sql
bun scripts/testing/check-srs-parity.ts
```

Use the local database credentials when prompted. For browser integration, follow the [cross-surface smoke test](#24-cross-surface-browser-smoke-test).

## 2. Local Development Setup

### 2.1 Install Dependencies & Start Local Supabase

When switching an existing checkout from pnpm, clear its generated `node_modules` directories at the root and in each workspace before running the Bun install.

```sh
bun install --frozen-lockfile
bun run supabase:start
```

- `bun run supabase:start` executes `bun scripts/supabase/start-local-supabase.ts`:
  - Creates or inspects the Docker bridge network `lingora-supabase-local` bound strictly to `127.0.0.1` (`com.docker.network.bridge.host_binding_ipv4=127.0.0.1`).
  - Starts the local Supabase stack (`supabase/config.toml`):
    - API Port: `55321`
    - PostgreSQL 17 DB Port: `55322` (Shadow Port: `55320`)
    - Studio Port: `55323` (disabled by default)

### 2.2 Start the Next.js Web Application

```sh
bun run dev
```

- `dev` delegates to `dev:web`, which runs `bun run supabase:env` before starting the Web workspace.
- `write-local-supabase-env.ts` reads `bun run --bun supabase status --output json` and writes `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to `apps/web/.env.local` with file mode `0600`.
- Next.js starts on `http://localhost:3000`.

### 2.3 Build & Load the Chrome Extension Locally

```sh
bun run build:ext
```

- Runs `wxt build -b chrome --mv3`, producing the unpacked extension in `apps/ext/.output/chrome-mv3/`.
- Use `bun run dev:ext` for WXT watch mode.
- In Chrome:
  1. Open `chrome://extensions`.
  2. Enable **Developer mode**.
  3. Click **Load unpacked** and select `apps/ext/.output/chrome-mv3/`.

### 2.4 Cross-Surface Browser Smoke Test

With the local Supabase stack running, `apps/web/.env.local` generated and port 3000 free, run:

```sh
bun run test:browser:phase2a
```

This opt-in test requires Bun, Docker and a headless Chrome/Chromium executable. Set `CHROME_BIN` if it is not found automatically. It builds the Extension, starts an isolated Web server and Chrome profile, and creates and removes disposable local accounts. The smoke test covers caption handoff and video switching, scoped Shadow DOM styles, Studio, Popup and Shadow DOM card Deck selection and saves, Recall and Side Panel filters, Inspector retry and keyboard dismissal, worker restart, keyboard Undo in Side Panel and the Shadow DOM word card, Web word and sentence Undo after reload, sentence deletion after expiry, lexical identity during deletion, and Add Vocab auto-fill. It uses controlled provider responses and temporarily fails vocabulary POST requests in the Extension worker to verify that a queued save syncs after reconnect. Deck and vocabulary operations otherwise use the local API. The test rejects non-local Supabase configuration.

Set `TEST_WEB_MODE=start` to exercise a completed Web production build with the same disposable local accounts. Run the Web build first, then run the browser command, which rebuilds the local Extension for the test origin.

For the separate two-profile sync run, build Web for local Supabase first and keep port 3000 free. To check an extracted dev ZIP, set `TEST_EXTENSION_DIR` to its absolute directory. The test creates two independent Chrome profiles, simulates an offline vocabulary API in one worker, and checks the other profile’s changes against real local data. It includes a fast client clock, interrupted sync, account switching, and explicit recovery in the Inspector.

```sh
bun run build:ext
TEST_TWO_PROFILES=1 TEST_WEB_MODE=start bun scripts/testing/browser/test-phase-2a-browser.ts
```

Run `bun scripts/testing/browser/capture-web-baseline.ts` from the workspace root to capture Web screenshots with synthetic API responses. It starts Web on port 3354 and writes screenshots and a JSON report under `.tmp/web-baseline/`.

---

## 3. Database Migration & Upgrade Procedures (`Observed`)

### 3.1 Applying Migrations to a Fresh or Existing Database

The committed files in [`supabase/migrations/`](../../supabase/migrations/) define the schema in timestamp order. Add a new timestamped file for each schema change and keep applied files in Git. CI starts a disposable Supabase database, applies the committed migrations, and runs each SQL file under [`supabase/tests/`](../../supabase/tests/) with `ON_ERROR_STOP=1`.

### 3.2 Repairing Legacy Migration History (`20261025000001` / `20261025000002`)

- If upgrading a database that previously recorded legacy migration versions `20261025000001` or `20261025000002` in `supabase_migrations.schema_migrations`:
  1. Mark **only the applied legacy versions** as `reverted` using `supabase migration repair --status reverted <version>` before running `supabase db push`.
  2. `20261026000000_learning_center.sql` automatically renames legacy tables (`vocabulary` → `vocabs`, `saved_sentences` → `sentences`, `review_events` → `reviews`) and migrates data in place.
  3. **Warning**: Never run `bun run supabase:reset` on a database containing user data you wish to keep (`supabase:reset` wipes all local data).

---

## 4. Packaging & Production Deployment (Vercel + Supabase)

Use the [Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github) for web deployments and the [Supabase GitHub integration](https://supabase.com/docs/guides/deployment/branching/github-integration) for schema deployment. [`vercel.json`](../../apps/web/vercel.json) owns the build command and HTTP headers. [`ci.yml`](../../.github/workflows/ci.yml) runs the verification commands on pull requests and `main` using local fixtures. The [Vercel Marketplace connection](https://supabase.com/docs/guides/integrations/vercel-marketplace) manages the database resource and supplies the runtime environment variables.

### 4.1 Environment Variables

Use the Marketplace connection for the Supabase variables in this table and Vercel project settings for any overrides. Give CI a disposable local database. Connect a separate Supabase project or Supabase Branching before using Preview to test changes against live database services. Keep Marketplace credentials out of untrusted preview builds.

| Variable                                             | Required                                                         | Scope             | Description                                                                                                                                                                                                                                                                       |
| :--------------------------------------------------- | :--------------------------------------------------------------- | :---------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`                                       | Yes                                                              | `apps/web` Server | Supabase project HTTPS URL, supplied by Marketplace.                                                                                                                                                                                                                              |
| `SUPABASE_PUBLISHABLE_KEY`                           | Yes                                                              | `apps/web` Server | Supabase anon / publishable key supplied by Marketplace. Application queries use the signed-in user's token and RLS; never use `service_role`.                                                                                                                                    |
| `EXTENSION_API_ORIGIN`                               | Override; required for local release builds without `VERCEL_URL` | Web build         | An explicit HTTPS origin takes precedence. Production web builds default to `https://${VERCEL_PROJECT_PRODUCTION_URL}` and Preview builds use `https://${VERCEL_URL}`. A local extension build defaults to `http://localhost:3000`, which release packaging rejects.              |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional; both required together                                 | `apps/web` Server | Enables a shared Upstash sliding window across instances. If either is absent, limits use per-instance memory. If both are configured but the store is unavailable, production (including Preview with `NODE_ENV=production`) returns HTTP 503; development falls back to memory. |
| `SILICONFLOW_API_KEY`                                | Optional                                                         | `apps/web` Server | Server-side API key for SiliconFlow AI translation (`apps/web/src/features/translation/server.ts:276`). Only usable by authenticated users.                                                                                                                                       |
| `SILICONFLOW_MODEL`                                  | Optional                                                         | `apps/web` Server | Defaults to `Qwen/Qwen2.5-7B-Instruct` (`translation/server.ts:127`).                                                                                                                                                                                                             |

Without a complete Redis configuration, the [rate limiter](../../apps/web/src/lib/rate-limit.ts) uses a fixed window with up to 5,000 IP-and-endpoint buckets per instance. Counters reset on restart or eviction. Scaling out can increase the total requests accepted for one IP. Preserve the [configured-store outage policy](../governance/conflicts.md#conflict-018-rate-limit-store-outage-policy) pending review.

On Vercel, use the trusted forwarding header. On other deployments, the nearest trusted proxy must sanitize the rightmost `X-Forwarded-For` value. Prevent direct requests from supplying their own client identity.

#### Release numbers

Set the same SemVer version in the root, Web and Extension package manifests and refresh `bun.lock` with `bun install --lockfile-only --ignore-scripts`. Use the `v` prefix only for Git tags. [WXT](../../apps/ext/wxt.config.ts) exposes the Extension package version as `version_name`. Increment the numeric [Chrome update version](https://developer.chrome.com/docs/extensions/reference/manifest/version) for each published build.

For the 0.1.0 series, use `0.1.0.1` for `0.1.0-beta.1`, reserve `0.1.0.100` for `0.1.0-rc.1` and `0.1.0.200` for stable `0.1.0`. A later patch starts a new series at `0.1.1`. Inspect both fields in the downloaded ZIP before distribution.

#### Local HTTPS release rehearsal

With local Supabase running, check that `apps/web/.env.local` points at port 55321. Use Node 24, Docker, OpenSSL, unzip, Chrome for Testing and a free port 3443. Set `CHROME_BIN` to the browser executable and leave `EXTENSION_API_ORIGIN` unset. Run these commands from the workspace root.

```sh
VERCEL=1 VERCEL_ENV=production VERCEL_PROJECT_PRODUCTION_URL=localhost:3443 bun run build
node scripts/testing/browser/test-https-release.ts
```

The [HTTPS test](../../scripts/testing/browser/test-https-release.ts) uses a temporary localhost certificate and restricts the server to loopback. It downloads the release ZIP, checks the exact bytes and API origin, then uses a temporary Chrome profile to sign in and read a disposable account's saved word. A controlled HTML response on the next save tests recovery against the local API. The account and profile are removed on exit. The ZIP targets localhost and must never be distributed.

### 4.2 One-Time Connections

1. In Vercel, reuse the Git-linked VocaMori project or select the intended team and project when restoring it. Set **Production Branch** to `main` in Vercel Environments. [`infra/vercel/project.json`](../../infra/vercel/project.json) holds the desired project settings, including the root directory, access to the workspace and system variables, and the setting that lets changes limited to the extension trigger a build.
2. Open the Marketplace database in Supabase Studio. Compare its migration history with `main` before enabling automatic deployment. In **Project Settings → Integrations → GitHub**, authorize the repository, set **Working directory** to `.`, and enable **Deploy to production** for `main`. Leave automatic Supabase branching off unless you set up separate preview databases. The cloud integration applies migration files. Local Auth, ports, and seed settings in `supabase/config.toml` stay local.
3. Use `Verify VocaMori` as a required status check for `main` when repository rules are available. Review the check and the Vercel Preview before merging. CI uses no production credentials.

### 4.3 Vercel Build Configuration

- Set Vercel **Root Directory** to `apps/web` as defined in the [project configuration](../../infra/vercel/project.json).
- Before `next build`, the `apps/web/package.json` `prebuild` runs [`package-web-extension.ts`](../../apps/web/scripts/package-web-extension.ts), which selects the API origin and invokes `bun run package:ext` at the workspace root. That builds the WXT extension, then runs `package-extension.ts` to validate it and generate `artifacts/vocamori-extension.zip`. The Next.js download route reads the ZIP at build time and serves it at `/vocamori-extension.zip`. The [Next.js redirect](../../apps/web/next.config.ts) preserves the previous download URL.
- The VocaMori rename keeps existing Git and Vercel project identifiers, Supabase project and Docker names, Codespace profile paths, schema IDs and rate limit keys. Keep the current Web origin and Extension ID to retain access to browser data. Existing `lingora` storage keys, session locks, transfer fragments and bridge channels remain compatible with previously installed clients. If branch protection requires the previous CI job, update the required check to `Verify VocaMori`.
- Release packaging rejects a non-HTTPS origin in every environment. For local testing, `bun run package:ext --dev` builds the extension and writes a separate archive under `apps/ext/.output/`. The public release archive is generated at build time and is not tracked.
- Web typography loads the checked-in WOFF2 assets under `apps/web/public/fonts/`. Follow the included SIL Open Font License files when updating them.
- CSP is report-only. Validate all routes, Next.js hydration and the YouTube player on a Vercel preview before enforcing it; update the bootstrap hash when the inline theme script changes.

### 4.4 Applying Vercel Project Settings

This is an on-demand operation for project setup or configuration drift. Use a [Vercel access token](https://vercel.com/docs/rest-api#authentication) scoped to the intended team in the local `VERCEL_TOKEN` environment variable.

```sh
bun infra/vercel/sync.ts
bun infra/vercel/sync.ts --apply
```

The first command shows the differences and the second applies the listed project settings. The script checks the project and Git connection before updating, and reads back the result. To adopt a replacement project, link the repository in Vercel and then update the team and project IDs in the manifest. Vercel continues to release from Git without this command. Vercel's Marketplace connection and Supabase's GitHub authorization are configured in their respective dashboards.

#### When deployments fail before the build starts

If Vercel reports `Resource provisioning failed`, inspect the deployment timeline and build events for the exact Git SHA. Compare the last ready deployment with the first failure. Check the status, access and environment assignments of linked Marketplace resources, including Supabase and any configured Redis store. [Vercel staff guidance](https://community.vercel.com/t/vercel-deployments-failing-with-resource-provisioning-failed-and-0ms-build-time/32451/5) identifies a suspended or unavailable integration as one possible cause. The error alone does not identify the resource. Keep credentials out of logs. If no failed integration is visible, provide the deployment ID, team, project and timestamps to Vercel support. A local build or successful configuration validation cannot verify resource provisioning.

### 4.5 Release and Rollback

- For a release that needs a schema change, merge an additive or otherwise backward-compatible migration first. Verify its success in Supabase deployment logs while the old app still runs. Then merge the application PR. Vercel and Supabase react independently to commits on `main`.
- For [vocabulary deletion protection](../architecture/data-model.md#4-database-triggers--security-definer-rpcs-observed), test the migration and client upgrade together on a disposable environment first. Existing RPC signatures remain valid. An older client cannot confirm a new save after deletion and may leave the queue blocked. Check that an upgraded client can inspect the draft, synchronize unrelated saves and explicitly save again. Never clear an unresolved queue as part of the upgrade. No marker exists for deletions made before the migration.
- Check that Vercel shows the expected commit as `READY`, the production homepage and `/vocamori-extension.zip` respond, and sign-in and a data read work against the intended Supabase project.
- To roll back the app, revert the app PR or use Vercel rollback. Correct database changes with a new forward migration. A web rollback leaves applied migrations in place.
- The web `prebuild` uses [`package-web-extension.ts`](../../apps/web/scripts/package-web-extension.ts) to select the origin before WXT and `package-extension.ts` validate and generate `artifacts/vocamori-extension.zip`. The ZIP is a build artifact ignored by Git. Production requires either `EXTENSION_API_ORIGIN` or `VERCEL_PROJECT_PRODUCTION_URL`. The Preview archive is for testing with that deployment's access restrictions. Use `bun run package:ext --dev` for a separate local archive.
- CSP is report-only. Validate routes, hydration, and the YouTube player on a Vercel Preview before enforcing it. Update the bootstrap hash when the inline theme script changes.

---

## 5. Troubleshooting Common Operational Errors

| Symptom / Error Message                                                                                           | Root Cause                                                                                                                                       | Resolution                                                                                                                         |
| :---------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| `Local Supabase is not running. Start it with bun run supabase:start`                                             | `scripts/supabase/write-local-supabase-env.ts` could not get JSON output from `supabase status`.                                                 | Start Docker and run `bun run supabase:start`, then retry `bun run dev:web`.                                                       |
| `Docker network lingora-supabase-local exists without the required localhost-only binding`                        | Existing Docker network `lingora-supabase-local` was created without `host_binding_ipv4=127.0.0.1`.                                              | Run `bun run supabase:stop`, remove the network (`docker network rm lingora-supabase-local`), and re-run `bun run supabase:start`. |
| `WXT build API origin differs from packaging origin; rebuild the extension`                                       | `package-extension.ts` was invoked with a different `EXTENSION_API_ORIGIN` than was present during `bun run build:ext`.                          | Run `bun run package:ext` to build and package with the same environment.                                                          |
| `Refusing to package possible credentials in <file>`                                                              | An environment variable matching `SECRET\|TOKEN\|PASSWORD\|PRIVATE_KEY\|SERVICE_ROLE` (`>= 16` chars) has a value that appears in a build asset. | Inspect environment variables and ensure no secret values are embedded into public assets or Vite `define` strings.                |
| `Cannot reach VocaMori API at http://localhost:3000. Start bun run dev:web or rebuild with EXTENSION_API_ORIGIN.` | Extension could not connect to `/api/translate` AND direct browser fallback also failed.                                                         | Ensure `bun run dev:web` is running locally or rebuild the extension with your deployed `EXTENSION_API_ORIGIN`.                    |
