---
id: DOC-STD-002
title: Lingora Automated Testing & Verification Standards
type: standard
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-STD-001
  - DOC-TRACE-001
---

# `docs/standards/testing.md` — Testing & Verification Standards

This document describes the testing architecture, test suites, and execution patterns observed across `packages/shared/tests/`, `packages/ui/tests/`, `apps/extension/tests/`, and `supabase/tests/`.

---

## 1. Test Runner & Compilation Architecture (`Observed`)

1. **Node Test Runner and Web UI Tests**:
   - Shared, UI and Extension suites use Node's native test runner (`node --test`) and `node:assert/strict` with `.test.cjs` files. Web client interactions use Vitest, jsdom and React Testing Library via `pnpm --filter @lingora/web test`.
2. **On-the-Fly TypeScript Bundling via `esbuild` (`buildSync`)**:
   - Because source files use TypeScript (`.ts` / `.tsx`), `.test.cjs` files compile target modules in memory using `esbuild.buildSync({ bundle: true, format: "cjs", platform: "node", write: false })` and evaluate them via `new Function("module", "exports", "require", code)` with mocked dependencies (`chrome`, `fetch`, `window`, `document`, `supabase/server`).
   - React UI markup for the extension (`PopupMarkup.tsx`, `VocabularyMarkup.tsx`) is compiled and rendered to static HTML strings via `react-dom/server` (`renderToStaticMarkup`) in `apps/extension/tests/render-ui-markup.cjs`.
3. **Transactional SQL Verification (`supabase/tests/learning_center.sql`)**:
   - Database schema constraints, triggers, RLS policies, and `security definer` RPCs are tested directly in PostgreSQL inside a `BEGIN; ... ROLLBACK;` transaction using `psql -v ON_ERROR_STOP=1`.

---

## 2. Inventory of Existing Test Suites (`Observed`)

