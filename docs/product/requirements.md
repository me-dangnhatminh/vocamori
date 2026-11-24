---
id: DOC-PROD-003
title: Lingora Master Requirements & Business Rules Catalog
type: requirements
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-001
  - DOC-PROD-002
related_docs:
  - FEAT-001
  - FEAT-002
  - FEAT-003
  - FEAT-004
  - FEAT-005
  - FEAT-006
  - FEAT-007
  - DOC-TRACE-001
---

# `docs/product/requirements.md` — Master Requirements & Business Rules Catalog

This document is the **canonical owner** of all functional requirements (`REQ-XXX`), non-functional requirements (`REQ-NFR-XXX`), and domain business rules (`BR-XXX`) observed in the Lingora repository.

> **Governance Note**: Every requirement and business rule below is grounded in concrete repository evidence (`observed`). Detailed Given/When/Then acceptance criteria (`AC-XXX`) live in the corresponding feature specification (`docs/features/FEAT-XXX-*/spec.md`), and end-to-end code/test mappings live in [`docs/operations/traceability.md`](../operations/traceability.md).

---

## 1. Functional Requirements Catalog (`REQ-XXX`)

### 1.1 Authentication & Session Management (`FEAT-001`)
| ID | Requirement Statement | Feature | Evidence Level | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-001` | The system shall authenticate users via email and password (`sign-in`, `sign-up`), refresh sessions via `refreshToken` (`refresh`), and terminate local sessions (`sign-out`) through `POST /api/auth/session`. | [`FEAT-001`](../features/FEAT-001-auth-and-session/spec.md) | `observed` | `apps/web/src/features/auth/server.ts` |
| `REQ-002` | The Web Learning Center (`LearningCenterContext`) and Chrome Extension (`apiRequest` / `createAuthService`) shall persist sessions locally, proactively refresh access tokens expiring within 60 seconds, and clear stored sessions only on terminal auth status (`400`/`401`), preserving them during transient network/503 outages. | [`FEAT-001`](../features/FEAT-001-auth-and-session/spec.md) | `observed` | `apps/web/src/features/learning-center/session.ts`, `apps/extension/src/shared/api.ts` |
| `REQ-003` | Upon sign-in in the Chrome Extension, the background service worker shall synchronize pending offline words, edits, deletions, sentences, reviews, and preferences, warm the `wordCache`, and broadcast updated highlights to open tabs. | [`FEAT-001`](../features/FEAT-001-auth-and-session/spec.md) | `observed` | `apps/extension/src/features/auth/background.ts` |
| `REQ-023` | The configured Lingora origin shall link a Web session to the Extension, offer one-click continuation in the opposite direction, coordinate refreshes, preserve different accounts until the user chooses, and propagate linked sign-out, including a session-specific retry when Web reconnects. | [`FEAT-001`](../features/FEAT-001-auth-and-session/spec.md) | `observed` | `apps/extension/src/features/auth/background.ts`, `apps/web/src/features/learning-center/LearningCenterContext.tsx` |

Phase 1 closed with [`P1-DEBT-01` and `P1-DEBT-03`](../STATES.md#phase-1-closure--quick-wins--trust-repair-2026-10-28) still open for the broader P01 goal: automatic Web recovery after a linked access token expires while the Extension is unavailable, and automated packaged-Extension worker-restart verification.

### 1.2 Multi-Engine Translation, Dictionary Lookup & Text Analysis (`FEAT-002`)
| ID | Requirement Statement | Feature | Evidence Level | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-004` | The system shall translate text (`1..2000` chars on API and web selection) across 11 supported languages (`vi`, `en`, `ja`, `ko`, `fr`, `es`, `de`, `zh`, `it`, `pt`, `ru`) using 5 selectable engines (`google`, `siliconflow`, `mymemory`, `libretranslate`, `microsoft`) with automatic fallback and optional multi-engine comparison (`compare: true`); the Extension sentence card reports whether copying its translation succeeded. | [`FEAT-002`](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md) | `observed` | `apps/web/src/features/translation/server.ts`, `apps/extension/src/features/translation/background.ts` |
| `REQ-005` | When the Extension cannot reach the Next.js `/api/translate` or `/api/dictionary` endpoints (network `TypeError`), the background worker shall fall back to direct provider requests from the browser extension (`directFallbackTranslate` / `fetchDirectDictionaryApi`). | [`FEAT-002`](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md) | `observed` | `apps/extension/src/features/translation/background.ts:127`, `apps/extension/src/features/dictionary/background.ts:28` |
| `REQ-006` | The system shall look up single English words (`POST /api/dictionary`), trying morphological base-form candidates (`deriveLemmaCandidates`), returning phonetics, US/UK pronunciation variants, up to 3 definitions, lemma, and up to 6 synonyms, while rewriting audio URLs through the `/api/dictionary/audio` proxy. | [`FEAT-002`](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md) | `observed` | `apps/web/src/features/dictionary/server.ts`, `packages/shared/src/linguistics/index.ts` |
| `REQ-007` | Every translation response shall include deterministic source text analysis (`analyzeSourceText`) providing word count, sentence count, estimated CEFR band (`A1-A2`, `B1-B2`, `C1-C2`), up to 5 lemmatized key terms with morphological roles, and detected English grammar patterns. | [`FEAT-002`](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md) | `observed` | `packages/shared/src/linguistics/index.ts:122` |

