---
id: DOC-STATES-001
title: Lingora Implementation State, Scope Boundaries & Known Limitations
type: status-report
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-27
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

## 1. Module & Surface Implementation Matrix

| Surface / Module | Path | Implementation State | Evidence & Notes |
| :--- | :--- | :--- | :--- |
| **Landing & Interactive Demo** | `apps/web/src/app/page.tsx` | `existing` (`observed`) | Uses browser-local sample data (`lingora-demo-saved-words` in `localStorage`). Does not write to the user's cloud vocabulary. Includes Sign-In / Sign-Up modal redirecting to `/home`. |
| **Learning Center Dashboard** | `apps/web/src/app/home/page.tsx` | `existing` (`observed`) | Displays real account metrics from `public.learning_overview()` RPC (`wordCount`, `dueCount`, `newCount`, `sentenceCount`, `deckCount`, `masteredCount`, `reviewsLast7Days`, and 12 recent activity events). |
| **Learning Path Chooser** | `apps/web/src/app/learning/page.tsx` | `existing` (`observed`) | Authenticated hub linking to `/learning/youtube` and `/learning/vocab`. |
| **Vocabulary & SRS Workspace** | `apps/web/src/app/learning/vocab/page.tsx` | `partial` (`observed`) | Full Deck CRUD, word search/filter/sort,Saved Sentences tab (`?tab=sentences`), and 4 study modes (`flashcard`, `recall`, `dictation`, `quiz`). **Limitation**: Sidebar `Activity` tab shows recently reviewed words (`lastReviewedAt` + `reps`), but notes: *"Lịch sử chi tiết từng mức đánh giá chưa có trong dữ liệu trả về của API"* (`RecallDeckWorkspace.tsx:419`). |
| **YouTube Catalog & Studio** | `apps/web/src/app/learning/youtube/**` | `existing` (`observed`) | Lists 5 recommended videos (`youtube-recommendations.ts`). Two NASA videos (`l_hKP_WhKi4`, `pcOxhdu5gh8`) include curated WebVTT files in `apps/web/public/lessons/`. All other videos require user-pasted or uploaded SRT/VTT/timestamped text. Supports up to 8 saved browser tracks per user (`MAX_SAVED_TRANSCRIPTS = 8`). |
| **Legacy Web Routes (`/vocabs`, `/sentences`, `/decks`)** | Removed from `apps/web/src/app/` | `superseded` (`observed`) | Per `README.md`, standalone pages `/vocabs`, `/sentences`, and `/decks` were removed and consolidated into `/learning/vocab`, while API routes `/api/words`, `/api/sentences`, and `/api/decks` remain active. |
| **Chrome Extension MV3** | `apps/extension/` | `existing` (`observed`) | WXT-built Manifest V3 extension with Background Service Worker, HTTP(S) Web Content Script, YouTube Content Script, Action Popup (`popup.html`), and Vocabulary Side Panel (`vocabulary.html`). |
| **Shared Domain Package** | `packages/shared/` | `existing` (`observed`) | 8 pure TypeScript domain submodules (`types`, `constants`, `utils`, `vocabulary`, `linguistics`, `practice`, `srs`, `preferences`) with zero runtime dependencies. |
| **Shared UI Design System** | `packages/ui/` | `partial` (`observed`) | Tokens (`tokens.css`) are consumed by both `apps/web` and `apps/extension`. React components (`Button`, `Card`, `Dialog`, `Tabs`, `Logo`, etc.) are implemented and unit-tested in `packages/ui/tests/ui.test.cjs`, though `apps/web` and `apps/extension` currently use custom CSS/DOM markup in most views rather than importing all `@lingora/ui` React components. |
| **Database Schema & RPCs** | `supabase/migrations/` | `existing` (`observed`) | 4 ordered migrations (`20261025000000` through `20261028000000`) establishing OntoLex-Lemon tables, user tables, RLS policies, and 7 `security definer` functions. |

---

## 2. Explicit Scope Boundaries & Intentional Non-Features (`Observed`)

1. **No Automatic YouTube Caption Scraping in Web Studio**:
   - **Evidence**: `README.md` (*"Ứng dụng không tự tải phụ đề từ YouTube cho URL bất kỳ"*), `apps/web/src/features/learning-center/captions.ts:104` (*"Parse a user-provided SRT/VTT track; no YouTube caption endpoint is contacted"*).
   - **Behavior**: In `/learning/youtube/[id]`, only the two NASA videos load pre-bundled VTT tracks automatically. For any other YouTube video ID/URL, the user must paste or upload SRT/VTT or timestamped lines.
