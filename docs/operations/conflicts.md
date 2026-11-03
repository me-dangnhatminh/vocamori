---
id: DOC-CONFLICTS-001
title: Lingora Source-of-Truth Conflict & Discrepancy Register
type: conflict-register
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-STATES-001
  - DOC-PROD-003
  - FEAT-002
  - FEAT-003
  - FEAT-004
  - FEAT-007
---

# `docs/operations/conflicts.md` — Conflict & Discrepancy Register

This register tracks all verified discrepancies, implementation drifts, and unresolved ambiguities discovered across the Lingora codebase during repository analysis (Phase 1 & Phase 7).

> **AI Agent Rule**: When implementing or modifying code touched by an `open` conflict below, **do not silently pick one side**. Follow the **Agent Guardrail** specified for that conflict or escalate to the user for resolution.

---

## 1. Summary of Active Conflicts & Discrepancies

| Conflict ID | Severity | Category | Summary | Status | Canonical Owner |
| :--- | :--- | :--- | :--- | :--- | :--- |
| [`CONFLICT-012`](#conflict-012-editing-a-words-surface-form-and-vocabulary-identity) | **Medium** | Product rule vs remediation plan | The user confirmed that surface-form edits retain the lemma and existing lexeme-based uniqueness. | `resolved` | `FEAT-003` / `DOC-PROD-003` |
| [`CONFLICT-001`](#conflict-001-sm-2-easy-grade-interval-formula-divergence-between-ts-and-sql) | **Medium** | Implementation Drift (`TS` vs `SQL`) | Historical Easy interval and ease-cap drift; TypeScript now follows SQL. | `resolved` | `FEAT-004` / `DOC-PROD-003` |
| [`CONFLICT-009`](#conflict-009-sm-2-floating-point-rounding-diverges-from-sql-numeric) | **Medium** | Implementation Drift (`TS` vs `SQL`) | Historical binary rounding drift; TypeScript now uses decimal-aligned integer arithmetic. | `resolved` | `FEAT-004` / `DOC-PROD-003` |
| [`CONFLICT-010`](#conflict-010-chrome-storage-drops-undefined-session-default) | **High** | Runtime discrepancy (Chrome vs test mock) | Offline sync could omit the session when Chrome serialized an `undefined` storage default. | `resolved` | `FEAT-003` / `REQ-011` |
| [`CONFLICT-011`](#conflict-011-transcript-import-limits-in-remediation-plan) | **Medium** | Product rule vs remediation plan | The remediation plan proposed 2,000 cues and duplicate start times; the user confirmed the existing 500-cue limit and strictly increasing starts. | `resolved` | `FEAT-005` / `DOC-PROD-003` |
| [`CONFLICT-002`](#conflict-002-translation-character-limit-mismatch-1000-in-extension-vs-2000-in-api-and-shared-catalog) | **Low** | Contract Discrepancy (`Extension` vs `API`) | The user-directed remediation aligns Extension selection with the 2,000-character API limit. | `resolved` | `FEAT-002` / `DOC-CONTRACT-001` |
| [`CONFLICT-003`](#conflict-003-siliconflow-preference-key-validated-in-shared-schema-but-absent-from-ui-and-web-preferences-state) | **Low** | Incomplete Wiring (`Shared` vs `UI`) | `ALLOWED_PREFERENCE_KEYS` includes `"siliconflowModel"`, but neither `UserPreferencesState` (Web) nor Extension UI exposes a setting control for it. | `open` | `FEAT-007` / `DOC-CONTRACT-001` |
| [`CONFLICT-004`](#conflict-004-bilingualparagraphmode-preference-key-validated-in-shared-schema-but-unimplemented-in-content-scripts) | **Low** | Unimplemented Preference (`Shared` vs `Extension`) | `ALLOWED_PREFERENCE_KEYS` allows `"bilingualParagraphMode"`, but no content script or web view reads or acts on this setting. | `open` | `FEAT-006` / `FEAT-007` |
| [`CONFLICT-005`](#conflict-005-ontolex-lemon-sense-and-pronunciation-tables-provisioned-in-sql-but-unused-by-dictionary-api) | **Low** | Schema vs Runtime Drift (`SQL` vs `Server`) | Migration V2 creates 6 OntoLex-Lemon sense/pronunciation/example tables, but `dictionary/server.ts` queries `api.dictionaryapi.dev` live without reading or populating them. | `open` | `DOC-ARCH-002` / `FEAT-002` |
| [`CONFLICT-006`](#conflict-006-lingora-ui-react-component-library-is-tested-but-largely-bypassed-by-web-and-extension-views) | **Low** | Architectural Drift (`@lingora/ui` vs `apps/*`) | `packages/ui` implements 20+ React components (`Button`, `Card`, `Dialog`, `Tabs`, `ToastProvider`), but `apps/web` and `apps/extension` only import `@lingora/ui/tokens.css` and write custom CSS/DOM markup. | `open` | `DOC-ARCH-001` / `DOC-STD-001` |
| [`CONFLICT-007`](#conflict-007-readme-migration-count-and-missing-docs-targets) | **Resolved** | Stale Documentation (`README.md` vs Repo) | `README.md` previously stated *"Schema mới có hai phiên bản"* (omitting migrations 3 and 4) and linked to non-existent `docs/STATES.md` and `docs/README.md`. | `resolved` | `DOC-INDEX-001` |
| [`CONFLICT-008`](#conflict-008-gitnexus-skills-reference-gitnexus-runner-not-present-in-repository-archive) | **Info** | Tooling Environment Gap (`.claude/skills/` vs Repo) | `.claude/skills/gitnexus-*/SKILL.md` instruct agents to run `node .gitnexus/run.cjs` or MCP tools, which are gitignored/absent in a clean checkout. | `resolved` | `DOC-AGENTS-001` |

---

## 2. Detailed Conflict Records

### `CONFLICT-011`: Transcript Import Limits in Remediation Plan

- **Status**: `resolved` — on 2026-11-03 the user confirmed keeping the existing limit of 500 cues and strictly increasing start timestamps.
- **Evidence**: The user-supplied 2026-11-02 remediation plan, task `REM-12` (attachment `Pasted text.txt:1255`), proposes accepting 2,000 captions and equal start times (by merging or adjusting them). `docs/product/requirements.md:128` (`BR-YT-001`) and `docs/features/FEAT-005-youtube-learning-studio-and-captions/spec.md:65` require at most 500 captions and strictly increasing start times. `apps/web/src/features/learning-center/captions.ts:34` and `:105-109` enforce the existing rule.
- **Impact**: Some long or roll-up subtitle files cannot be imported. Automatically altering timings or increasing limits without an agreed contract could change persisted transcript behavior and exceed existing transfer/storage assumptions.
- **Resolution and guardrail**: Preserve the 500-cue limit and strictly increasing starts; do not merge or adjust duplicate starts. Flexible timestamp syntax is independent of this decision. `apps/extension/tests/learning-center.test.cjs` checks the 500/501 boundary and duplicate-start rejection for import and draft validation.

---

### `CONFLICT-010`: Chrome Storage Drops Undefined Session Default

- **Status**: `resolved` — the existing offline-sync and ownerless-import requirements determine the intended behavior.
- **Evidence**: Chrome removed `session: undefined` from the defaults passed to `chrome.storage.local.get`, so sync could treat an authenticated user as signed out while queue entries remained pending. Earlier in-memory mocks preserved the undefined property and missed the discrepancy.
- **Resolution**: `apps/extension/src/features/vocabulary/background.ts` and `apps/extension/src/features/auth/background.ts` explicitly request the session key in a key array. The vocabulary sync mock now models Chrome's serialization; `apps/extension/tests/cross-surface.test.cjs` and `scripts/test-phase-2a-browser.cjs` cover replay after worker restart.

---

### `CONFLICT-001`: SM-2 `easy` Grade Interval Formula Divergence Between TS and SQL
- **Status**: `resolved` — human confirmed PostgreSQL behavior, including 7 days for `reps = 1`, `intervalDays = 1`, `easeFactor = 2.50`, on 2026-10-28.
- **Historical discrepancy**: TypeScript used `(prevInterval || 2)` and returned 4 days; SQL uses `greatest(interval_days, 2)` and returns 7 days. TypeScript also lacked SQL's ease-factor cap of 9.99.
- **Resolution**: `packages/shared/src/srs/index.ts` now follows `public.review_vocab` for the minimum interval and ease cap. Existing stored schedules are not rewritten. Web and Extension previews use the shared function.
- **Evidence**: Paired cases in `packages/shared/tests/shared.test.cjs` and `supabase/tests/learning_center.sql` cover the seven-day result and ease cap.

---

### `CONFLICT-009`: SM-2 Floating-Point Rounding Diverges From SQL Numeric
- **Status**: `resolved` — human confirmed PostgreSQL numeric rounding as the intended behavior on 2026-10-28.
- **Historical discrepancy**: binary floating-point multiplication could round `good` and `easy` intervals one day below SQL numeric arithmetic.
- **Resolution**: Shared TypeScript computes intervals from integer hundredths of ease before rounding, matching PostgreSQL for the recorded cases without changing existing stored schedules.
- **Evidence**: TypeScript and SQL tests both check `good` with interval 25/ease 2.30 → 58 days and `easy` with interval 175/ease 8.20 → 1866 days.

---

### `CONFLICT-012`: Editing a Word's Surface Form and Vocabulary Identity

- **Classification**: Product rule discrepancy (`observed`)
- **Conflicting sources**: The supplied implementation plan, `TASK-004`, requests editing `word` and enforcing uniqueness on `(user_id, lower(word), target_language)` in `vocabulary_entries`. The existing model instead stores `public.vocabs` and defines identity by `(user_id, lexeme_id, target_language_code)`; a lexeme is identified by `(language_code, lemma_key, part_of_speech)` (`docs/product/requirements.md`, `BR-VOCAB-001`; `supabase/migrations/20261026000000_learning_center.sql`, `uq_lexeme_identity` and vocab uniqueness). Multiple forms may belong to one lexeme (`apps/extension/tests/vocabulary-api.test.cjs`, `batch save retains every form of one lexeme`).
- **Canonical owner**: `FEAT-003` / product and data-model maintainers.
- **Impact**: The proposed surface-form uniqueness rule would reject currently valid distinct lexical entries and cannot be made race-safe without a database change.
- **Resolution**: On 2026-11-03 the user directed surface-form edits to retain the existing lemma and lexeme identity. The submitted form is registered using `ensure_lexemes`; changing source language or part of speech selects the corresponding lexeme using the retained lemma. Existing `(user_id, lexeme_id, target_language_code)` uniqueness remains authoritative; collisions return HTTP 409 and review scheduling is retained.

---

### `CONFLICT-002`: Translation Character Limit Mismatch (`1,000` in Extension Selection vs `2,000` in API & Shared Catalog)
- **Classification**: Contract Discrepancy (`Observed`)
- **Conflicting Sources**:
  1. `packages/shared/src/constants/index.ts:21`: `TRANSLATION_ENGINE_CATALOG` specifies `maxChars: 2000` for all 5 engines, and `apps/web/src/features/translation/server.ts:5` sets `MAX_TEXT_LENGTH = 2000` (and `translateCaption` in `apps/extension/src/features/translation/background.ts:323` allows `source.length <= 2000`).
  2. `apps/extension/src/content/web.ts:407` and `apps/extension/src/features/translation/background.ts:281`: Web text selection (`translateSelection`) enforces `text.length <= 1000` (`"Select up to 1,000 characters and check the language settings."`), while sentence saving (`save-selection-sentence`) allows up to `2,000` characters (`apps/extension/src/features/learning-center/background.ts:12`).
- **Canonical Owner**: `FEAT-002` & `FEAT-006`.
- **Impact**: Selecting 1,001–2,000 characters on a webpage is ignored/rejected by the extension even though `/api/translate` and `/api/sentences` support up to 2,000 characters.
- **Resolution**: The user directed the limit be raised to 2,000 characters on 2026-11-03. `MAX_SELECTION_TRANSLATION_CHARS` now governs both the content script and background validation; boundary coverage is in `apps/extension/tests/extension.test.cjs`.

---

### `CONFLICT-003`: `siliconflowModel` Preference Key Validated in Shared Schema Enhanced Set but Absent from UI
- **Classification**: Incomplete Wiring (`Observed`)
- **Conflicting Sources**:
  1. `packages/shared/src/preferences/index.ts:61`: `ALLOWED_PREFERENCE_KEYS` includes `"siliconflowModel"`.
  2. `apps/web/src/features/learning-center/LearningCenterContext.tsx:12`, `apps/extension/src/ui/popup.ts`, and `apps/extension/src/ui/vocabulary.ts`: None of the UI surfaces read, display, or pass `siliconflowModel` in `/api/translate` requests.
- **Canonical Owner**: `FEAT-007` (`docs/features/FEAT-007-user-preferences-and-learning-overview/spec.md`).
- **Impact**: Users can persist `siliconflowModel` via `PATCH /api/preferences`, but client translation calls do not forward `preferences.siliconflowModel` as `model` to `/api/translate`.
- **Agent Guardrail**: Keep `"siliconflowModel"` in `ALLOWED_PREFERENCE_KEYS` for backward compatibility.

---

### `CONFLICT-004`: `bilingualParagraphMode` Preference Key Validated in Shared Schema but Unimplemented
- **Classification**: Unimplemented Preference (`Observed`)
- **Conflicting Sources**:
  1. `packages/shared/src/preferences/index.ts:77`: `ALLOWED_PREFERENCE_KEYS` includes `"bilingualParagraphMode"`, tested in `packages/shared/tests/shared.test.cjs:248`.
  2. `apps/extension/src/content/web.ts` and `apps/web/src/`: No code references `bilingualParagraphMode`.
- **Canonical Owner**: `FEAT-006` / `FEAT-007`.
- **Impact**: The preference key is accepted by `sanitizePreferenceSettings()` (and required by `shared.test.cjs`), but full-paragraph inline bilingual rendering on web pages is not implemented (`README.md` confirms current scope is *"chỉ gồm YouTube và dịch phần văn bản được chọn trên trang HTTP(S)"*).
- **Agent Guardrail**: Do not remove `"bilingualParagraphMode"` from `ALLOWED_PREFERENCE_KEYS` (doing so breaks `packages/shared/tests/shared.test.cjs:248`), and do not claim paragraph-level webpage translation is implemented.

---

### `CONFLICT-005`: OntoLex-Lemon Sense & Pronunciation Tables Provisioned in SQL but Unused by Dictionary API
- **Classification**: Schema vs Runtime Drift (`Observed`)
- **Conflicting Sources**:
  1. `supabase/migrations/20261026000000_learning_center.sql:65-133` and `apps/web/src/types/database.ts`: Define `pronunciations`, `senses`, `sense_glosses`, `sense_translations`, `sense_examples`, and `example_translations`.
  2. `apps/web/src/features/dictionary/server.ts`: Queries `https://api.dictionaryapi.dev/api/v2/entries/en/{candidate}` directly on every request without reading or writing those 6 database tables.
- **Canonical Owner**: `DOC-ARCH-002` (`docs/architecture/data-model.md`).
- **Impact**: Dictionary lookups depend 100% on live `api.dictionaryapi.dev` availability; the 6 sense/pronunciation tables remain empty in production unless populated externally.
- **Agent Guardrail**: Document these 6 tables as `provisioned / unused at runtime` in `data-model.md`. Do not drop them from the schema.

---

### `CONFLICT-006`: `@lingora/ui` React Component Library Is Tested in Isolation but Bypassed by App Views
- **Classification**: Architectural Drift (`Observed`)
- **Conflicting Sources**:
  1. `packages/ui/src/components/**` and `packages/ui/README.md`: Provide `<Logo />`, `<Button />`, `<Input />`, `<Select />`, `<Switch />`, `<Card />`, `<Tabs />`, `<Dialog />`, `<Popover />`, `<ToastProvider />`, etc., and `@lingora/ui/styles.css`.
  2. `apps/web/src/app/layout.tsx` and `apps/extension/entrypoints/*/main.tsx`: Only import `@lingora/ui/tokens.css` (not `@lingora/ui/styles.css` or the React components) and render raw `<button>`, `<input>`, `<dialog>`/`<div>`, and `<img src="...svg">` elements with custom CSS (`global.css`, `recall-deck.css`, `youtube-learning.css`, `popup.css`, `vocabulary.css`).
- **Canonical Owner**: `DOC-ARCH-001` / `DOC-STD-001`.
- **Impact**: Visual changes to `@lingora/ui` React components do not automatically propagate to `apps/web` or `apps/extension` unless those views are migrated to import `@lingora/ui` components; however, changes to `@lingora/ui/tokens.css` affect both apps immediately.
- **Agent Guardrail**: Do not assume editing `packages/ui/src/components/**` changes `apps/web` or `apps/extension` screens. Check actual imports in the target app view first.

---

### `CONFLICT-007`: `README.md` Migration Count and Missing `docs/` Links (`Resolved`)
- **Classification**: Stale Documentation (`Observed` → `Resolved`)
- **Details**: `README.md` originally stated *"Schema mới có hai phiên bản: `20261025000000_core_v1.sql` và `20261026000000_learning_center.sql`"* (omitting `20261027000000_deck_management.sql` and `20261028000000_vocab_sync_and_crud.sql`) and linked to `docs/STATES.md` and `docs/README.md` which did not exist in the repository archive.
- **Resolution**: Updated `README.md` to list all four migrations and created `docs/STATES.md` (`DOC-STATES-001`) and `docs/README.md` (`DOC-README-001`).

---

### `CONFLICT-008`: GitNexus Skills Reference `.gitnexus/` Runner Absent in Clean Checkout (`Resolved`)
- **Classification**: Tooling Environment Gap (`Observed` → `Resolved`)
- **Details**: `.claude/skills/gitnexus-*/SKILL.md` instruct agents to run `node .gitnexus/run.cjs` or query `gitnexus://` MCP resources, while `.gitignore` excludes `.gitnexus/`.
- **Resolution**: Documented in `AGENTS.md` Section 4 that GitNexus is an optional local code-intelligence index; when `.gitnexus/` is absent, agents must use [`docs/INDEX.md`](../INDEX.md) and standard repository search tools.