### 1.3 Vocabulary Shelf, Deck Management & Offline-First Sync (`FEAT-003`)
| ID | Requirement Statement | Feature | Evidence Level | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-008` | The system shall store and retrieve user vocabulary through `/api/words` and `/api/words/[id]`, normalized against shared OntoLex-Lemon `lexemes` and `forms` via `ensure_lexemes` and `upsert_user_vocabs`. Surface edits retain the lemma, preserve review scheduling and follow lexeme-based uniqueness. Listing supports offset and microsecond keyset pagination and `?view=terms`; batch move and immediate delete accept up to 500 IDs scoped to the account. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/web/src/features/vocabulary/server.ts`, `supabase/migrations/20261028000000_vocab_sync_and_crud.sql` |
| `REQ-009` | The system shall support creating, listing (with word counts), renaming, and deleting custom vocabulary Decks (`GET/POST/PATCH/DELETE /api/decks`), enforcing a default `"My words"` deck (including legacy case variants) that cannot be renamed or deleted and moving words from deleted decks into `"My words"`. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/web/src/features/learning-center/decks-server.ts`, `supabase/migrations/20261027000000_deck_management.sql` |
| `REQ-010` | The system shall save, list (with cursor/offset pagination), and delete bilingual context sentences (`GET/POST /api/sentences`, `DELETE /api/sentences/[id]`) with idempotent `clientMutationId` replay and optional YouTube `timestampMs`. Web learners can practice a saved sentence through dictation, with replay, checking, and answer reveal. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/web/src/features/learning-center/sentences-server.ts`, `apps/web/src/features/learning-center/SavedSentencesLibrary.tsx` |
| `REQ-011` | The Chrome Extension shall support offline-first queueing of saved words, word edits, word deletions, saved sentences, and SRS reviews in `chrome.storage.local`, overlaying pending local actions in chronological order over cached remote state and isolating HTTP `400` rejected items into `rejectedSyncItems` so valid items continue syncing. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/extension/src/features/vocabulary/background.ts`, `apps/extension/src/features/learning-center/background.ts` |
| `REQ-012` | The Chrome Extension Side Panel (`vocabulary.html`) shall allow users to filter vocabulary by deck and scope (`Library`, `On page`, `Due`), search words/contexts, edit meaning/context, move words between decks, mark words as Known, and export all saved words as a UTF-8 CSV file. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/extension/src/ui/vocabulary.ts:219` |
| `REQ-026` | The learner shall choose an active Deck before saving a lookup word in the Extension or Web Studio, with account-scoped cached Decks and preference synchronization. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/extension/src/features/vocabulary/save-decks.ts`, `apps/web/src/app/learning/youtube/[id]/page.tsx` |
| `REQ-027` | The Web Add Vocab form shall offer debounced and explicit dictionary/translation auto-fill, preserve user edits, and support saving consecutive words. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx` |
| `REQ-028` | The Side Panel shall let the current owner inspect, repair, retry, copy, and clear rejected word, edit, and sentence sync items. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/extension/src/features/vocabulary/rejected-sync.ts`, `apps/extension/src/ui/vocabulary.ts` |
| `REQ-029` | The learner shall have five seconds to undo individual word and sentence deletions, with a durable owner-scoped pending operation and deferred deletion. | [`FEAT-003`](../features/FEAT-003-vocabulary-decks-and-sync/spec.md) | `observed` | `apps/web/src/features/learning-center/UndoDeletionProvider.tsx`, `apps/extension/src/features/vocabulary/undo-deletion.ts` |

### 1.4 SM-2 Spaced Repetition, Active Recall & Study Workspace (`FEAT-004`)
| ID | Requirement Statement | Feature | Evidence Level | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-013` | The system shall schedule vocabulary reviews using the SM-2 algorithm (`computeSm2Review` in TS and `public.review_vocab` RPC in SQL) across 4 grades (`again`, `hard`, `good`, `easy`), updating `review_stage`, `interval_days`, `ease_factor`, `reps`, `lapses`, `due_at`, and `last_reviewed_at`, recording an idempotent audit row in `public.reviews` keyed by `(user_id, client_mutation_id)`, and previewing each grade with matching TypeScript/SQL arithmetic. | [`FEAT-004`](../features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md) | `observed` | `packages/shared/src/srs/index.ts`, `supabase/migrations/20261026000000_learning_center.sql:399` |
| `REQ-014` | The Web Recall Deck Workspace (`/learning/vocab`) shall support a snapshot of all due words across decks, Quick Learn using saved per-deck settings, a selection of one or more of four study modes, a session limit of 1–500 or all words, and recent per-grade Activity for the current Deck. Active Recall masks every case-insensitive whole-word occurrence in its context (or every matching CJK substring). | [`FEAT-004`](../features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md) | `observed` | `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx` |
| `REQ-015` | The Extension Side Panel (`Practice` tab) shall snapshot the active deck's due/new words at session start (`createPracticeQueue`) and provide 4 interactive practice modes (**Flashcard**, **Cloze**, **Dictation**, and **Reverse Recall**) with live SM-2 interval previews on grade buttons. | [`FEAT-004`](../features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md) | `observed` | `apps/extension/src/ui/vocabulary.ts:641`, `apps/extension/src/ui/practice-queue.ts` |