| Suite Path | Target Scope | Key Verified Behaviors |
| :--- | :--- | :--- |
| `packages/shared/tests/shared.test.cjs` | `@lingora/shared` (all 8 submodules) | Zero external/framework deps, zero circular imports, language/engine catalogs, speech locales, `wordKey`/`deckOf`/`libraryDecks`/legacy deck migration, `deriveLemmaCandidates`, `lemmatizeEnglishWord`, `wordsOnPage` (Latin + CJK + `C++`), `segmentCaptionTokens`, `analyzeSourceText`, `tokenSimilarity`, `alignPracticeTokens`, `evaluateShadowingAttempt`, `evaluateDictationAttempt`, `maskWordInContext`, `maskDictationPrompt`, `computeSm2Review`, `isWordDue`, `wordCounts`, `recallQueue`, `sanitizePreferenceSettings`, `normalizeDomain`, `siteAllowed`. |
| `packages/ui/tests/ui.test.cjs` | `@lingora/ui` | Package boundary & zero circular deps, CSS & TS design token parity, `cn` & `composeRefs`, `<Logo />` variants/themes, Layout/Typography/Form/Display/Navigation/Feedback SSR rendering & ARIA attributes. |
| `apps/web/src/**/__tests__/*.test.tsx` | Web client components and shared UI interaction | Settings preferences and errors; saved-sentence search, navigation, links and speech; Recall Deck library and Activity; YouTube player lifecycle; shared UI hooks, dialog focus and toast timing. These tests use mocked network and browser APIs; they do not replace browser integration or establish a coverage percentage. |
| `apps/extension/tests/workspace-boundaries.test.cjs` | Monorepo import graph | `@lingora/shared` imports no framework/browser/app modules; `packages/*` never import `apps/*`; `apps/web` and `apps/extension` never import each other. |
| `apps/extension/tests/src-architecture.test.cjs` | Next.js routes & Extension structure | All 13 `/api/**` routes keep their HTTP methods, `runtime = "nodejs"`, and feature delegation; Learning Center pages exist; `SUPABASE_SERVICE_ROLE_KEY` is absent; shared tokens are imported; no `.js` files in `apps/extension/src/`. |
| `apps/extension/tests/extension.test.cjs` | End-to-end Extension flows (1,059 lines) | Brand assets, independent web/caption translation engines, Vercel packaging checks, YouTube caption translation/saving/removal, invalidated extension context resilience, word card heart/known toggles, manual selection trigger button, timeouts, US/UK pronunciation variants, provider fallback, lookup counts, offline sync isolation across accounts, deck persistence, and `?view=terms` highlighting. |
| `apps/extension/tests/extension-modules.test.cjs` | Shared rules & `package_extension.py` | Site whitelist/blacklist matching, Unicode/CJK `wordsOnPage`, case-insensitive `libraryDecks`, and `package_extension.py` credential/origin rejection. |
| `apps/extension/tests/learning-center.test.cjs` | Web Learning Center & YouTube HUD (479 lines) | Session parsing/expiry refresh, 401 vs 503 refresh handling, `youtubeWatchUrl` validation, `maskWordInContext`, `recallQueue`, SRT/VTT/timestamped caption parsing, `cueIndexAtTime` / `cueIndexForStudyTime`, curated NASA VTT validation, `transcript-storage` isolation & 9th-track eviction, `rate-limit.ts`, dictation masking, caption/selection sentence saving, offline sentence poison-item isolation, Shadowing/Dictation token alignment, and YouTube HUD CJK/multilingual/speed/dictation controls. |
| `apps/extension/tests/learning-center-api.test.cjs` | Next.js Server Handlers (`auth`, `translate`, `sentences`, `preferences`, `reviews`, `overview`) | Anonymous vs authenticated `SILICONFLOW_API_KEY` gating, sentence cursor/offset pagination, preference sanitization & merge, `review_vocab` & `learning_overview` RPC error mapping, auth validation, and idempotent sentence `clientMutationId` replay. |
| `apps/extension/tests/vocabulary-api.test.cjs` | `apps/web/src/features/vocabulary/server.ts` | `?view=terms` pagination & inflected forms, word list offset & microsecond cursor pagination, owner-scoped deletion, partial word PATCH preserving SRS, batch save chunking `ensure_lexemes` at 250 items before `upsert_user_vocabs`, and atomic failure handling. |
| `apps/extension/tests/vocabulary-sync.test.cjs` | `apps/extension/src/features/vocabulary/background.ts` | Poison word isolation (`rejectedSyncItems`), owner-scoped preference retry, offline word edit retry, `> 500` word pagination in Side Panel, offline deletion tombstones across accounts and target languages, and idempotent review retry. |
| `apps/extension/tests/decks-api.test.cjs` | `apps/web/src/features/vocabulary/decks-server.ts` | `rename_deck` and `delete_deck` validation, `"My words"` protection, and `P0002` / `23505` error mapping. |
| `apps/extension/tests/drag-card.test.cjs` | `apps/extension/src/content/web/drag-card.ts` | Header pointer-drag clamping within viewport bounds and ignoring button/input clicks. |
| `apps/extension/tests/highlight-style.test.cjs` | Highlight styles & CSS | Normalization of all 6 highlight styles and hex colors across `highlight.css` and `vocabulary.css`. |
| `apps/extension/tests/practice-queue.test.cjs` | `apps/extension/src/features/practice/queue.ts` | Snapshotting due words at session start so grading does not shrink the active queue. |
| `apps/extension/tests/shared-linguistics.test.cjs` | `@lingora/shared` integration | Shared English stemming between dictionary lookup and text analysis, legacy `book`/`desk` migration, speech locale coverage, and identity translation analysis parity. |
| `apps/extension/tests/sidepanel-layout.test.cjs` | `VocabularyMarkup.tsx` | Grid layout invariant keeping `<main class="panel-content">` and `<aside class="side-rail top-nav"><button type="button" class="rail-close">`. |
| `supabase/tests/learning_center.sql` | PostgreSQL schema, RLS & RPCs | Canonical/inflected form creation, multi-target-language lexeme sharing, `create_deck` / `delete_deck`, deck casing canonicalization, `review_vocab` idempotency, `learning_overview` `dueCount` vs `newCount` non-overlap, stale `upsert_user_vocabs` protection, stale preference deck protection, and cross-account RLS isolation. |

---

## 3. Running Tests & Verification Commands

```sh
# 1. Run all workspace unit, integration, and packaging tests (requires Node 20.9+ and pnpm)
pnpm test

# 2. Run individual package test suites
pnpm --filter @lingora/shared test
pnpm --filter @lingora/ui test
pnpm --filter @lingora/extension test
pnpm --filter @lingora/web test
pnpm --filter @lingora/web test:coverage  # Coverage for the selected core Web components

# 3. Run workspace-wide TypeScript typechecking
pnpm typecheck

# 4. Run PostgreSQL transactional test suite against local Supabase
psql postgresql://postgres:postgres@127.0.0.1:55322/postgres -v ON_ERROR_STOP=1 -f supabase/tests/learning_center.sql

# 5. Run isolated documentation governance & link validator
node scripts/validate-docs.mjs
```
