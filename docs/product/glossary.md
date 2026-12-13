---
id: DOC-PROD-002
title: Lingora Domain Glossary & Ubiquitous Language
type: glossary
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-PROD-001
  - DOC-PROD-003
  - DOC-ARCH-002
---

# `docs/product/glossary.md` — Domain Glossary & Ubiquitous Language

This glossary is the canonical reference for domain terms across Lingora's codebase (`packages/shared`, `apps/web`, `apps/extension`, and `supabase/migrations/`).

---

## 1. Core Vocabulary & Lexical Entities

| Term | Canonical Code Identifier | Definition & Invariants (`Observed`) | Canonical Source |
| :--- | :--- | :--- | :--- |
| **Saved Word (`Vocab`)** | `SavedWord` (TS) / `public.vocabs` (SQL) | A user-saved vocabulary item linked to a canonical `lexeme_id` and `target_language_code`. Stores the surface `word` (1–100 chars), `context` sentence (up to 2,000 chars), `translation` (up to 500 chars), `phonetic` (up to 120 chars), source `url` (up to 2,048 chars), `deck` (1–60 chars), and embedded SM-2 `srs` state. Uniquely constrained in Postgres by `(user_id, lexeme_id, target_language_code)`. | `packages/shared/src/types/index.ts:81`, `supabase/migrations/20261026000000_learning_center.sql` |
| **Lexeme** | `public.lexemes` (SQL) | An abstract lexical unit in the shared OntoLex-Lemon dictionary model, uniquely identified by `(language_code, lemma_key, part_of_speech)`. Multiple user `vocabs` rows across accounts or target languages share a single `lexeme_id`. | `supabase/migrations/20261026000000_learning_center.sql:33` |
| **Lexical Form (`Form`)** | `public.forms` (SQL) | A surface realization of a `lexeme`. Each lexeme has exactly one `canonical` form (the base `lemma`) and zero or more `other` (inflected) forms (e.g., `lemma = "食べる"`, `other = "食べました"`). Used by `GET /api/words?view=terms` so web highlighting matches all saved inflections of a lexeme. | `supabase/migrations/20261026000000_learning_center.sql:44`, `apps/web/src/features/vocabulary/server.ts:44` |
| **Word Identity Key** | `wordIdentity()` / `wordKey()` | In `@lingora/shared/vocabulary`, `wordKey(word)` is `String(word).normalize("NFC").toLocaleLowerCase()`. In extension sync (`apps/extension/src/features/vocabulary/background.ts:21`), composite `wordIdentity` is `sourceLanguage \0 lemma \0 partOfSpeech \0 targetLanguage` (all NFC lowercase). | `packages/shared/src/vocabulary/index.ts:11`, `apps/extension/src/features/vocabulary/background.ts:21` |
| **Deck** | `public.decks` (SQL) / `deck` field | A named collection of saved words belonging to a user (`1..60` NFC-trimmed chars, unique per `(user_id, lower(btrim(name)))`, max 500 decks per user). Legacy keys `book`, `desk`, `vocabularyBooks`, `vocabularyDesks`, `activeBook`, and `activeDesk` are automatically migrated to `deck`, `vocabularyDecks`, and `activeDeck`. | `packages/shared/src/vocabulary/index.ts`, `supabase/migrations/20261026000000_learning_center.sql:258` |
| **Default Deck (`"My words"`)** | `DEFAULT_DECK_NAME` | The system-wide default deck (`"My words"`). Automatically created for every user via trigger `auth_user_default_deck`. Cannot be renamed or deleted (`rename_deck` and `delete_deck` reject `lower(name) = 'my words'`). Words from deleted custom decks are moved back to `"My words"`. | `packages/shared/src/constants/index.ts:13`, `supabase/migrations/20261027000000_deck_management.sql` |
| **Known Word** | `knownWords` | A list of up to 500 lowercase/NFC words stored in `user_preferences.settings.knownWords` (`chrome.storage.sync`). Words marked as Known are excluded from new-word discovery candidates and excluded from the Extension Side Panel's due-word filter (`apps/extension/src/ui/sidepanel/controller.ts:456`). | `packages/shared/src/preferences/index.ts:94` |
| **Suggested / Candidate New Word** | `data-lingora-new-word` | When `newWordsEnabled` is `true` and `sourceLanguage === "en"`, the Web content script scans up to 350 text nodes for up to 40 uncommon English words of `>= 8` letters not in `terms`, `knownWords`, or the stopword list, highlighting them with `<mark data-lingora-new-word="true">`. | `apps/extension/src/content/web/index.ts:313` |
| **Saved Sentence** | `SavedSentence` (TS) / `public.sentences` (SQL) | A user-saved bilingual sentence pair (`sourceText` 1–2,000 chars, `translatedText` 0–2,000 chars, `sourceLanguage`, `targetLanguage`, `sourceUrl`, optional `timestampMs` in `0..864000000` [up to 10 days in ms], and idempotent `clientMutationId`). | `packages/shared/src/types/index.ts:99`, `supabase/migrations/20261026000000_learning_center.sql:358` |

---

## 2. Spaced Repetition (SRS) & Practice Terms