### 1.5 YouTube Learning Studio, Captions & Extension HUD (`FEAT-005`)
| ID | Requirement Statement | Feature | Evidence Level | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-016` | The Web YouTube Studio (`/learning/youtube` and `/learning/youtube/[id]`) shall provide a catalog of recommended videos (including 2 NASA videos with bundled WebVTT transcripts), allow opening any valid 11-character YouTube video ID/URL, including supported embed, live and shortened URL forms, and allow users to import, preview, edit timings, and save up to 8 SRT/VTT/timestamped transcripts per user in `localStorage` without contacting YouTube caption APIs. | [`FEAT-005`](../features/FEAT-005-youtube-learning-studio-and-captions/spec.md) | `observed` | `apps/web/src/app/learning/youtube/[id]/page.tsx`, `apps/web/src/features/learning-center/captions.ts`, `apps/web/src/features/learning-center/transcript-storage.ts` |
| `REQ-017` | During video playback in Web YouTube Studio, the system shall synchronize the active subtitle cue (`cueIndexForStudyTime`), prefetch translations for nearby cues, support 5 subtitle display modes (`original`, `target`, `bilingual`, `multilingual`, `blur`), playback speed control, auto-pause, cue looping, clickable word lookup/save into the selected active Deck, sentence saving with on-demand translation when needed, and 3 study modes (**Watch**, **Shadowing** with microphone recording & Web Speech transcription, and **Dictation** with progressive word hints), with readable mode and subtitle settings menus on desktop and mobile. | [`FEAT-005`](../features/FEAT-005-youtube-learning-studio-and-captions/spec.md) | `observed` | `apps/web/src/app/learning/youtube/[id]/page.tsx`, `apps/web/src/features/learning-center/use-shadowing-recorder.ts` |
| `REQ-018` | On `https://www.youtube.com/*`, the Chrome Extension content script (`youtube.ts`) shall observe `.ytp-caption-segment`, hide native YouTube captions when active, display an interactive Shadow DOM caption box + HUD + Drawer (`Shadowing`, `Dictation`, `History`), support keyboard shortcuts (`A`/`S`/`D`/`Q`/`R`/`B`) without intercepting input in editable controls or Shadow DOM, segment CJK and Latin captions into clickable words (`segmentCaptionTokens`), pause the video before opening the shared word lookup card (`open-caption-word`), and translate a cue on demand before saving it when no translation is available. | [`FEAT-005`](../features/FEAT-005-youtube-learning-studio-and-captions/spec.md) | `observed` | `apps/extension/src/content/youtube.ts` |
| `REQ-025` | The Extension shall open Web Studio at the current video time and transfer the bounded partial captions observed in the current YouTube session, preserving existing Studio transcripts unless the learner chooses the new track. | [`FEAT-005`](../features/FEAT-005-youtube-learning-studio-and-captions/spec.md) | `observed` | `apps/extension/src/features/learning-center/studio-bridge.ts`, `apps/web/src/features/learning-center/studio-bridge.ts` |

