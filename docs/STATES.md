---
id: DOC-STATES-001
title: Lingora Implementation State, Scope Boundaries & Known Limitations
type: status-report
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: partial
evidence_level: observed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-PROD-001
  - DOC-PROD-003
  - DOC-CONFLICTS-001
---

# `docs/STATES.md` — Implementation States & Known Limitations

This document (linked directly from [`README.md`](../README.md) as `docs/STATES.md`) provides an evidence-backed inventory of what is fully implemented, what is intentionally out of scope, and what remains incomplete or limited in the current Lingora prototype.

---

## Phase 1 Closure — Quick Wins & Trust Repair (2026-10-28)

**Decision:** Phase 1 is **closed with recorded debt**. This closes the implementation cycle; it does not assert that every original acceptance criterion or KPI was achieved. No further Phase 1 code is being implemented under this closure decision. The scoped P02 global due review, P04 SM-2 parity (`CONFLICT-001` and `CONFLICT-009`), and the first P07 Quiz/YouTube fixes are implemented. P01 and P03 have working implementations with the following outstanding work:

| Debt ID | Scope and observed gap | Closure condition for a later work item | Owning spec |
| :--- | :--- | :--- | :--- |
| `P1-DEBT-01` | **P01 session availability:** A linked Web session can use its unexpired access token while the Extension is unavailable. Once it expires, the user must reconnect the Extension or explicitly sign in again on Web. Automatic credential-free recovery has not been implemented. If browser storage or a parseable session ID is unavailable, a queued Extension sign-out also cannot be guaranteed. | Agree on a safe cross-context session design and demonstrate recovery after access-token expiry without reusing a stale rotated refresh token; verify account isolation and sign-out when the Web tab is reopened. Until then, retain the explicit recovery path. | [`FEAT-001`](features/FEAT-001-auth-and-session/spec.md) |
| `P1-DEBT-02` | **P03 interface coverage:** `uiLanguage` and the shared English/Vietnamese catalog are implemented, but a complete audit of dynamic UI, error messages, empty states, tooltips, accessible names and locale formatting across Web, Popup, Side Panel and content scripts has not been completed. Some API errors may still be shown verbatim. | Inventory all UI text sinks, localize remaining application text and errors, then verify both languages and live switching on every surface while preserving learner and provider content. | [`FEAT-007`](features/FEAT-007-user-preferences-and-learning-overview/spec.md) |
| `P1-DEBT-03` | **P01 browser verification:** The bridge has unit tests and a packaged Chromium fixture that verifies the linked owner after an MV3 worker restart. Interrupted bridge requests, token rotation, deferred sign-out and same-account replacement remain open in the browser matrix. | Extend the worker-restart browser scenario to cover interrupted bridge, token rotation, deferred sign-out and same-account replacement. | [`FEAT-001`](features/FEAT-001-auth-and-session/spec.md) |

The roadmap's **65% fewer actions** and **first-session completion above 85%** are post-release product measures. No analytics baseline or production cohort exists in this repository, so neither KPI is marked achieved by this closure. Saved-sentence SRS, per-grade review history, the YouTube caption bridge, and advanced Quiz distractors remain outside Phase 1.

---

## Phase 2A — Cross-Surface Cohesion (2026-10-29)

The caption handoff, Deck Picker, Add Vocab auto-fill, rejected-sync Inspector and five-second Undo have been implemented. Handoff captions cover only lines observed during the current YouTube session and use estimated timing. Automated Chrome smoke tests exercise the packaged Extension, Studio, worker restart, selected Deck, Inspector and Web Undo/auto-fill; broader UI and localization coverage remains tracked in the feature specs and traceability matrix. Phase 1 debts remain open.

Staged word deletions use a server revision to preserve records updated before deletion commits; legacy pending deletions without a revision are restored safely. An offline save on another surface cannot be observed until it syncs, so a save arriving after deletion can recreate the word without its prior SRS history. See the known gaps in [`FEAT-003`](features/FEAT-003-vocabulary-decks-and-sync/spec.md).