2. **Supported Learning Sources**:
   - **Evidence**: `README.md`, `apps/extension/wxt.config.ts`.
   - **Behavior**: Learning sources are strictly limited to (a) YouTube videos (`https://www.youtube.com/*` in the extension or `/learning/youtube/[id]` in the web app) and (b) selected text / page vocabulary on standard `http://*/*` and `https://*/*` web pages. Browser internal pages (`chrome://*`, `about:*`, Chrome Web Store) and PDFs without DOM text selection are unsupported.
3. **Shadowing Evaluation Measures Transcript Text Match Only (Not Acoustic Pronunciation)**:
   - **Evidence**: `apps/web/src/app/learning/youtube/[id]/page.tsx:517` (*"This compares words in the transcript, not pronunciation or fluency"*), `packages/shared/src/practice/index.ts:102`.
   - **Behavior**: `evaluateShadowingAttempt()` aligns the browser Web Speech API transcript (or user-typed transcript) against the expected subtitle cue using Levenshtein token similarity. It does not perform acoustic phoneme or prosody scoring.
4. **OntoLex-Lemon Dictionary Tables Are Not Yet Populated by External Dictionary Lookups**:
   - **Evidence**: `supabase/migrations/20261026000000_learning_center.sql` defines `pronunciations`, `senses`, `sense_glosses`, `sense_translations`, `sense_examples`, and `example_translations`, and grants `SELECT` to `authenticated`. However, `apps/web/src/features/dictionary/server.ts` fetches live definitions from `https://api.dictionaryapi.dev/api/v2/entries/en/{candidate}` without caching senses into those Postgres tables; currently only `languages`, `lexical_sources`, `lexemes`, and `forms` are actively written via `ensure_lexemes()` when saving/updating user vocabulary.

---

## 3. Known Technical Limitations & Operational Constraints (`Observed`)

1. **External Free Provider Dependency & Rate Limits**:
   - Translation relies on public/free upstream endpoints (`translate.googleapis.com`, `api.mymemory.translated.net`, `lingva.ml`, `translate.plausibility.cloud`, `clients5.google.com`) and optional `SILICONFLOW_API_KEY`.
   - English dictionary lookup relies on `api.dictionaryapi.dev`. Availability, latency, and translation quality depend on these external services (`README.md`).
2. **In-Memory API Rate Limiting**:
   - `apps/web/src/lib/rate-limit.ts` uses an in-process `Map` (`MAX_BUCKETS = 5000`, 60-second window: 30 req/min for `/api/auth/session`, 120 req/min for `/api/translate` and `/api/dictionary`). In serverless multi-instance deployments (e.g., Vercel), rate-limit state is per warm instance rather than globally shared across regions.
3. **Browser-Local Storage for Custom YouTube Transcripts & Deck Study Settings**:
   - Custom imported YouTube transcripts are stored in `window.localStorage` under `lingora-youtube-transcripts-v1:{userId}` (capped at `MAX_SAVED_TRANSCRIPTS = 8` tracks per user per browser) and are not synced to Supabase (`apps/web/src/features/learning-center/transcript-storage.ts`).
   - Per-deck Recall study preferences (`order`, `scope`, `mode`, `limit`, `direction`) in `/learning/vocab` are stored in `localStorage` under `lingora-recall-settings-v1` and are not synced to `public.user_preferences` (`RecallDeckWorkspace.tsx:99`).
4. **SM-2 Calculation Dual Implementation (Minor Formula Drift)**:
   - SM-2 review progression is implemented both in TypeScript (`computeSm2Review` in `packages/shared/src/srs/index.ts`) and in PL/pgSQL (`public.review_vocab` in `supabase/migrations/20261026000000_learning_center.sql`). They are identical across all grades except one edge case: when `grade = 'easy'`, `reps > 0`, and `interval_days < 2` (e.g., `interval_days = 1` after a first review), SQL uses `greatest(v_word.interval_days, 2)` whereas TypeScript uses `(prevInterval || 2)`. See [`CONFLICT-001`](operations/conflicts.md#conflict-001-sm-2-easy-grade-interval-formula-divergence-between-ts-and-sql) for full details.
5. **Rejected Offline Sync Items Inspection**:
   - When the extension background worker syncs queued offline words, edits, or sentences and receives HTTP `400`, it isolates the invalid item into `chrome.storage.local.rejectedSyncItems` and displays a banner (`"{rejectedCount} item(s) could not be synced and were kept separately"` in `apps/extension/src/ui/vocabulary.ts:865`), but there is not yet a dedicated UI modal to inspect, fix, or clear `rejectedSyncItems`.