### 1.6 Web Page Highlighting, Hover Card & Selection Bubble (`FEAT-006`)
| ID | Requirement Statement | Feature | Evidence Level | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-019` | On allowed `http(s)` web pages (`siteAllowed`), the Extension content script (`web.ts`) shall highlight saved vocabulary terms (`data-lingora-highlight`) and optional English candidate words (`data-lingora-new-word`) in text nodes using one of 6 configurable styles and custom hex color, while ignoring interactive/code/script elements. | [`FEAT-006`](../features/FEAT-006-web-page-highlighting-and-selection-bubble/spec.md) | `observed` | `apps/extension/src/content/web.ts:340` |
| `REQ-020` | Selecting text or hovering/clicking highlighted words on a web page shall display a Shadow DOM lookup card (compact Word Card for single words; draggable Long Sentence Card with CEFR/key-term chips and sentence saving for multi-word selections), respecting `autoTranslateSelection` and `savedWordHoverTranslation` preferences and tracking per-word lookup counts (`wordLookupCounts`). | [`FEAT-006`](../features/FEAT-006-web-page-highlighting-and-selection-bubble/spec.md) | `observed` | `apps/extension/src/content/web.ts:399` |

### 1.7 User Preferences & Learning Overview (`FEAT-007`)
| ID | Requirement Statement | Feature | Evidence Level | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-021` | The system shall validate, sanitize and synchronize user preferences through `GET/PATCH /api/preferences`, including owner-scoped per-Deck Recall settings, and automatically migrate legacy `book`/`desk` keys. Extension-compatible settings use `chrome.storage.sync`; Recall settings remain in the Web's owner-scoped local storage and the user's cloud preferences. Popup language controls remain usable at narrow extension widths. | [`FEAT-007`](../features/FEAT-007-user-preferences-and-learning-overview/spec.md) | `observed` | `packages/shared/src/preferences/index.ts`, `apps/web/src/features/preferences/server.ts`, `apps/extension/src/features/preferences/background.ts` |
| `REQ-022` | The system shall provide an authenticated dashboard (`GET /api/learning/overview` → `public.learning_overview()` RPC) rendered at `/home`, displaying `wordCount`, `dueCount`, `newCount`, `sentenceCount`, `deckCount`, `masteredCount`, `reviewsLast7Days`, mastery percentage, and the 12 most recent learning activities. | [`FEAT-007`](../features/FEAT-007-user-preferences-and-learning-overview/spec.md) | `observed` | `apps/web/src/app/home/page.tsx`, `supabase/migrations/20261028000000_vocab_sync_and_crud.sql:48` |
| `REQ-024` | The interface shall support a `uiLanguage` preference (`en` or `vi`) independent of translation language; full interface localization remains open as Phase 1 debt `P1-DEBT-02`. | [`FEAT-007`](../features/FEAT-007-user-preferences-and-learning-overview/spec.md) | `observed` | `packages/shared/src/i18n/index.ts`, `apps/web/src/features/learning-center/LanguagePicker.tsx` |

---

## 2. Non-Functional Requirements (`REQ-NFR-XXX`)