The Web and Extension architecture migration passed 27 Phase 2A Chromium scenarios against a production Web build and local Supabase fixtures. The scenarios include queued saves and keyboard Undo in the Shadow DOM card, Side Panel practice and Undo, Web reload recovery, account switching and caption handoff. Live YouTube, microphone capture and the broader cross-device cases remain open in the [traceability matrix](operations/traceability.md#cross-application-ownership-and-coverage).

## 1. Module & Surface Implementation Matrix

| Surface / Module | Path | Implementation State | Evidence & Notes |
| :--- | :--- | :--- | :--- |
| **Landing & Interactive Demo** | `apps/web/src/app/page.tsx` | `existing` (`observed`) | Uses browser-local sample data (`lingora-demo-saved-words` in `localStorage`). A signed-in user can explicitly import individual preview words; no sample is imported automatically. Includes Sign-In / Sign-Up modal redirecting to `/home`. |
| **Learning Center Dashboard** | `apps/web/src/app/home/page.tsx` | `existing` (`observed`) | Displays real account metrics from `public.learning_overview()` RPC (`wordCount`, `dueCount`, `newCount`, `sentenceCount`, `deckCount`, `masteredCount`, `reviewsLast7Days`, and 12 recent activity events). |
| **Learning Path Chooser** | `apps/web/src/app/learning/page.tsx` | `existing` (`observed`) | Authenticated hub linking to `/learning/youtube` and `/learning/vocab`. |
| **Vocabulary & SRS Workspace** | `apps/web/src/app/learning/vocab/page.tsx` | `partial` (`observed`) | Deck CRUD, word search/filter/sort, Saved Sentences, four study modes, and recent per-grade Activity for the selected Deck. Activity follows the word's current Deck and deletion cascades review history. |
| **YouTube Catalog & Studio** | `apps/web/src/app/learning/youtube/**` | `existing` (`observed`) | Lists 5 recommended videos, including two curated NASA tracks. Other videos use user-imported transcripts or partial captions explicitly handed off from the Extension. Supports up to 8 saved browser tracks per user. |
| **Legacy Web Routes (`/vocabs`, `/sentences`, `/decks`)** | Removed from `apps/web/src/app/` | `superseded` (`observed`) | Per `README.md`, standalone pages `/vocabs`, `/sentences`, and `/decks` were removed and consolidated into `/learning/vocab`, while API routes `/api/words`, `/api/sentences`, and `/api/decks` remain active. |
| **Chrome Extension MV3** | `apps/extension/` | `existing` (`observed`) | WXT-built Manifest V3 extension with Background Service Worker, HTTP(S) Web Content Script, YouTube Content Script, Action Popup (`popup.html`), and Vocabulary Side Panel (`vocabulary.html`). The YouTube overlay is restricted to valid watch pages and the main player; preview cards, miniplayer, and Picture-in-Picture are excluded per [`FEAT-005`](features/FEAT-005-youtube-learning-studio-and-captions/spec.md). Automated fixture coverage is added; live YouTube Chrome acceptance remains pending. |
| **Shared Domain Package** | `packages/shared/` | `existing` (`observed`) | Pure TypeScript domain modules, including the new `i18n` catalog, with zero runtime dependencies. |
| **Shared UI Design System** | `packages/ui/` | `partial` (`observed`) | Tokens (`tokens.css`) are consumed by both `apps/web` and `apps/extension`. React components (`Button`, `Card`, `Dialog`, `Tabs`, `Logo`, etc.) are implemented and unit-tested in `packages/ui/tests/ui.test.cjs`, though `apps/web` and `apps/extension` currently use custom CSS/DOM markup in most views rather than importing all `@lingora/ui` React components. |
| **Shared Learning Presentation** | `packages/learning-ui/` | `existing` (`observed`) | Deck/save and lookup presentation in Studio and Popup. Undo notices in Web, Extension Popup, Side Panel and the injected word card. Review-grade controls in Recall and Side Panel Study. |
| **Database Schema & RPCs** | `supabase/migrations/` | `existing` (`observed`) | 10 ordered migrations (`20261025000000` through `20261124000000`) establish OntoLex-Lemon, user data, RLS, and RPCs, including vocabulary revisions, atomic preference merges, cloud transcripts, and sentence SRS. |

---

## 2. Explicit Scope Boundaries & Intentional Non-Features (`Observed`)

1. **No Automatic YouTube Caption Scraping in Web Studio**:
   - **Evidence**: `README.md` (*"Ứng dụng không tự tải phụ đề từ YouTube cho URL bất kỳ"*), `apps/web/src/features/learning-center/captions.ts:104` (*"Parse a user-provided SRT/VTT track; no YouTube caption endpoint is contacted"*).
   - **Behavior**: Only the two NASA videos load pre-bundled VTT tracks automatically. Other videos use pasted/uploaded captions or an explicit Extension handoff containing only previously observed DOM captions.
2. **Supported Learning Sources**:
   - **Evidence**: `README.md`, `apps/extension/wxt.config.ts`.
   - **Behavior**: Learning sources are strictly limited to (a) YouTube watch videos (`https://www.youtube.com/watch?v={id}` with a detected main player in the Extension, or `/learning/youtube/[id]` in the Web app) and (b) selected text / page vocabulary on standard `http://*/*` and `https://*/*` web pages. YouTube preview cards, miniplayer, and Picture-in-Picture are not Extension learning sources. Browser internal pages (`chrome://*`, `about:*`, Chrome Web Store) and PDFs without DOM text selection are unsupported.
3. **Shadowing Evaluation Measures Transcript Text Match Only (Not Acoustic Pronunciation)**:
   - **Evidence**: `apps/web/src/features/learning-center/YouTubeStudio.tsx:517` (*"This compares words in the transcript, not pronunciation or fluency"*), `packages/shared/src/practice/index.ts:102`.
   - **Behavior**: `evaluateShadowingAttempt()` aligns the browser Web Speech API transcript (or user-typed transcript) against the expected subtitle cue using Levenshtein token similarity. It does not perform acoustic phoneme or prosody scoring.
4. **OntoLex-Lemon Dictionary Tables Are Not Yet Populated by External Dictionary Lookups**:
   - **Evidence**: `supabase/migrations/20261026000000_learning_center.sql` defines `pronunciations`, `senses`, `sense_glosses`, `sense_translations`, `sense_examples`, and `example_translations`, and grants `SELECT` to `authenticated`. However, `apps/web/src/features/dictionary/server.ts` fetches live definitions from `https://api.dictionaryapi.dev/api/v2/entries/en/{candidate}` without caching senses into those Postgres tables; currently only `languages`, `lexical_sources`, `lexemes`, and `forms` are actively written via `ensure_lexemes()` when saving/updating user vocabulary.

---

## 3. Known Technical Limitations & Operational Constraints (`Observed`)

**2026-11-24 improvement plan status:** Audio proxy hardening (`T-01`), Upstash shared-store rate limiting (`T-02`), restricted vocabulary writes via RPC (`T-03`), release archive safeguards & HSTS/CSP report-only (`T-04`), constrained modals & in-app confirmations (`T-05`), WCAG contrast & `<html lang>` sync (`T-06`), route-scoped `youtube-learning.css` & `next/font` (`T-13a`), Learning Center theme toggle & unified Shadow DOM/study tokens (`T-07`), CJK practice scoring (`T-09`), atomic preference validation (`T-11` / `CONFLICT-013`), sync mutex & owner-scoped Studio transfer (`T-12`), server scan-loop caps & paginated vocabulary browsing (`T-13b`), recent review Activity (`T-14a`), and owner-scoped Recall settings sync + cloud-synced YouTube transcripts (8-track quota per `CONFLICT-014`) + Sentence SRS (`T-14b`) are implemented and awaiting verification pass. Remaining open/blocked items: CSP stays report-only until preview validation (`T-04`), Extension visual baselines (`T-15a`), full typed-key i18n audit (`T-08` / `P1-DEBT-02`), uniform mastery threshold (`CONFLICT-015`), shared OntoLex cache write trust (`CONFLICT-016`), and automatic credential-free linked-session recovery (`CONFLICT-017` / `P1-DEBT-01`).

- **2026-11-03 remediation verification:** Automated unit and integration tests cover additional offline deck synchronization, caption parsing and content-card cases. The authenticated browser smoke and layout fixtures pass with locally supplied Chromium runtime libraries. Translation-provider throttling, multi-device Chrome sync quota, physical microphone behavior and real-GPU landing performance still require real-environment checks. The user confirmed retaining the 500-cue import limit and strictly increasing start timestamps, resolving [`CONFLICT-011`](operations/conflicts.md#conflict-011-transcript-import-limits-in-remediation-plan).
- **Landing performance measurement:** Headless Chromium with software rendering captured the full page in approximately 552 ms at 1440×900; the observed scroll rate was approximately 46 FPS. This does not verify the target of a stable 60 FPS on a real GPU.

- **2026-11-02 browser verification**: The Deck multi-selection, mixed-mode session, custom length, and updated Extension layout scenarios have automated tests, but the opt-in Chromium smoke tests could not complete in this environment because Chromium did not start. Re-run `pnpm test:audit-layout:browser` and `pnpm test:phase2a:browser` in an environment with working Chromium and the local Supabase stack.

**Audit follow-up (2026-11-02):** Repeated Active Recall masking (`LNG-017`), copy feedback (`LNG-N01`) and legacy default Deck casing (`LNG-N02`) have regression coverage. Popup and Studio layout fixes (`LNG-005`, `LNG-016`) were checked previously with production popup markup and a Studio style fixture. Deck/word actions (`LNG-009`–`LNG-011`) were exercised in an earlier authenticated Chromium test. The later implementation adds the requested icon, UX, batch, study-session and preference changes (`LNG-001`–`LNG-008`, `LNG-012`–`LNG-015`); the browser verification limitation above applies to that newer implementation. Whether Recall should also mask inflected variants remains an open product question.

**SRS parity:** The shared TypeScript scheduler now follows the confirmed PostgreSQL minimum Easy interval, ease cap and decimal rounding. Paired TypeScript/SQL cases cover the resolved [`CONFLICT-001`](operations/conflicts.md#conflict-001-sm-2-easy-grade-interval-formula-divergence-between-ts-and-sql) and [`CONFLICT-009`](operations/conflicts.md#conflict-009-sm-2-floating-point-rounding-diverges-from-sql-numeric).

**Linked-session availability (`P1-DEBT-01`):** When the linked Extension is unavailable, Web requests can use an unexpired access token. If it expires, the user can reconnect the Extension or explicitly sign in again on Web; the newly verified session is linked to the Extension when it reconnects. Automatic credential-free fallback remains unavailable. Web sign-out while the Extension is unavailable queues a token-free, session-specific request and retries on Web reload or focus; if browser storage or a parseable session ID is unavailable, separate sign-out is still required.

**Interface localization is incomplete (`P1-DEBT-02`):** `uiLanguage` is persisted and selected Web navigation, review actions, Popup controls, and word-card text use the catalog. Additional dynamic Popup, Side Panel, word-card, and YouTube HUD labels update on language changes while preserving user-entered text; full interface coverage has not yet been independently verified.

1. **External Free Provider Dependency & Rate Limits**:
   - Translation relies on public/free upstream endpoints (`translate.googleapis.com`, `api.mymemory.translated.net`, `lingva.ml`, `translate.plausibility.cloud`, `clients5.google.com`) and optional `SILICONFLOW_API_KEY`.
   - English dictionary lookup relies on `api.dictionaryapi.dev`. Availability, latency, and translation quality depend on these external services (`README.md`).
2. **Optional Shared API Rate Limiting**:
   - `apps/web/src/lib/rate-limit.ts` uses Upstash Redis for shared rate limits only when both REST variables are configured. Otherwise it uses an in-process `Map` (`MAX_BUCKETS = 5000`, 60-second window: 30 req/min for `/api/auth/session`, 120 req/min for translation, dictionary lookup and dictionary audio). In serverless deployments, in-memory counters are per instance and reset on restart or eviction.
   - A configured but unavailable Redis store returns HTTP 503 in production; development falls back to memory. The production outage policy remains open in [`CONFLICT-018`](operations/conflicts.md#conflict-018-rate-limit-store-outage-policy).
3. **Local and Cloud Storage for Custom YouTube Transcripts & Deck Study Settings**:
   - Web Studio stores imported tracks under the owner-scoped `lingora-youtube-transcripts-v1:{userId}` key and syncs through `/api/transcripts` when authenticated. The local and cloud stores each enforce an eight-track limit. Studio distinguishes browser and account copies and waits for the account removal response before clearing the browser copy in the cloud-backed flow. `CONFLICT-020` tracks feature specification wording.
   - Per-Deck Recall study preferences sync through `public.user_preferences` with owner-scoped local pending records. Unowned legacy `lingora-recall-settings-v1` data is not automatically assigned to an account. When browser Web Locks are unavailable, updates remain local and the interface reports a sync warning; simultaneous edits to the same Deck from separate devices use last-arrival-wins semantics.
4. **SM-2 Calculation Dual Implementation (Parity Verified)**:
   - SM-2 review progression uses matching SQL and shared TypeScript arithmetic, with PostgreSQL authoritative for confirmed reviews. Existing schedules are not rewritten.
5. **Rejected Offline Sync Items Inspection**:
   - HTTP `400` word, edit and sentence entries are isolated in `chrome.storage.local.rejectedSyncItems`. The Side Panel Inspector lets the current owner inspect, repair, retry, copy or clear them; retries first enter the matching offline queue.


**UI verification on local fixtures.** Web entry screens, dashboard, learning choices, Decks, Saved Sentences, Settings, and Studio were exercised in Chromium. Mobile checks included a 320 px viewport, English and Vietnamese controls, keyboard focus, loading and retry, and transcript removal failure. Packaged Extension checks covered offline vocabulary, incremental rendering, Study, the selection card, and the YouTube HUD on controlled fixtures. The full Chromium smoke also passed against disposable local Supabase accounts, including caption handoff, lookup and save, worker restart, cross-surface Undo, vocabulary and Deck mutations, sentence Undo, and account isolation.

**Extension practice.** Chromium with a controlled player confirmed that Dictation and Shadowing retain the draft, focus, selection, scoring target and replay position across caption changes and gaps. The learner can choose a new cue explicitly. On live YouTube, the BBC (`rvZWLTtEyoU`), TED (`JnfBXjWm7hc`) and Computerphile (`-5wpm-gesOY`) videos played with English CC enabled. The player received HTTP 200 responses with zero-byte bodies for the caption requests, and no native caption lines appeared. The BBC result occurred in Chrome both with and without Lingora installed. Manual acceptance remains pending until two successive native captions render and the draft can be checked across that transition. Web microphone use and a manual screen-reader pass remain pending.

**Shared UI adoption.** Studio and Popup lookup results use shared Deck selectors and save buttons. Recall and the Side Panel use shared search controls and empty-state text, with shared status selection in Recall and scope buttons in the Side Panel. The web-page bubble and YouTube HUD load token CSS in their existing Shadow DOM. The remaining adoption scope is tracked in [`CONFLICT-006`](operations/conflicts.md#conflict-006-lingora-ui-react-component-library-is-tested-but-largely-bypassed-by-web-and-extension-views).

**Remaining performance work.** Studio saved-item lists still traverse account pages when the corresponding list is loaded. The UI isolates and cancels these requests, and a video-scoped API read remains a performance follow-up.