| Term | Canonical Code Identifier | Definition & Invariants (`Observed`) | Canonical Source |
| :--- | :--- | :--- | :--- |
| **Review Stage** | `ReviewStage` / `review_stage` | One of 4 lifecycle states of a saved word in SM-2 scheduling:<br>- `new`: Never reviewed (`reps = 0`, `lapses = 0`).<br>- `learning`: Graded `again`; due in 10 minutes (`interval_days = 0`).<br>- `review`: Graded `hard`, `good`, or `easy` with interval below mastery threshold.<br>- `mastered`: Reached `interval_days >= 14` (for `hard`/`good`) or `interval_days >= 10` (for `easy`). | `packages/shared/src/types/index.ts:53`, `packages/shared/src/srs/index.ts:35` |
| **Review Grade** | `ReviewGrade` / `grade` | User self-rating after a practice prompt: `again`, `hard`, `good`, or `easy`. | `packages/shared/src/types/index.ts:56` |
| **Due Word** | `isWordDue()` | A word whose `srs` exists, `srs.stage !== "new"`, and `srs.dueAt <= now`. Note: unreviewed `new` words are counted separately (`newCount`) and are **not** counted in `dueCount`. | `packages/shared/src/srs/index.ts:89`, `supabase/migrations/20261028000000_vocab_sync_and_crud.sql:57` |
| **Recall Queue** | `recallQueue()` | Deterministic or randomized study session builder in `@lingora/shared/srs` configured by `RecallSettings`: `order` (`priority` [review due → learning due → new → other], `sequential`, `random`), `scope` (`dueOnly`, `dueNew`, `all`), `mode` (`flashcard`, `recall`, `dictation`, `quiz`), `limit` (`5`, `10`, `20`, `"all"`), and `direction` (`envi`, `vien`). | `packages/shared/src/srs/index.ts:112` |
| **Active Recall (Cloze Masking)** | `maskWordInContext()` | Study mode that replaces the target `word` in its saved `context` sentence with `_____` (or `_______` in Side Panel). Enforces whole-word boundaries for Latin/alphabetic scripts and direct substring matching for CJK scripts (`CJK_CHAR`). Words without a matchable context are excluded from `recall` mode queues. | `packages/shared/src/practice/index.ts:171` |
| **Shadowing Evaluation** | `evaluateShadowingAttempt()` | Aligns expected cue tokens and spoken/typed transcript tokens via dynamic programming (`alignPracticeTokens`) using normalized Levenshtein `tokenSimilarity` (`>= 0.88` `correct`, `>= 0.72` `close`, else `wrong` / `missing` / `extra`). Outputs `accuracyScore` (0–100), token diffs, feedback, and up to 5 `wordsToPractice`. | `packages/shared/src/practice/index.ts:102` |
| **Dictation Evaluation** | `evaluateDictationAttempt()` | Aligns expected cue tokens against learner-typed input, computing `accuracyScore`, `isExactMatch`, `correctCount`, `totalCount`, and `hintNextWord`. | `packages/shared/src/practice/index.ts:141` |

---

## 3. Subtitle, Translation & Synchronization Terms

| Term | Canonical Code Identifier | Definition & Invariants (`Observed`) | Canonical Source |
| :--- | :--- | :--- | :--- |
| **Subtitle Cue** | `LearningSubtitleCue` | A timed caption segment (`id`, `index`, `startMs`, `endMs`, `timestampLabel`, `sourceText`, `translations`). Maximum 500 cues per transcript and 1,000 chars per cue in Web Studio. | `packages/shared/src/types/index.ts:41`, `apps/web/src/features/learning-center/captions.ts:41` |
| **Subtitle Language Mode** | `SubtitleLanguageMode` | One of 5 caption display modes: `original` (source only), `target` (translation only), `bilingual` (source + target), `multilingual` (source + target + `subtitleSecondaryLanguage`), or `blur` (source + blurred target that unblurs on hover/focus). | `packages/shared/src/types/index.ts:31` |
| **Translation Engine** | `TranslationEngineId` | One of 5 supported providers: `google` (Google GTX), `siliconflow` (SiliconFlow AI LLM), `mymemory` (Translated.net MyMemory), `libretranslate` (Lingva / Plausibility mirrors), or `microsoft` (Edge/dict-chrome-ex neural fallback). | `packages/shared/src/types/index.ts:18`, `packages/shared/src/constants/index.ts:15` |
| **Client Mutation ID** | `clientMutationId` / `client_mutation_id` | A client-generated UUID v4 attached to offline-capable mutations (`POST /api/sentences`, `POST /api/reviews`) to guarantee server-side idempotency on retry (`replayed: true`). | `supabase/migrations/20261026000000_learning_center.sql:368` |
| **Pagination Cursor** | `formatPaginationCursor()` / `parsePaginationCursor()` | Keyset pagination token formatted as `<saved_at_iso>|<uuid>` preserving microsecond timestamp precision and breaking ties by ascending `id`. Used on `GET /api/words` and `GET /api/sentences` (page size: 500). | `packages/shared/src/utils/index.ts:35` |
| **Rejected Sync Item** | `rejectedSyncItems` | Entry in `chrome.storage.local` where the extension isolates offline-queued words, word edits, or sentences that the server permanently rejected with HTTP `400`, preventing a single malformed item from blocking the rest of the sync queue. | `apps/extension/src/features/vocabulary/background.ts:207`, `apps/extension/src/features/vocabulary/sentences.ts:75` |