| ID | Requirement Statement | Category | Evidence Level | Primary Evidence |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-NFR-001` | Public/expensive API endpoints shall enforce per-IP rate limiting returning HTTP `429` with `Retry-After` headers: `30 req/min` on `POST /api/auth/session`, and `120 req/min` each on translation, dictionary lookup and dictionary audio. A shared Redis store uses a sliding window; production returns 503 if it is unavailable, while local development can use a bounded per-instance fallback. | Security & Reliability | `observed` | `apps/web/src/lib/rate-limit.ts` |
| `REQ-NFR-002` | All user-owned database tables (`user_preferences`, `vocabs`, `decks`, `sentences`, `reviews`) shall enforce Row-Level Security (`(select auth.uid()) = user_id`), and shared dictionary tables shall prohibit direct `INSERT`/`UPDATE`/`DELETE` by `anon` and `authenticated` roles. | Security | `observed` | `supabase/migrations/20261026000000_learning_center.sql`, `supabase/tests/learning_center.sql` |
| `REQ-NFR-003` | All web responses on Vercel shall include security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(self), geolocation=()`). | Security | `observed` | `apps/web/vercel.json` |
| `REQ-NFR-004` | The Chrome Extension build and packaging pipeline (`package_extension.py`) shall verify Manifest V3 permissions (`["storage", "tabs", "sidePanel"]`), verify API origin consistency, and reject packaging if source maps, `.ts`/`.tsx` files, `.env` files, or secrets are present. | Security & Release | `observed` | `apps/extension/scripts/package_extension.py` |

---

## 3. Domain Business Rules & Invariants (`BR-XXX`)

