---
id: DOC-CONFLICTS-001
title: VocaMori Source-of-Truth Conflict & Discrepancy Register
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
  - DOC-PROD-003
  - FEAT-002
  - FEAT-003
  - FEAT-004
  - FEAT-007
---

# Conflict & Discrepancy Register

This register tracks all verified discrepancies, implementation drifts, and unresolved ambiguities discovered across the VocaMori codebase during repository analysis (Phase 1 & Phase 7).

> **AI Agent Rule**: When implementing or modifying code touched by an `open` conflict below, **do not silently pick one side**. Follow the **Agent Guardrail** specified for that conflict or escalate to the user for resolution.

---

## 1. Summary of Active Conflicts & Discrepancies

| Conflict ID                                                                                                                     | Severity     | Category                                                       | Summary                                                                                                                                                                      | Status     | Canonical Owner                 |
| :------------------------------------------------------------------------------------------------------------------------------ | :----------- | :------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------- | :------------------------------ |
| [`CONFLICT-018`](#conflict-018-rate-limit-store-outage-policy)                                                                  | **High**     | Supplied plan vs rate-limit policy                             | During an outage of configured Redis, the plan calls for local fallback while `REQ-NFR-001` records production HTTP 503.                                                     | `open`     | `DOC-STD-003` / operations      |
| [`CONFLICT-019`](#conflict-019-overdue-order-across-priority-ranks)                                                             | **Medium**   | Supplied plan vs product rule                                  | The plan says more overdue words always come first; the feature specification orders due review words before due learning words.                                             | `open`     | `FEAT-004` / product            |
| [`CONFLICT-020`](#conflict-020-transcript-sync-specification-drift)                                                             | **Medium**   | Feature specification vs HTTP contract and implementation      | The feature specification originally omitted cloud sync. The current API and Studio support both account and browser copies, with distinct failure states.                   | `open`     | `FEAT-005` / `DOC-CONTRACT-001` |
| [`CONFLICT-021`](#conflict-021-saved-sentence-review-specification-drift)                                                       | **Medium**   | Feature specification vs HTTP contract and implementation      | The original specification described temporary practice. The HTTP contract and UI also provide a separate persisted grade.                                                   | `open`     | `FEAT-003` / `DOC-CONTRACT-001` |
| [`CONFLICT-012`](#conflict-012-editing-a-words-surface-form-and-vocabulary-identity)                                            | **Medium**   | Product rule vs remediation plan                               | The user confirmed that surface-form edits retain the lemma and existing lexeme-based uniqueness.                                                                            | `resolved` | `FEAT-003` / `DOC-PROD-003`     |
| [`CONFLICT-013`](#conflict-013-preference-patch-validation)                                                                     | **Medium**   | Product rule vs supplied plan                                  | Retain atomic preference validation.                                                                                                                                         | `resolved` | `FEAT-007`                      |
| [`CONFLICT-014`](#conflict-014-transcript-track-quota)                                                                          | **Medium**   | Product rule vs supplied plan                                  | Retain the eight-track quota.                                                                                                                                                | `resolved` | `FEAT-005`                      |
| [`CONFLICT-015`](#conflict-015-mastered-interval-threshold)                                                                     | **Medium**   | Product rule vs supplied plan                                  | The proposed uniform threshold conflicts with existing grade-specific rules; retain current behavior pending an explicit product change.                                     | `open`     | `FEAT-004`                      |
| [`CONFLICT-017`](#conflict-017-automatic-credential-free-linked-session-recovery-vs-publishable-key-boundary)                   | **Medium**   | Session recovery goal (`P1-DEBT-01`) vs runtime trust boundary | Automatic credential-free Web recovery after linked Extension token expiry cannot mint an independent Supabase session without credentials or a forbidden service-role key.  | `open`     | `FEAT-001` / `DOC-STD-003`      |
| [`CONFLICT-016`](#conflict-016-shared-dictionary-cache-write-trust)                                                             | **High**     | Shared cache integrity vs runtime trust boundary               | A public read-through cache cannot safely write shared lexical records through the publishable-key client without a trusted ingestion identity.                              | `open`     | `FEAT-002` / `DOC-ARCH-002`     |
| [`CONFLICT-001`](#conflict-001-sm-2-easy-grade-interval-formula-divergence-between-ts-and-sql)                                  | **Medium**   | Implementation Drift (`TS` vs `SQL`)                           | Historical Easy interval and ease-cap drift; TypeScript now follows SQL.                                                                                                     | `resolved` | `FEAT-004` / `DOC-PROD-003`     |
| [`CONFLICT-009`](#conflict-009-sm-2-floating-point-rounding-diverges-from-sql-numeric)                                          | **Medium**   | Implementation Drift (`TS` vs `SQL`)                           | Historical binary rounding drift; TypeScript now uses decimal-aligned integer arithmetic.                                                                                    | `resolved` | `FEAT-004` / `DOC-PROD-003`     |
| [`CONFLICT-010`](#conflict-010-chrome-storage-drops-undefined-session-default)                                                  | **High**     | Runtime discrepancy (Chrome vs test mock)                      | Offline sync could omit the session when Chrome serialized an `undefined` storage default.                                                                                   | `resolved` | `FEAT-003` / `REQ-011`          |
| [`CONFLICT-011`](#conflict-011-transcript-import-limits-in-remediation-plan)                                                    | **Medium**   | Product rule vs remediation plan                               | The remediation plan proposed 2,000 cues and duplicate start times; the user confirmed the existing 500-cue limit and strictly increasing starts.                            | `resolved` | `FEAT-005` / `DOC-PROD-003`     |
| [`CONFLICT-002`](#conflict-002-translation-character-limit-mismatch-1000-in-extension-selection-vs-2000-in-api--shared-catalog) | **Low**      | Contract Discrepancy (`Extension` vs `API`)                    | The user-directed remediation aligns Extension selection with the 2,000-character API limit.                                                                                 | `resolved` | `FEAT-002` / `DOC-CONTRACT-001` |
| [`CONFLICT-003`](#conflict-003-siliconflowmodel-preference-key-validated-in-shared-schema-enhanced-set-but-absent-from-ui)      | **Low**      | Incomplete Wiring (`Shared` vs `UI`)                           | Web settings now exposes the model and both Web and Extension forward the synchronized value.                                                                                | `resolved` | `FEAT-007` / `DOC-CONTRACT-001` |
| [`CONFLICT-004`](#conflict-004-bilingualparagraphmode-preference-key-validated-in-shared-schema-but-unimplemented)              | **Low**      | Unimplemented Preference (`Shared` vs `Extension`)             | `ALLOWED_PREFERENCE_KEYS` allows `"bilingualParagraphMode"`, but no content script or web view reads or acts on this setting.                                                | `open`     | `FEAT-006` / `FEAT-007`         |
| [`CONFLICT-005`](#conflict-005-ontolex-lemon-sense--pronunciation-tables-provisioned-in-sql-but-unused-by-dictionary-api)       | **Low**      | Schema vs Runtime Drift (`SQL` vs `Server`)                    | Migration V2 creates 6 OntoLex-Lemon sense/pronunciation/example tables, but `dictionary/server.ts` queries `api.dictionaryapi.dev` live without reading or populating them. | `open`     | `DOC-ARCH-002` / `FEAT-002`     |
| [`CONFLICT-006`](#conflict-006-vocamoriui-react-component-library-is-tested-in-isolation-but-bypassed-by-app-views)             | **Low**      | Architectural Drift (`@vocamori/ui` vs `apps/*`)               | Shared primitives now cover the scoped lookup and filtering controls across both apps. Other app-owned views still use custom controls.                                      | `open`     | `DOC-ARCH-001` / `DOC-STD-001`  |
| [`CONFLICT-007`](#conflict-007-readmemd-migration-count-and-missing-docs-links-resolved)                                        | **Resolved** | Stale Documentation (`README.md` vs Repo)                      | `README.md` previously stated _"Schema mới có hai phiên bản"_ (omitting migrations 3 and 4) and linked to missing documentation.                                             | `resolved` | `DOC-INDEX-001`                 |
| [`CONFLICT-008`](#conflict-008-gitnexus-skills-reference-gitnexus-runner-absent-in-clean-checkout-resolved)                     | **Info**     | Tooling Environment Gap (`.agents/skills/` vs Repo)            | `.agents/skills/gitnexus-*/SKILL.md` instruct agents to run `node .gitnexus/run.cjs` or MCP tools, which are gitignored/absent in a clean checkout.                          | `resolved` | `DOC-AGENTS-001`                |

---

## 2. Detailed Conflict Records

### `CONFLICT-020`: Transcript Sync Specification Drift

- **Conflicting sources**: The earlier FEAT-005 Known Gaps section described custom transcripts as browser-only. `docs/contracts/openapi.yaml` documents cloud transcripts and `apps/web/src/features/learning-center/transcripts-server.ts` implements list, save, and delete. FEAT-005 now describes the observed copies and links this decision about the supported lifecycle.
- **Impact and owner**: The feature specification understates the implemented cross-device behavior. `FEAT-005` / product and the HTTP contract owner must reconcile the documented lifecycle and failure behavior.
- **Agent guardrail**: A disposable local two-profile test observed synchronization; this does not establish Preview or production behavior. Do not alter the cloud or local-storage contract without the owners' decision.

### `CONFLICT-021`: Saved Sentence Review Specification Drift

- **Conflicting sources**: The earlier FEAT-003 requirements described temporary sentence practice. `docs/contracts/openapi.yaml` documents a persisted grade that `apps/web/src/features/learning-center/SavedSentencesLibrary.tsx` submits separately. FEAT-003 now distinguishes answer checking and reveal from submitting a grade, while the feature owner retains the product decision.
- **Impact and owner**: Documentation disagrees on whether grading a sentence changes its schedule. `FEAT-003` / product and the HTTP contract owner must reconcile the intended practice and review flows.
- **Agent guardrail**: Preserve existing behavior during verification; do not silently decide which sentence-review contract is authoritative.

### `CONFLICT-018`: Rate-Limit Store Outage Policy

- **Conflicting sources**: The supplied improvement plan `T-02` proposes bounded local fallback during a Redis outage. [`REQ-NFR-001`](../product/requirements.md) records HTTP 503 in production when a configured store is unavailable, as implemented by the [rate limiter](../../apps/web/src/lib/rate-limit.ts). See the [security standard](../standards/security.md#input-output-and-resource-limits) for the general fallback rule.
- **User-directed scope (2026-11-25)**: Redis is optional. When either connection variable is missing, the server uses bounded local counters; these are independent per instance and reset on restart or eviction.
- **Agent guardrail**: The outage policy for an explicitly configured store remains unresolved. Preserve the existing production HTTP 503 behavior until security and operations decide whether to allow a local fallback.

### `CONFLICT-019`: Overdue Order Across Priority Ranks

- **Conflicting sources**: The supplied improvement plan `T-14a` (`.tmp/k_ho_ch_c_i_thi_n_ph_n_m_m_to_n_di_n_h_th_ng_lingora.html:861`) says a word five days overdue always precedes one overdue by one day. `docs/features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md:102` prioritizes due review words over due learning words, and `packages/shared/src/srs/index.ts:143-155` sorts by due time only within a priority rank.
- **Impact and owner**: A recently due review word can precede a more overdue learning word. Product / `FEAT-004` owns the queue-ordering rule.
- **Agent guardrail**: Preserve the documented rank order until product resolves the conflict; do not change learner scheduling in a verification-only task.

### `CONFLICT-017`: Automatic Credential-Free Linked-Session Recovery vs Publishable-Key Boundary

- **Conflicting sources**: Plan `T-10` (`P1-DEBT-01`) calls for automatic credential-free Web session recovery when the linked Extension is unavailable and the Web access token expires. `AGENTS.md` section 6 forbids introducing `SUPABASE_SERVICE_ROLE_KEY` into `apps/web` or `apps/ext`, and Supabase publishable-key Auth rotates single-use refresh tokens without a credential-free session-fork API.
- **Impact**: Reusing a shared refresh token independently on Web while the Extension is offline risks refresh-token reuse revocation across both surfaces; minting a second independent session on `continueWithExtension` is impossible without user credentials or privileged server auth.
- **Owner and guardrail**: `FEAT-001` and security maintainers. Retain the explicit Web re-sign-in and same-account relinking path (`AC-001-07`) and standalone Web refresh (`standalone-session.ts`) until an approved OAuth/SSO or backend-managed independent session architecture is specified.

### `CONFLICT-016`: Shared Dictionary Cache Write Trust

- **Conflicting sources**: The supplied plan T-14b proposes writing provider responses to shared `senses` and `pronunciations` as a read-through cache. `docs/architecture/data-model.md` section 3.1 and `supabase/migrations/20261026000000_learning_center.sql` restrict direct lexical writes; `AGENTS.md` section 6 forbids service-role credentials in the Web runtime. `/api/dictionary` in `apps/web/src/features/dictionary/server.ts` also accepts anonymous requests.
- **Impact**: An anonymous or authenticated public RPC that accepts purported provider content could allow arbitrary clients to poison shared definitions. The current publishable-key runtime has no credential that distinguishes a genuine upstream response from a direct RPC invocation.
- **Owner and guardrail**: `FEAT-002` and data-model maintainers. Retain provider lookups and existing lexical-table restrictions until a trusted ingestion mechanism and cache ownership/TTL contract are specified. Do not expose a general shared-cache write RPC or introduce a service-role key into the Web app.

### `CONFLICT-013`: Preference Patch Validation

- **Conflicting sources**: The supplied plan T-11 proposes accepting valid fields from a partly invalid patch; `docs/features/FEAT-007-user-preferences-and-learning-overview/spec.md:78` requires rejection of the entire invalid patch.
- **Resolution**: On 2026-11-19 the user delegated the choice. Preserve the documented atomic contract to avoid silently losing updates; unknown keys continue to be stripped. T-11's partial-acceptance behavior is not implemented.

### `CONFLICT-014`: Transcript Track Quota

- **Conflicting sources**: The supplied plan T-14b proposes 15 tracks; `docs/features/FEAT-005-youtube-learning-studio-and-captions/spec.md:100` and `REQ-016` specify eight with oldest-track eviction.
- **Resolution**: On 2026-11-19 the user delegated the choice. Preserve the existing eight-track behavior; a future cloud implementation must keep that rule unless product changes it.

### `CONFLICT-015`: Mastered Interval Threshold

- **Conflicting sources**: The supplied plan T-14a proposes a uniform 14-day threshold, while `docs/features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md` documents grade-specific 10-day Easy and 14-day Hard/Good thresholds implemented in SQL and TypeScript.
- **Impact and owner**: Changing the threshold changes learner progress classification. `FEAT-004` / product owns the rule; preserve the existing thresholds pending a separately specified product change.

### `CONFLICT-011`: Transcript Import Limits in Remediation Plan

- **Status**: `resolved` — on 2026-11-03 the user confirmed keeping the existing limit of 500 cues and strictly increasing start timestamps.
- **Evidence**: The user-supplied 2026-11-02 remediation plan, task `REM-12` (attachment `Pasted text.txt:1255`), proposes accepting 2,000 captions and equal start times (by merging or adjusting them). [`BR-YT-001`](../product/requirements.md#captions-and-site-access) and the [Studio import rules](../features/FEAT-005-youtube-learning-studio-and-captions/spec.md#9-business-rules) require at most 500 captions and strictly increasing start times. `apps/web/src/features/learning-center/captions.ts:34` and `:105-109` enforce the existing rule.
- **Impact**: Some long or roll-up subtitle files cannot be imported. Automatically altering timings or increasing limits without an agreed contract could change persisted transcript behavior and exceed existing transfer/storage assumptions.
- **Resolution and guardrail**: Preserve the 500-cue limit and strictly increasing starts; do not merge or adjust duplicate starts. Flexible timestamp syntax is independent of this decision. `apps/ext/tests/learning-center.test.ts` checks the 500/501 boundary and duplicate-start rejection for import and draft validation.

---

### `CONFLICT-010`: Chrome Storage Drops Undefined Session Default

- **Status**: `resolved` — the existing offline-sync and ownerless-import requirements determine the intended behavior.
- **Evidence**: Chrome removed `session: undefined` from the defaults passed to `chrome.storage.local.get`, so sync could treat an authenticated user as signed out while queue entries remained pending. Earlier in-memory mocks preserved the undefined property and missed the discrepancy.
- **Resolution**: `apps/ext/src/features/vocabulary/background.ts` and `apps/ext/src/features/auth/background.ts` explicitly request the session key in a key array. The vocabulary sync mock now models Chrome's serialization; `apps/ext/tests/cross-surface.test.ts` and `scripts/testing/browser/test-phase-2a-browser.ts` cover replay after worker restart.

---

### `CONFLICT-001`: SM-2 `easy` Grade Interval Formula Divergence Between TS and SQL

- **Status**: `resolved` — human confirmed PostgreSQL behavior, including 7 days for `reps = 1`, `intervalDays = 1`, `easeFactor = 2.50`, on 2026-10-28.
- **Historical discrepancy**: TypeScript used `(prevInterval || 2)` and returned 4 days; SQL uses `greatest(interval_days, 2)` and returns 7 days. TypeScript also lacked SQL's ease-factor cap of 9.99.
- **Resolution**: `packages/shared/src/srs/index.ts` now follows `public.review_vocab` for the minimum interval and ease cap. Existing stored schedules are not rewritten. Web and Extension previews use the shared function.
- **Evidence**: Paired cases in `packages/shared/tests/shared.test.ts` and `supabase/tests/learning_center.sql` cover the seven-day result and ease cap.

---

### `CONFLICT-009`: SM-2 Floating-Point Rounding Diverges From SQL Numeric

- **Status**: `resolved` — human confirmed PostgreSQL numeric rounding as the intended behavior on 2026-10-28.
- **Historical discrepancy**: binary floating-point multiplication could round `good` and `easy` intervals one day below SQL numeric arithmetic.
- **Resolution**: Shared TypeScript computes intervals from integer hundredths of ease before rounding, matching PostgreSQL for the recorded cases without changing existing stored schedules.
- **Evidence**: TypeScript and SQL tests both check `good` with interval 25/ease 2.30 → 58 days and `easy` with interval 175/ease 8.20 → 1866 days.

---

### `CONFLICT-012`: Editing a Word's Surface Form and Vocabulary Identity

- **Classification**: Product rule discrepancy (`observed`)
- **Conflicting sources**: The supplied implementation plan, `TASK-004`, requests editing `word` and enforcing uniqueness on `(user_id, lower(word), target_language)` in `vocabulary_entries`. The existing model instead stores `public.vocabs` and defines identity by `(user_id, lexeme_id, target_language_code)`; a lexeme is identified by `(language_code, lemma_key, part_of_speech)` (`docs/product/requirements.md`, `BR-VOCAB-001`; `supabase/migrations/20261026000000_learning_center.sql`, `uq_lexeme_identity` and vocab uniqueness). Multiple forms may belong to one lexeme (`apps/ext/tests/vocabulary-api.test.ts`, `batch save retains every form of one lexeme`).
- **Canonical owner**: `FEAT-003` / product and data-model maintainers.
- **Impact**: The proposed surface-form uniqueness rule would reject currently valid distinct lexical entries and cannot be made race-safe without a database change.
- **Resolution**: On 2026-11-03 the user directed surface-form edits to retain the existing lemma and lexeme identity. The submitted form is registered using `ensure_lexemes`; changing source language or part of speech selects the corresponding lexeme using the retained lemma. Existing `(user_id, lexeme_id, target_language_code)` uniqueness remains authoritative; collisions return HTTP 409 and review scheduling is retained.

---

### `CONFLICT-002`: Translation Character Limit Mismatch (`1,000` in Extension Selection vs `2,000` in API & Shared Catalog)

- **Classification**: Contract Discrepancy (`Observed`)
- **Conflicting Sources**:
  1. `packages/shared/src/constants/index.ts:21`: `TRANSLATION_ENGINE_CATALOG` specifies `maxChars: 2000` for all 5 engines, and `apps/web/src/features/translation/server.ts:5` sets `MAX_TEXT_LENGTH = 2000` (and `translateCaption` in `apps/ext/src/features/translation/background.ts:323` allows `source.length <= 2000`).
  2. `apps/ext/src/content/web/index.ts:407` and `apps/ext/src/features/translation/background.ts:281`: Web text selection (`translateSelection`) enforces `text.length <= 1000` (`"Select up to 1,000 characters and check the language settings."`), while sentence saving (`save-selection-sentence`) allows up to `2,000` characters (`apps/ext/src/features/vocabulary/sentences.ts:12`).
- **Canonical Owner**: `FEAT-002` & `FEAT-006`.
- **Impact**: Selecting 1,001–2,000 characters on a webpage is ignored/rejected by the extension even though `/api/translate` and `/api/sentences` support up to 2,000 characters.
- **Resolution**: The user directed the limit be raised to 2,000 characters on 2026-11-03. `MAX_SELECTION_TRANSLATION_CHARS` now governs both the content script and background validation; boundary coverage is in `apps/ext/tests/extension.test.ts`.

---

### `CONFLICT-003`: `siliconflowModel` Preference Key Validated in Shared Schema Enhanced Set but Absent from UI

- **Classification**: Incomplete Wiring (`Observed`)
- **Conflicting Sources**:
  1. `packages/shared/src/preferences/index.ts:61`: `ALLOWED_PREFERENCE_KEYS` includes `"siliconflowModel"`.
  2. The historical gap was that neither UI nor client translation requests used the stored value.
- **Canonical Owner**: `FEAT-007` (`docs/features/FEAT-007-user-preferences-and-learning-overview/spec.md`).
- **Resolution**: Web `/settings` now exposes the model; Web and Extension translation requests use the synchronized setting. The Extension also preserves explicit request model overrides.
- **Agent Guardrail**: Keep `"siliconflowModel"` in `ALLOWED_PREFERENCE_KEYS` for backward compatibility.

---

### `CONFLICT-004`: `bilingualParagraphMode` Preference Key Validated in Shared Schema but Unimplemented

- **Classification**: Unimplemented Preference (`Observed`)
- **Conflicting Sources**:
  1. `packages/shared/src/preferences/index.ts:77`: `ALLOWED_PREFERENCE_KEYS` includes `"bilingualParagraphMode"`, tested in `packages/shared/tests/shared.test.ts:248`.
  2. `apps/ext/src/content/web/index.ts` and `apps/web/src/`: No code references `bilingualParagraphMode`.
- **Canonical Owner**: `FEAT-006` / `FEAT-007`.
- **Impact**: The preference key is accepted by `sanitizePreferenceSettings()` (and required by `shared.test.ts`), but full-paragraph inline bilingual rendering on web pages is not implemented (see [web selection scope](../features/FEAT-006-web-page-highlighting-and-selection-bubble/spec.md#19-known-gaps)).
- **Agent Guardrail**: Do not remove `"bilingualParagraphMode"` from `ALLOWED_PREFERENCE_KEYS` (doing so breaks `packages/shared/tests/shared.test.ts:248`), and do not claim paragraph-level webpage translation is implemented.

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

### `CONFLICT-006`: `@vocamori/ui` React Component Library Is Tested in Isolation but Bypassed by App Views

- **Classification**: Architectural Drift (`Observed`)
- **Observed adoption**: Web Studio and Popup share `DeckSaveControl` and lookup presentation in `packages/learning-ui`. Web and Extension use the same Undo notices. Recall and the Side Panel use generic `@vocamori/ui` search, filter and empty-state primitives. Shadow roots load the shared tokens and their scoped styles.
- **Canonical Owner**: `DOC-ARCH-001` / `DOC-STD-001`. See the [UI standard](../standards/ui.md#component-composition) for component review guidance.
- **Remaining drift and impact**: Other app-owned controls, such as Recall's Deck rename/delete dialogs and the Popup settings selects, still use local markup. Shared component changes reach the views that import the corresponding component.
- **Implementation boundary**: React props carry data, presentation state, labels, and callbacks. Each app owns its APIs, preferences, and storage. The content scripts own the site/player integration.

---

### `CONFLICT-007`: `README.md` Migration Count and Missing `docs/` Links (`Resolved`)

- **Classification**: Stale Documentation (`Observed` → `Resolved`)
- **Details**: `README.md` originally stated _"Schema mới có hai phiên bản: `20261025000000_core_v1.sql` và `20261026000000_learning_center.sql`"_ (omitting `20261027000000_deck_management.sql` and `20261028000000_vocab_sync_and_crud.sql`) and linked to missing status and navigation documents in the repository archive.
- **Resolution**: The original fix restored both documents and corrected the migration count. The [documentation hub](../README.md) now links to [migrations](../../supabase/migrations/) and [feature specifications](../features/) directly.

---

### `CONFLICT-008`: GitNexus Skills Reference `.gitnexus/` Runner Absent in Clean Checkout (`Resolved`)

- **Classification**: Tooling Environment Gap (`Observed` → `Resolved`)
- **Details**: `.agents/skills/gitnexus-*/SKILL.md` instruct agents to run `node .gitnexus/run.cjs` or query `gitnexus://` MCP resources, while `.gitignore` excludes `.gitnexus/`.
- **Resolution**: [Agent instructions](../../AGENTS.md) describe optional GitNexus use and discovery via the [documentation hub](../README.md) and repository search.
