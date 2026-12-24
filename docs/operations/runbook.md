---
id: DOC-OPS-001
title: VocaMori Operations, Local Development & Deployment Runbook
type: runbook
status: draft
owner: operations
version: 1.0.2
last_reviewed: 2026-12-24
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

To run VocaMori locally, check the prerequisites below and follow the [setup instructions](#2-local-development-setup). See the [workspace scripts](../../package.json), [extension packaging checks](../../apps/ext/scripts/package-extension.ts), [Supabase configuration](../../supabase/config.toml) and [Web build settings](../../apps/web/vercel.json) for the implementation.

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
- Open the [local preview](http://localhost:3000/#preview) and select **subtle** to save the word in this browser.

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
  4. Open a web page and select a phrase to try the translation.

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

The [Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github) builds the [VocaMori project](https://vercel.com/me-dangnhatminh-team/vocamori). [Project settings](../../infra/vercel/project.json) identify the team, project, repository and production branch. [Web configuration](../../apps/web/vercel.json) owns the build command, HTTP headers and `git.deploymentEnabled` branch filter (`main` and `develop`). [CI](../../.github/workflows/ci.yml) checks pushes and pull requests to both long-lived branches.

| Git branch             | Deployment                 | Database        | Extension origin                                     |
| ---------------------- | -------------------------- | --------------- | ---------------------------------------------------- |
| `develop`              | Preview, stable branch URL | `vocamori-dev`  | `VERCEL_BRANCH_URL`                                  |
| `release/*` (optional) | Preview, per deployment    | `vocamori-dev`  | `VERCEL_URL`                                         |
| `main`                 | Production                 | `vocamori-prod` | `VERCEL_PROJECT_PRODUCTION_URL` or explicit override |

### 4.1 Environment Variables

Both hosted databases are separate Supabase Marketplace resources in Singapore. Set the three required server variables below for each target, using different values for Preview and Production. The app does not need a direct Marketplace connection or database administrator credentials. Development on a laptop or Codespace uses local Docker. CI uses disposable local data. Keep Preview access protected and review untrusted contributions before authorizing a build.

| Variable                                             | Required                                                         | Scope             | Description                                                                                                                                                                                                                                                                       |
| :--------------------------------------------------- | :--------------------------------------------------------------- | :---------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_SITE_URL`                                      | Hosted only                                                      | `apps/web` Server | HTTPS root URL including the trailing slash. Use the primary production domain on Production. All Previews use the stable develop branch domain because they share the dev Auth project.                                                                                          |
| `SUPABASE_URL`                                       | Yes                                                              | `apps/web` Server | Supabase project HTTPS URL, from the assigned project.                                                                                                                                                                                                                            |
| `SUPABASE_PUBLISHABLE_KEY`                           | Yes                                                              | `apps/web` Server | Supabase anon / publishable key from the assigned project. Application queries use the signed-in user's token and RLS; never use `service_role`.                                                                                                                                  |
| `EXTENSION_API_ORIGIN`                               | Override; required for local release builds without `VERCEL_URL` | Web build         | The [origin selector](../../scripts/extension-origin.ts) ignores overrides on Preview. Production accepts an explicit HTTPS override. A local extension build defaults to `http://localhost:3000`, which release packaging rejects.                                               |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional; both required together                                 | `apps/web` Server | Enables a shared Upstash sliding window across instances. If either is absent, limits use per-instance memory. If both are configured but the store is unavailable, production (including Preview with `NODE_ENV=production`) returns HTTP 503; development falls back to memory. |
| `SILICONFLOW_API_KEY`                                | Optional                                                         | `apps/web` Server | Server-side API key for SiliconFlow AI translation (`apps/web/src/features/translation/server.ts:276`). Only usable by authenticated users.                                                                                                                                       |
| `SILICONFLOW_MODEL`                                  | Optional                                                         | `apps/web` Server | Defaults to `Qwen/Qwen2.5-7B-Instruct` (`translation/server.ts:127`).                                                                                                                                                                                                             |

Without a complete Redis configuration, the [rate limiter](../../apps/web/src/lib/rate-limit.ts) uses a fixed window with up to 5,000 IP-and-endpoint buckets per instance. Counters reset on restart or eviction. Scaling out can increase the total requests accepted for one IP. Preserve the [configured-store outage policy](../governance/conflicts.md#conflict-018-rate-limit-store-outage-policy) pending review.

On Vercel, use the trusted forwarding header. On other deployments, the nearest trusted proxy must sanitize the rightmost `X-Forwarded-For` value. Prevent direct requests from supplying their own client identity.

#### Brand assets

Edit the SVGs in [UI assets](../../packages/ui/src/assets/). The Web and Extension dev scripts and the Extension build (also run by Web prebuild) invoke [asset synchronization](../../scripts/sync-brand-assets.ts). Run `bun scripts/sync-brand-assets.ts` to refresh a running checkout after editing the SVGs or before invoking Next.js or WXT directly. The PNG icons keep the sizes required by each platform.

#### Release numbers

Set the same SemVer version in the root, Web and Extension package manifests and refresh `bun.lock` with `bun install --lockfile-only --ignore-scripts`. Use the `v` prefix only for Git tags. [WXT](../../apps/ext/wxt.config.ts) exposes the Extension package version as `version_name`. Increment the numeric [Chrome update version](https://developer.chrome.com/docs/extensions/reference/manifest/version) for each published build.

For the bilingual dictionary and unified voice settings beta, use `0.3.0-beta.8` with Chrome update number `0.3.0.8`.

For the 0.1.0 series, use `0.1.0.1` for `0.1.0-beta.1`, reserve `0.1.0.100` for `0.1.0-rc.1` and `0.1.0.200` for stable `0.1.0`. A later patch starts a new series at `0.1.1`. Inspect both fields in the downloaded ZIP before distribution.

#### Verify the Edge Add-ons upload

Use the same [packager](../../apps/ext/scripts/package-extension.ts) as the Web prebuild. Set `EXTENSION_API_ORIGIN` to the intended HTTPS production origin and run these commands from the repository root with Info-ZIP `unzip` available.

```sh
bun run package:ext
bun run verify:ext
```

Verification reads the existing ZIP and compares each entry with the validated WXT output. Use the same origin and verify before another build replaces that output. For local testing, pair `bun run package:ext --dev` with `bun run verify:ext --dev`.

Upload the verified `artifacts/vocamori-extension.zip` directly. Its root contains `manifest.json`. The [validator](../../apps/ext/scripts/extension-assets.ts) rejects server dictionary data and nested archives. The original [IPA lexicon and notice](../../packages/dictionary/data/ipa/NOTICE.txt) belong to the server package.

On a push to `main`, [CI](../../.github/workflows/ci.yml) builds for the production origin, verifies the archive and uploads that single file without wrapping it. Set the repository variable `EXTENSION_API_ORIGIN` if the production domain changes. Other CI runs use a placeholder origin for verification only. Vercel Preview keeps its isolated deployment origin. Distribute only the verified production ZIP.

#### Local HTTPS release rehearsal

With local Supabase running, check that `apps/web/.env.local` points at port 55321. Use Node 24, Docker, OpenSSL, unzip, Chrome for Testing and a free port 3443. Set `CHROME_BIN` to the browser executable and leave `EXTENSION_API_ORIGIN` unset. Run these commands from the workspace root.

```sh
VERCEL=1 VERCEL_ENV=production VERCEL_PROJECT_PRODUCTION_URL=localhost:3443 bun run build
bun scripts/testing/browser/test-https-release.ts
```

The [HTTPS test](../../scripts/testing/browser/test-https-release.ts) uses a temporary localhost certificate and restricts the server to loopback. It downloads the release ZIP, checks the exact bytes and API origin, then uses a temporary Chrome profile to sign in and read a disposable account's saved word. A controlled HTML response on the next save tests recovery against the local API. The account and profile are removed on exit. The ZIP targets localhost and must never be distributed.

### 4.2 One-Time Connections

1. Check that the GitHub integration points to the repository in the [manifest](../../infra/vercel/project.json) and that the [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables) are exposed. Keep Functions near the databases.
2. Rotate each environment's URL and publishable key together if a database is replaced. Redeploy that target. Use the Supabase dashboard to set the matching Web origin and allowed redirects for email confirmation. Keep the auth settings separate.
3. Use `Verify VocaMori` as a required status check where repository rules allow. CI does not deploy the database. Apply reviewed migrations independently to each target using a scoped Supabase session. Check the project ref and migration history, run `supabase db push --dry-run --skip-vault` against the linked project and verify the proposed list before applying. Never reset a hosted database.

#### Verify email confirmations before release

Set **Authentication → URL Configuration → Site URL** and add the exact same HTTPS root under **Redirect URLs** in each Supabase project. Match that target's `AUTH_SITE_URL`. Keep loopback URLs in local Docker only. Avoid wildcard redirects. [Supabase redirect behavior](https://supabase.com/docs/guides/auth/redirect-urls) can send a rejected destination to Site URL.

Run these checks from the workspace after provisioning, changing a domain or replacing a project, and before tagging a release.

```sh
vercel env run -p vocamori -e preview -- bun run check:auth
vercel env run -p vocamori -e production -- bun run check:auth
```

The [check](../../scripts/supabase/check-auth-redirect.ts) uses an invalid verification token to inspect both the default and requested destinations without following redirects, creating users or sending mail. A failure blocks release. The API also checks the requested destination before registration and shares successful checks for up to one minute per server instance. Failed checks return HTTP 503 for sign-up and are retried on the next attempt. After repair, confirm the checks pass and test a new link in a controlled inbox. Never log a confirmation URL or token.

### 4.3 Vercel Build Configuration

- Set Vercel **Root Directory** to `apps/web` as defined in the [project configuration](../../infra/vercel/project.json).
- Before `next build`, the `apps/web/package.json` `prebuild` runs [`package-web-extension.ts`](../../apps/web/scripts/package-web-extension.ts), which selects the API origin and invokes `bun run package:ext` at the workspace root. That builds the WXT extension, then runs `package-extension.ts` to validate it and generate `artifacts/vocamori-extension.zip`. The Next.js download route reads the ZIP at build time and serves it at `/vocamori-extension.zip`. The [Next.js redirect](../../apps/web/next.config.ts) preserves the previous download URL.
- The local Docker name and Codespace paths remain unchanged. Browser storage is scoped to the Web origin or Extension ID. A new domain cannot read the old domain’s local data. Existing `lingora` storage keys, session locks, transfer fragments and bridge channels remain compatible with previously installed clients. If branch protection requires the previous CI job, update the required check to `Verify VocaMori`.
- Release packaging rejects a non-HTTPS origin in every environment. For local testing, `bun run package:ext --dev` builds the extension and writes a separate archive under `apps/ext/.output/`. The public release archive is generated at build time and is not tracked.
- Web typography loads the checked-in WOFF2 assets under `apps/web/public/fonts/`. Follow the included SIL Open Font License files when updating them.
- CSP is report-only. Validate all routes, Next.js hydration and the YouTube player on a Vercel preview before enforcing it; update the bootstrap hash when the inline theme script changes.

### 4.4 Applying Vercel Project Settings

Use an authenticated Vercel CLI on `PATH` or a team-scoped `VERCEL_TOKEN` in the environment. Keep credentials outside the checkout.

```sh
bun run check:vercel
bun infra/vercel/sync.ts --plan
bun infra/vercel/sync.ts --apply
```

Validation is offline. The plan checks the remote identity and settings. Apply targets the verified project ID and reads back the result. For a new project only, remove the obsolete project ID from the manifest, confirm the team and repository, run `bun infra/vercel/sync.ts --create` and pin the returned ID. Configure the two databases before deploying.

#### Project lookup returns 404

If a connector lists the team but cannot see the project, compare the latest GitHub commit’s Vercel status with the [pinned target](../../infra/vercel/project.json). Check access through the CLI before editing any IDs or creating a project. From the workspace root, the following commands work without a global install. Run the login step only when signed out.

```sh
npx --yes vercel@69.6.1 whoami
npx --yes vercel@69.6.1 login
npm exec --yes --package vercel@69.6.1 -- bun infra/vercel/sync.ts --plan
```

For an [opt-in dictionary Preview](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#sqlite-probe), keep the fixture flag scoped to the deployment at build time and runtime. If CLI packaging fails with `Expected an isolated Preview URL`, verify the protected `develop` alias on the last ready Git deployment for this project. Supply that hostname as the deployment's `--build-env VERCEL_BRANCH_URL=...`. Keep the [origin checks](../../scripts/extension-origin.ts) intact. Verify the new deployment ID, Preview target and branch. Test its immutable URL through authenticated access. The existing branch alias can still serve a different build.

#### Local bilingual dictionary

Lightweight English text-analysis and external-API lemma fallback hints live in [morphology-data.ts](../../packages/dictionary/src/morphology-data.ts). Bilingual SQLite snapshots (`en-vi.db` and `vi-en.db`, Schema 4) store all form rules (`priority` and `pos_mask`) directly inside SQLite from the upstream sources (Wiktionary + Skypedia CC BY-SA 4.0) with no hardcoded word-preference tables in the reader. Before recreating a local sample from an older schema, verify the existing directory is a test sample and move it to a fresh backup location outside the build. The builder rejects stale files. Keep evaluation snapshots separate. For comparisons, record the schema version and manifest digest as well as the evaluation ID, which identifies only the two input projections.

Use Bun from the repo root. Start Web with both dictionary flags unset to use translation providers and server US IPA. To exercise snapshot behavior, the [preparation script](../../apps/web/scripts/prepare-dictionary-probe.ts) creates the self-authored `sample-1` package only when the output directory is absent. Move an existing package to a separate local directory before switching versions. Do not combine this flag with `VOCAMORI_DICTIONARY_PROBE`.

```sh
export VOCAMORI_HYBRID_DICTIONARY=sample-1
(cd apps/web && NODE_ENV=development bun run prepare:dictionary)
bun run build:ext
bun run dev:web
```

With that server listening on localhost port 3000, run `TEST_HYBRID_DICTIONARY=1 bun scripts/testing/browser/test-phase-2a-browser.ts` in a second terminal. Set `CHROME_BIN` to choose Chrome or Edge. Optional English details and missing translations can contact providers. For a provider-free storage probe use the [fixture mode](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#sqlite-probe).

For offline measurements, run `bun packages/dictionary/scripts/evaluate-dictionary.ts .tmp/datasets .tmp/new-evaluation` with a fresh output directory. Supply a `downloads` text file listing the six source URLs, one per line, and their local files named by URL basename. Use Vietnamese JSONL from English Wiktionary, English JSONL from Vietnamese Wiktionary, FrequencyWords en_50k and the UD EWT, GUM and VTB test files in that order. Keep these inputs, both snapshots and seven reports outside the build. The [evaluation](traceability.md#hybrid-dictionary-verification) is local only.

To evaluate an eligible, independent caption corpus, append its local TSV path to the evaluation command. Provide one token per line with `en` or `vi`, a tab and the token, preserving repeated tokens and spaces inside Vietnamese words. Record the corpus version, permission and tokenization method separately. The report stores only the file checksum, size and hit counts with totals per language. Without this argument the caption measurement stays unset. Never use learner selections or account data.

For snapshot rollback, restore the prior matching server package and mode, or clear the mode to return to default provider lookups. Restart the worker and reload clients. Check both directions, a legacy lookup, saved Deck and review history. Preserve queues and learning data. Release requires source clearance, independent quality results and a protected Preview with the actual package.

##### Reproduce the interrupted save

Use a local Supabase test stack and the matching optimized, localhost-targeted sample Extension. `TEST_HYBRID_OFFLINE=1` selects a separate signed-in scenario in the [browser harness](../../scripts/testing/browser/test-phase-2a-browser.ts). It rejects only the worker’s word-save POST after a bilingual lookup, then reloads Popup and races two reconnects. The same user must see exactly one unchanged verb after another refresh. Run once per browser with `CHROME_BIN` set to the local executable.

For an optimized local simulation of develop Preview, build the Web app with the sample flag, `VERCEL_ENV=preview`, `VERCEL_GIT_COMMIT_REF=develop` and a non-production `VERCEL_BRANCH_URL`. Build the Extension separately with the localhost origin. Local Supabase sign-up intentionally fails inside a hosted environment. Start an additional local `next start` instance without the Preview variables on a different port, using the same local Supabase stack. Set `TEST_HYBRID_AUTH_PORT` to its port, `TEST_WEB_MODE=start` and `TEST_EXTENSION_DIR` to the localhost Extension directory. Run the harness with the Preview variables and the sample flag. The harness starts the primary server and removes its disposable account at exit. Keep this rehearsal isolated from real providers and production credentials.

##### Prepare a candidate locally

Keep large inputs and reports under the ignored `.tmp/` directory. Preserve both compressed files from the pinned [Kaikki extraction](../../packages/dictionary/scripts/prepare-dictionary-inputs.ts) as `viwiktionary.jsonl.gz` and `dictionary.jsonl.gz`. Place the four pinned frequency and UD files in a separate directory. Abort on a changed hash and review the new source before updating a pin. Use fresh output paths. The caption step downloads the ten fixed public NASA tracks and validates every checksum. Input preparation and evaluation then run offline.

```sh
bun packages/dictionary/scripts/dictionary-captions.ts .tmp/captions.tsv
bun packages/dictionary/scripts/prepare-dictionary-inputs.ts .tmp/dumps .tmp/tests .tmp/inputs
bun packages/dictionary/scripts/evaluate-dictionary.ts .tmp/inputs .tmp/reports .tmp/captions.tsv
bun packages/dictionary/scripts/dictionary-review.ts .tmp/reports .tmp/tests .tmp/worksheet.json
bun packages/dictionary/scripts/dictionary-quality.ts .tmp/reports
```

The [importer](../../packages/dictionary/scripts/raw-dictionary.ts) keeps source titles, explicit inflections and direct translations. Current glosses precede direct supplemental translations and uncommon entries. For an ambiguous comparative the importer uses a unique explicit adjective paradigm from the primary edition. Other conflicting forms stay unlinked. A contracted form can supply its expanded phrase only when the same entry explicitly identifies the phrase and meaning. A small spelling list bridges British and American variants when both headwords exist. Review their provenance with the [import rules](../../packages/dictionary/scripts/raw-dictionary.ts). The local origin indexes allow reviewers to inspect each source page and its history. Keep the test files, caption tokens, origin indexes and worksheet outside the four-file package. The [worksheet](../../packages/dictionary/scripts/dictionary-review.ts) selects 50 EWT, 50 GUM and 100 VTB content tokens by stable file and line hashes before lookup. Inspect each context in its pinned corpus. Record errors and misses in both directions and compare the same rows across versions. Review IPA usability separately from the presence of a pronunciation key.

Run `TEST_TWO_PROFILES=1` separately against the local optimized server with `TEST_WEB_MODE=start` to exercise conflicting edits and offline queues with two browser profiles. To check the schema and selected meanings with an evaluation snapshot, set `DICTIONARY_TEST_SNAPSHOT` to its absolute snapshot directory and run `bun run test scripts/hybrid-dictionary.test.ts` from `apps/web`. The test makes a private copy and sends every distinct key and inflection to the in-process handler using decomposed Unicode. It checks the client parser, the lemma target, the saved fields, sense order and zero provider calls. Inspect both JSON summary lines for rejected inputs. Compare rejections with the previous version and review ordinary phrases routed to translation. A passing sweep alone cannot establish semantic accuracy. It never sets the application release pin.

The [quality check](../../packages/dictionary/scripts/dictionary-quality.ts) exits nonzero on any unmet condition. An evaluation cannot be published. After rights review, provide a final `NOTICE.txt` and `candidate.json` in the inputs directory. Record a unique release `datasetVersion`, `approvedBy`, `distributionAllowed`, the two `projections` SHA-256 values in provenance order, `licenses` keyed by raw dump SHA-256 and `noticeSha256`. Include credits, source and license links, attribution history and changes in the notice. Rebuild in a fresh directory and repeat the review against that exact manifest.

Store independent evidence in `review.json` beside the seven reports. Include `datasetVersion`, `manifestSha256`, `reviewer`, `licenseEvidence`, `usableIpaTop10000`, `trafficEvidence` and measured `warmPopupP95Ms` for `chrome` and `edge`. Each of `en-vi` and `vi-en` carries `total`, `correctPos`, `contextApproved`, `orderApproved` and an `evidence` reference. Preserve the reviewed worksheet separately. Test fixtures, tag matches and automated checks cannot grant distribution rights or sign off on meaning.

For a separate client traffic control, run the [hybrid test](../../apps/web/scripts/hybrid-dictionary.test.ts) with `DICTIONARY_CONTROL_OUTPUT` pointing to a new absolute JSON path. Supply this path after the caption argument to attach the control to the efficiency report. It uses synthetic words, mocked providers and in-process handlers. Measure the candidate on real clients separately and record actual usage and billing on protected Preview.

##### Stage, release and recover

1. Distribute approved binary snapshots as **GitHub Release assets** (for example under tag `dictionary-v2.0.0` with `--latest=false`, overridable to a separate repo via `DICTIONARY_RELEASE_REPO`) rather than an orphan branch in the Vercel-connected app repository. [Web configuration](../../apps/web/vercel.json) limits automatic Vercel Git deployments to `main` and `develop` via `git.deploymentEnabled`, and [project.json](../../infra/vercel/project.json) keeps `commandForIgnoringBuildStep: null`.
2. After quality checks and rights clearance pass, upload the four verified files (`en-vi.db`, `vi-en.db`, `manifest.json`, `NOTICE.txt`) to an immutable GitHub Release (`dictionary-v2.0.0`).
3. Never overwrite or mutate an already-pinned Release tag; publish a new version tag instead.
4. Review and commit the generated pin in [dictionary-mode.ts](../../scripts/dictionary-mode.ts) with `productionEnabled: false`. Set `VOCAMORI_HYBRID_DICTIONARY=release` only for the chosen local or protected `develop` build. Override the repository with `DICTIONARY_RELEASE_REPO=<owner>/<repo>` if using a fork or separate data repository. A public repository needs no token; a private repository needs a scoped read-only `DICTIONARY_GITHUB_TOKEN` during prebuild (credentials are never forwarded across CDN redirects or embedded in client bundles). [Prebuild](../../apps/web/scripts/dictionary-release.ts) downloads the pinned Release assets into `apps/web/data/dictionary/`, checks sizes and SHA-256 digests and validates SQLite schema and contents across Windows, macOS and Linux. Leave no stale local package in the build directory. An unavailable or mismatched file stops the build.
5. Check the Next traces and run `bun apps/web/scripts/check-dictionary-bundle.ts .vercel/output release` against unpacked output. Repeat with `off` for an unpinned build without snapshot files. Check for public file access, provider isolation, read-only operation, cold and warm requests, concurrent requests, legacy clients, ZIP contents, costs and rollback. Keep deployment IDs, hashes, sample sizes and stop thresholds with the evidence. Only a separate production decision may enable the source pin and matching release mode on main.

If a release tag or asset is lost, re-upload the verified files under a new reviewed recovery tag (for example `dictionary-v2.0.0-restore-<id>`) and update the pin in [dictionary-mode.ts](../../scripts/dictionary-mode.ts), then redeploy. Never substitute a different snapshot under an existing version. Prefer reverting to the last working application deployment during an incident.

#### When deployments fail before the build starts

If Vercel reports `Resource provisioning failed`, inspect the deployment timeline and build events for the exact Git SHA. Compare the last ready deployment with the first failure. Check the status, access and environment assignments of linked Marketplace resources, including Supabase and any configured Redis store. [Vercel staff guidance](https://community.vercel.com/t/vercel-deployments-failing-with-resource-provisioning-failed-and-0ms-build-time/32451/5) identifies a suspended or unavailable integration as one possible cause. The error alone does not identify the resource. Keep credentials out of logs. If no failed integration is visible, provide the deployment ID, team, project and timestamps to Vercel support. A local build or successful configuration validation cannot verify resource provisioning.

### 4.5 Release and Rollback

1. Commit directly to `develop`. Check CI and the Preview for the same SHA. Open the branch URL to test the downloadable ZIP. Test the ZIP in a fresh Chromium profile. Verify bilingual captions, a dictionary entry, and fullscreen save and Undo. When a `.vercel.app` origin returns HTTP 401 with `protection.vercel_auth_enabled=true`, only translation and dictionary lookup use direct providers for one minute before retrying. Sign-in and sync still require access to the deployment. Never embed a protection bypass in the ZIP.
2. For normal releases open a PR from `develop` to `main`. Only cut `release/<version>` from a tested commit if development continues during stabilization. Merge fixes back to `develop`. Follow the [version convention](#release-numbers).
3. Verify the production database is ready before merging. After the production build passes the checks below, tag the verified production SHA with `v<version>`. Record the deployment ID and ZIP checksum. Sync `develop` with `main` without rewriting history.

- For a release that needs a schema change, test a backward-compatible migration on dev first. Apply the reviewed migration to production before merging the application PR. Verify the migration history while the previous version still runs.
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