| Rule ID | Domain | Rule Definition (`Observed`) | Canonical Enforcement Location |
| :--- | :--- | :--- | :--- |
| `BR-ARCH-001` | Architecture | `@lingora/shared` has zero runtime dependencies and zero imports from `chrome`, `next`, `react`, `react-dom`, DOM, or `@lingora/*`. | `apps/extension/tests/workspace-boundaries.test.cjs:26` |
| `BR-ARCH-002` | Architecture | `@lingora/ui` has zero imports from `apps/web` or `apps/extension`, and all component CSS classes in `components.css` use the `.lg-` prefix and CSS custom properties. | `packages/ui/tests/ui.test.cjs:33` |
| `BR-ARCH-003` | Architecture | `apps/web` and `apps/extension` never import files from each other. | `apps/extension/tests/workspace-boundaries.test.cjs:48` |
| `BR-ARCH-004` | Architecture | Next.js `/api/**` route handlers export `runtime = "nodejs"` and delegate to `apps/web/src/features/**/server.ts`. | `apps/extension/tests/src-architecture.test.cjs:9` |
| `BR-AUTH-001` | Auth | Email must be `1..254` chars containing `@`; password must be `6..256` chars; `refreshToken` and `accessToken` must be non-empty strings `<= 4096` chars. | `apps/web/src/features/auth/server.ts:20` |
| `BR-AUTH-002` | Auth | Unauthenticated users cannot consume the server's `process.env.SILICONFLOW_API_KEY`; only requests with a verified Bearer token (`userClient(request)`) may use the server key when `engine === "siliconflow"` or `compare === true`. | `apps/web/src/features/translation/server.ts:276`, `apps/extension/tests/learning-center-api.test.cjs:23` |
| `BR-DICT-001` | Dictionary | `/api/dictionary/audio` only proxies `https:` URLs whose hostname is in `ALLOWED_AUDIO_HOSTS` (`api.dictionaryapi.dev`, `ssl.gstatic.com`). | `apps/web/src/features/dictionary/server.ts:2` |
| `BR-VOCAB-001` | Vocabulary | Saved words are deduplicated per user by `(user_id, lexeme_id, target_language_code)` where `lexeme_id` is uniquely identified by `(language_code, lemma_key, part_of_speech)`. Thus, the same word saved for two different target languages (e.g., `vi` and `ja`) shares one `lexeme_id` and creates two distinct `vocabs` rows. | `supabase/migrations/20261026000000_learning_center.sql:216`, `supabase/tests/learning_center.sql:26` |
| `BR-VOCAB-002` | Vocabulary | `upsert_user_vocabs` only overwrites `word`, `deck`, `context`, `url`, `translation`, and `phonetic` when `excluded.saved_at >= vocabs.saved_at` (or when existing optional fields are empty), and never resets existing SRS columns. | `supabase/migrations/20261028000000_vocab_sync_and_crud.sql:25`, `supabase/tests/learning_center.sql:65` |
| `BR-VOCAB-003` | Vocabulary | Ownerless words in `chrome.storage.local.savedWords` remain local until the signed-in user chooses to import them; account-owned queues remain partitioned by `ownerId`. Ownerless sentences retain their existing first-account sync behavior. | `apps/extension/src/features/auth/background.ts`, `apps/extension/tests/extension.test.cjs` |
| `BR-DECK-001` | Decks | Every user always has a default deck `"My words"` (`name_key = 'my words'`). Deck names are case-insensitively unique per user (`1..60` chars, max 500 decks). `"My words"` cannot be renamed or deleted. Deleting a custom deck moves all its words to `"My words"` and resets `activeDeck` to `"My words"` if needed. | `supabase/migrations/20261027000000_deck_management.sql` |
| `BR-DECK-002` | Decks | Updating `user_preferences.settings->'vocabularyDecks'` via `sync_preference_decks()` only inserts new decks and never deletes existing rows in `public.decks`, preventing stale preference snapshots on secondary devices from deleting decks. | `supabase/migrations/20261028000000_vocab_sync_and_crud.sql:6`, `supabase/tests/learning_center.sql:76` |
| `BR-SRS-001` | SRS | `isWordDue` and `learning_overview().dueCount` only count words where `review_stage <> 'new'` and `due_at <= now()`. Words with `review_stage = 'new'` are counted in `newCount` and never overlap with `dueCount`. | `packages/shared/src/srs/index.ts:89`, `supabase/migrations/20261028000000_vocab_sync_and_crud.sql:57` |
| `BR-SRS-002` | SRS | Submitting a review via `review_vocab(p_vocab_id, p_grade, p_mutation_id)` with an already-used `client_mutation_id` for the same `(vocab_id, grade)` returns the current state with `replayed: true` without re-applying the grade; reusing a `client_mutation_id` for a different word or grade raises SQLSTATE `23505` (`409 Conflict`). | `supabase/migrations/20261026000000_learning_center.sql:417` |
| `BR-SRS-003` | SRS | A Recall Queue word must qualify for at least one selected mode. Recall requires a matching context; quiz requires another saved word with a different surface form in the same deck and target language, and distinct meanings (which may be fetched during study). A session rotates among eligible selected modes and accepts a custom limit of 1–500 or all words. | `packages/shared/src/srs/index.ts`, `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx` |
| `BR-SRS-004` | SRS | Shared review previews follow PostgreSQL `review_vocab` arithmetic, including the Easy minimum interval, ease cap and decimal rounding; Web displays the predicted interval for each grade. | `packages/shared/src/srs/index.ts`, `supabase/migrations/20261026000000_learning_center.sql`, `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx` |
| `BR-YT-001` | YouTube | Web YouTube Studio never fetches captions from YouTube servers. User-imported transcripts are validated (`<= 200,000` chars, `1..500` strictly increasing cues, `1..1,000` chars per cue) and stored per user in `localStorage` (`MAX_SAVED_TRANSCRIPTS = 8`, evicting oldest on the 9th track). | `apps/web/src/features/learning-center/captions.ts`, `apps/web/src/features/learning-center/transcript-storage.ts` |
| `BR-SITE-001` | Site Rules | `siteAllowed(domain, siteMode, siteRules)` matches only exact domains (`domain === rule`) or dot-separated subdomains (`domain.endsWith("." + rule)`). Credentials in URLs (`https://user:pass@host`) are rejected by `normalizeDomain`. | `packages/shared/src/preferences/index.ts:43`, `apps/extension/tests/extension-modules.test.cjs:19` |

Verification note (2026-11-24): `RecallDeckWorkspace.test.tsx` verifies that the `REQ-014` all-due Web snapshot includes later server pages and survives a refresh of the first vocabulary page.
