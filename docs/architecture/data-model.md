---
id: DOC-ARCH-002
title: VocaMori Database Schema, RLS, Triggers, RPCs & Client Storage Model
type: data-model
status: draft
owner: backend
version: 1.0.1
last_reviewed: 2026-12-23
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-ARCH-001
related_docs:
  - ADR-002
  - ADR-003
  - ADR-006
  - FEAT-003
  - FEAT-004
  - FEAT-007
---

# `docs/architecture/data-model.md` — Data Model & Storage Architecture

This document is the canonical reference for VocaMori's PostgreSQL 17 database schema (`supabase/migrations/*.sql`, `apps/web/src/types/database.ts`) and browser client storage (`window.localStorage`, `window.sessionStorage`, `chrome.storage.local`, and `chrome.storage.sync`).

---

## 1. Migration History (`Observed`)

All migrations live in `supabase/migrations/` and are applied in lexical order:

| Migration File                                                                                                       | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| :------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261025000000_core_v1.sql`                                                                                         | Creates initial `public.user_preferences` and `public.vocabs` tables with RLS policies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `20261026000000_learning_center.sql`                                                                                 | Renames legacy tables (`vocabulary` → `vocabs`, `saved_sentences` → `sentences`, `review_events` → `reviews`) if present; creates shared OntoLex-Lemon dictionary tables (`languages`, `lexical_sources`, `lexemes`, `forms`, `pronunciations`, `senses`, `sense_glosses`, `sense_translations`, `sense_examples`, `example_translations`); links `vocabs` to `lexeme_id` and `target_language_code`; adds SRS columns to `vocabs`; creates `decks`, `sentences`, and `reviews` tables; creates triggers and RPCs (`ensure_lexemes`, `create_deck`, `review_vocab`, `learning_overview`). |
| `20261027000000_deck_management.sql`                                                                                 | Adds transactional `public.rename_deck(p_old_name, p_new_name)` and `public.delete_deck(p_name)` RPCs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `20261028000000_vocab_sync_and_crud.sql`                                                                             | Adds `translation` and `phonetic` columns to `public.vocabs`; updates `sync_preference_decks()` to never delete decks from stale preference snapshots; adds `public.upsert_user_vocabs(p_rows)` RPC; adds cursor pagination indexes (`vocabs_user_cursor_idx`, `sentences_user_cursor_idx`); updates `public.learning_overview()` so `dueCount` (`review_stage <> 'new'`) and `newCount` (`review_stage = 'new'`) are mutually exclusive.                                                                                                                                                 |
| `20261030000000_vocab_mutation_revision.sql`                                                                         | Adds an opaque UUID revision to every vocabulary row and refreshes it on every update so a staged deletion can be conditional on the version originally observed.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `20261119000000_vocab_write_rpcs.sql`                                                                                | Revokes authenticated direct Deck and vocabulary writes, adds owner-scoped vocabulary mutation RPCs, and validates registered lexical forms on saves and edits.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `20261123000000_list_decks_with_counts.sql`                                                                          | Adds an owner-scoped aggregation RPC that lists decks and their vocabulary counts in one database query.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `20261123000001_filter_vocab.sql`                                                                                    | Adds an invoker-scoped vocabulary query with optional Deck, literal search and study-status filters.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `20261123010000_preferences_atomic_merge.sql`                                                                        | Adds an invoker-scoped atomic merge RPC for preference patches, including per-Deck Recall settings and deletion markers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `20261124000000_cloud_transcripts_and_sentence_srs.sql`                                                              | Adds account transcript storage and scheduled sentence reviews.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [20261217000000_vocab_deletion_conflicts.sql](../../supabase/migrations/20261217000000_vocab_deletion_conflicts.sql) | Serializes saves and deletions by account and records the identity of each committed deletion.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

---

## 2. Entity-Relationship Diagram (`Observed`)

```mermaid
erDiagram
  AUTH_USERS ||--o| USER_PREFERENCES : "1:1 settings"
  AUTH_USERS ||--o{ DECKS : "owns"
  AUTH_USERS ||--o{ VOCAB_DELETIONS : "deleted identities"
  AUTH_USERS ||--o{ VOCABS : "saves"
  AUTH_USERS ||--o{ SENTENCES : "saves"
  AUTH_USERS ||--o{ REVIEWS : "logs"

  LANGUAGES ||--o{ LEXEMES : "language_code"
  LANGUAGES ||--o{ VOCABS : "target_language_code"
  LEXICAL_SOURCES ||--o{ LEXEMES : "source_id"
  LEXEMES ||--o{ FORMS : "has surface forms"
  LEXEMES ||--o{ PRONUNCIATIONS : "has IPA/audio"
  LEXEMES ||--o{ SENSES : "has senses"
  LEXEMES ||--o{ VOCABS : "lexeme_id"
  VOCABS ||--o{ REVIEWS : "vocab_id"
  SENSES ||--o{ SENSE_GLOSSES : "sense_id"
  SENSES ||--o{ SENSE_TRANSLATIONS : "source_sense_id"
  SENSES ||--o{ SENSE_EXAMPLES : "sense_id"
  SENSE_EXAMPLES ||--o{ EXAMPLE_TRANSLATIONS : "example_id"

  USER_PREFERENCES {
    uuid user_id PK, FK
    jsonb settings
    timestamptz updated_at
  }
  DECKS {
    uuid id PK
    uuid user_id FK
    text name
    text name_key "generated lower(btrim(name))"
    timestamptz created_at
  }
  VOCABS {
    uuid id PK
    uuid user_id FK
    bigint lexeme_id FK
    text target_language_code FK
    text word
    text normalized_word "generated lower(btrim(word))"
    text context
    text translation
    text phonetic
    text url
    text deck
    timestamptz saved_at
    text review_stage "new|learning|review|mastered"
    integer interval_days
    numeric ease_factor
    integer reps
    integer lapses
    timestamptz due_at
    timestamptz last_reviewed_at
  }
  SENTENCES {
    uuid id PK
    uuid user_id FK
    text source_text
    text translated_text
    text source_language
    text target_language
    text source_url
    bigint timestamp_ms
    timestamptz saved_at
    uuid client_mutation_id
  }
  REVIEWS {
    uuid id PK
    uuid user_id FK
    uuid vocab_id FK
    uuid client_mutation_id
    text grade "again|hard|good|easy"
    timestamptz reviewed_at
  }
  LEXEMES {
    bigint id PK
    text language_code FK
    text lemma
    text lemma_key
    text part_of_speech
    bigint source_id FK
    timestamptz created_at
  }
  FORMS {
    bigint id PK
    bigint lexeme_id FK
    text form
    text form_key
    text form_kind "canonical|other"
    text locale_tag
    jsonb features
  }
```

---

## 3. PostgreSQL Tables, Constraints & RLS Policies (`Observed`)

### 3.1 Shared OntoLex-Lemon Dictionary Tables (`public.*`)

All 10 shared lexical tables enable RLS, revoke all privileges from `anon` and `authenticated`, and grant `SELECT` only to `authenticated` (`policy "Authenticated read lexical data" using (true)`). Direct `INSERT`/`UPDATE`/`DELETE` by authenticated users is blocked (`supabase/tests/learning_center.sql:113`).

| Table                  | Primary Key                   | Key Columns & Constraints                                                                                                                                                                                                                                                   | Usage Status (`Observed`)                                                                                                        |
| :--------------------- | :---------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| `languages`            | `code` (`text`)               | `code ~ '^[a-z]{2,3}$'`, `name`, `native_name`. Seeded with 11 languages: `de`, `en`, `es`, `fr`, `it`, `ja`, `ko`, `pt`, `ru`, `vi`, `zh`.                                                                                                                                 | **Active** — referenced by `lexemes`, `vocabs`, `sense_glosses`, `sense_translations`, `sense_examples`, `example_translations`. |
| `lexical_sources`      | `id` (`bigint identity`)      | `name` (`unique`), `homepage_url`, `license`, `attribution`. Seeded with `'Free Dictionary API'`.                                                                                                                                                                           | **Seeded only** — not yet linked when saving lexemes.                                                                            |
| `lexemes`              | `id` (`bigint identity`)      | `language_code` (FK `languages`), `lemma` (`1..100` chars), `lemma_key`, `part_of_speech` (`1..80` chars, default `'unknown'`). `UNIQUE (language_code, lemma_key, part_of_speech)`.                                                                                        | **Active** — populated via `ensure_lexemes()` and read when listing/updating `vocabs`.                                           |
| `forms`                | `id` (`bigint identity`)      | `lexeme_id` (FK `lexemes` cascade), `form` (`1..100` chars), `form_key`, `form_kind in ('canonical', 'other')`, `locale_tag` (BCP 47 regex), `features` (JSONB object). Partial unique index `forms_single_canonical_per_lexeme_idx` ensures 1 `canonical` form per lexeme. | **Active** — populated via `ensure_lexemes()` and queried by `GET /api/words?view=terms`.                                        |
| `pronunciations`       | `id` (`bigint identity`)      | `lexeme_id`, `locale_tag`, `ipa`, `audio_url`, `check (ipa is not null or audio_url is not null)`.                                                                                                                                                                          | **Schema provisioned; unused by dictionary lookup.**                                                                             |
| `senses`               | `id` (`bigint identity`)      | `lexeme_id`, `sense_no >= 1`, `domain`, `usage_locales text[]`. `UNIQUE (lexeme_id, sense_no)`.                                                                                                                                                                             | **Schema provisioned; unused at runtime**.                                                                                       |
| `sense_glosses`        | `id` (`bigint identity`)      | `sense_id`, `language_code`, `gloss`, `sort_order >= 1`. `UNIQUE (sense_id, language_code, sort_order)`.                                                                                                                                                                    | **Schema provisioned; unused at runtime**.                                                                                       |
| `sense_translations`   | `id` (`bigint identity`)      | `source_sense_id`, `target_language_code`, `translation`, `translation_key`, `target_sense_id`, `locale_tag`, `rank >= 1`.                                                                                                                                                  | **Schema provisioned; unused at runtime**.                                                                                       |
| `sense_examples`       | `id` (`bigint identity`)      | `sense_id`, `language_code`, `sentence`, `source_id`.                                                                                                                                                                                                                       | **Schema provisioned; unused at runtime**.                                                                                       |
| `example_translations` | `(example_id, language_code)` | Composite PK; `sentence`.                                                                                                                                                                                                                                                   | **Schema provisioned; unused at runtime**.                                                                                       |

### 3.2 User-Owned Tables (`public.*`)

These user tables reference `auth.users(id) on delete cascade`, enable RLS and revoke all privileges from `anon`. Direct access by `authenticated` uses owner policies scoped to `(select auth.uid()) = user_id`. Deletion markers are accessible only through the authenticated RPCs.

| Table              | Primary Key                                  | Unique & Check Constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Indexes                                                                                                                                                                                                                                                 | Granted Privileges (`authenticated`)                           |
| :----------------- | :------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------- |
| `user_preferences` | `user_id` (`uuid`)                           | `settings jsonb not null default '{}'::jsonb`, `updated_at timestamptz`                                                                                                                                                                                                                                                                                                                                                                                                                                                        | PK on `user_id`                                                                                                                                                                                                                                         | `SELECT`, `INSERT`, `UPDATE`                                   |
| `decks`            | `id` (`uuid`)                                | `name` (`1..60` trimmed chars), `name_key` (`generated always as (lower(btrim(name))) stored`), `UNIQUE (user_id, name_key)`                                                                                                                                                                                                                                                                                                                                                                                                   | `decks_user_name_idx (user_id, name)`                                                                                                                                                                                                                   | `SELECT`; writes through RPCs                                  |
| `vocab_deletions`  | `(user_id, lexeme_id, target_language_code)` | Random `deletion_id` UUID, no source text, URL or schedule. Owner deletion cascades.                                                                                                                                                                                                                                                                                                                                                                                                                                           | Composite primary key                                                                                                                                                                                                                                   | RLS enabled. No direct client grants. Owner-checked RPCs only. |
| `vocabs`           | `id` (`uuid`)                                | `mutation_revision` (`uuid`, generated on insert and every update), `word` (`1..100`), `normalized_word` (`generated lower(btrim(word))`), `context` (`<= 2000`), `translation` (`<= 500`), `phonetic` (`<= 120`), `url` (`<= 2048`), `deck` (`1..60`, default `'My words'`), `lexeme_id` (`not null` FK `lexemes`), `target_language_code` (FK `languages`, default `'vi'`), `review_stage in ('new','learning','review','mastered')`, `interval_days >= 0`, `ease_factor between 1.30 and 9.99`, `reps >= 0`, `lapses >= 0`. | `vocabs_user_lexeme_target_idx UNIQUE (user_id, lexeme_id, target_language_code)`, `vocabs_user_saved_idx`, `vocabs_user_deck_idx`, `vocabs_user_normalized_word_idx`, `vocabs_user_due_idx`, `vocabs_user_cursor_idx (user_id, saved_at desc, id asc)` | `SELECT`; writes through RPCs                                  |
| `sentences`        | `id` (`uuid`)                                | `source_text` (`1..2000`), `translated_text` (`<= 2000`), `source_language` (`2..12`), `target_language` (`2..12`), `source_url` (`<= 2048`), `timestamp_ms between 0 and 864000000`, `UNIQUE (user_id, client_mutation_id)`                                                                                                                                                                                                                                                                                                   | `sentences_user_saved_idx`, `sentences_user_cursor_idx (user_id, saved_at desc, id asc)`                                                                                                                                                                | `SELECT`, `INSERT`, `DELETE`                                   |
| `reviews`          | `id` (`uuid`)                                | `vocab_id` (FK `vocabs` cascade), `client_mutation_id not null`, `grade in ('again','hard','good','easy')`, `UNIQUE (user_id, client_mutation_id)`                                                                                                                                                                                                                                                                                                                                                                             | `reviews_user_time_idx (user_id, reviewed_at desc)`                                                                                                                                                                                                     | `SELECT` only (writes go through `review_vocab` RPC)           |

---

## 4. Database Triggers & Security-Definer RPCs (`Observed`)

The three vocabulary RPCs `upsert_user_vocabs`, `delete_user_vocab` and `delete_user_vocabs` take the same transaction advisory lock derived from the authenticated owner. The bulk delete records a random ID for each removed lexical identity. Individual deletion delegates to it after checking the revision. A stale revision creates no marker. A missing or mismatched `deletion_id` on an affected capture raises `PT409` with the marker ID and rolls back the vocabulary write. An explicit match consumes the marker in the save transaction. This protects offline devices regardless of clock skew. Markers have no timed expiry. Deletions committed before the migration have no marker.

### 4.1 Database Triggers

1. **`auth_user_default_deck`** (`AFTER INSERT ON auth.users` → `public.ensure_default_deck()`):
   - Automatically inserts the `'My words'` deck into `public.decks` for every newly created user.
2. **`vocab_lexeme`** (`BEFORE INSERT OR UPDATE OF word, lexeme_id ON public.vocabs` → `public.ensure_vocab_lexeme()`):
   - If `new.lexeme_id is null`, resolves the user's `sourceLanguage` from `user_preferences` (defaulting to `'en'`) and invokes `public.ensure_lexemes(...)` so direct SQL inserts into `public.vocabs` automatically link to a canonical lexeme and form.
3. **`vocab_deck`** (`BEFORE INSERT OR UPDATE OF deck, user_id ON public.vocabs` → `public.ensure_vocab_deck()`):
   - Trims `new.deck`, upserts `(new.user_id, new.deck)` into `public.decks`, and canonicalizes `new.deck` to the existing deck's casing (e.g., inserting `'my WORDS'` becomes `'My words'`).
4. **`preference_decks`** (`AFTER INSERT OR UPDATE OF settings ON public.user_preferences` → `public.sync_preference_decks()`):
   - Iterates over `new.settings->'vocabularyDecks'` and inserts any missing deck names (`1..60` chars) into `public.decks` (`on conflict do nothing`). Never deletes existing decks (`20261028000000_vocab_sync_and_crud.sql`).
5. **`vocab_mutation_revision`** (`BEFORE UPDATE ON public.vocabs` → `public.refresh_vocab_mutation_revision()`):
   - Assigns a fresh opaque UUID even for updates that leave the visible content unchanged. An observed revision is used by conditional deletion to protect later saves across clients.

### 4.2 RPC Functions (`public.*`)

The following RPCs revoke execution from `public` and `anon` and grant `execute` to `authenticated`. Unless marked as security invoker, they declare `security definer set search_path = public, pg_temp`:

| Function Signature                                                      | Purpose & Transactional Behavior                                                                                                                                                                                                                                                                                                                                         | Error Codes Raised                                                                               |
| :---------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- |
| `ensure_lexemes(p_entries jsonb)`                                       | Accepts a JSONB array (`1..500` items) of `{ languageCode, lemma, form, partOfSpeech }`. Upserts `public.lexemes`, inserts `canonical` form (`lemma`) and `other` form (`form` if different) into `public.forms`, and returns `(language_code, lemma_key, part_of_speech, lexeme_id)`.                                                                                   | `42501` (unauthenticated), `22023` (invalid payload/entry)                                       |
| `upsert_user_vocabs(p_rows jsonb)`                                      | Accepts `1..500` vocab rows, forces `user_id = auth.uid()`, and upserts on `(user_id, lexeme_id, target_language_code)`. Only overwrites `word`, `context`, `url`, `translation`, `phonetic`, and `deck` when `excluded.saved_at >= vocabs.saved_at` (or when existing optional fields are `''`). Preserves SRS columns. Returns count of affected rows.                 | `28000` (unauthenticated), `22023` (invalid rows)                                                |
| `merge_user_preferences(p_patch jsonb)`                                 | Security invoker; atomically merges the signed-in user's preference fields and individual `recallSettings` Deck entries, removing entries whose values are `null`. The HTTP endpoint validates the patch before invoking it.                                                                                                                                             | `28000` (unauthenticated), `22023` (invalid patch shape)                                         |
| `edit_user_vocab(p_id uuid, p_updates jsonb)`                           | Owner-scoped, locked edit with a field whitelist and registered-form validation; never directly edits scheduling fields.                                                                                                                                                                                                                                                 | `28000`, `22023`, `23505`                                                                        |
| `move_user_vocabs(p_ids uuid[], p_deck text)`                           | Moves up to 500 owned words and returns affected IDs.                                                                                                                                                                                                                                                                                                                    | `28000`, `22023`                                                                                 |
| `delete_user_vocabs(p_ids uuid[], p_word text, p_target_language text)` | Deletes owned words selected by IDs or surface form and returns affected IDs.                                                                                                                                                                                                                                                                                            | `28000`, `22023`                                                                                 |
| `delete_user_vocab(p_id uuid, p_revision uuid)`                         | Locks an owned word and returns `deleted`, `missing`, or `changed` after the optional revision check.                                                                                                                                                                                                                                                                    | `28000`                                                                                          |
| `create_deck(p_name text)`                                              | Validates `1..60` NFC-trimmed chars, locks `user_preferences`, verifies deck count `< 500` and uniqueness, inserts into `public.decks`, appends to `user_preferences.settings.vocabularyDecks`, and returns `{"name": v_name, "wordCount": 0}`.                                                                                                                          | `28000` (unauthenticated), `22023` (invalid name), `23505` (duplicate), `54000` (`>= 500` decks) |
| `rename_deck(p_old_name text, p_new_name text)`                         | Rejects `'My words'`. Updates `public.decks.name`, updates all matching `public.vocabs.deck`, and synchronizes `user_preferences.settings` (`activeDeck` and `vocabularyDecks`) in one transaction.                                                                                                                                                                      | `28000`, `22023`, `P0002` (not found), `23505` (conflict)                                        |
| `delete_deck(p_name text)`                                              | Rejects `'My words'`. Moves all words in `p_name` to `'My words'`, deletes the deck from `public.decks`, updates `user_preferences.settings`, and returns `{"movedWords": v_moved}`.                                                                                                                                                                                     | `28000`, `22023`, `P0002` (not found)                                                            |
| `review_vocab(p_vocab_id uuid, p_grade text, p_mutation_id uuid)`       | Locks the user's `vocabs` row. Checks `public.reviews` for `(user_id, p_mutation_id)`: if found with same `(vocab_id, grade)`, returns current state with `replayed: true`; if found with different parameters, raises `23505`. Otherwise computes next SM-2 state, updates `vocabs`, inserts into `reviews`, and returns the updated SRS record with `replayed: false`. | `28000`, `22023`, `P0002` (word not found), `23505` (mutation ID conflict)                       |
| `learning_overview()`                                                   | `STABLE` function returning `{ wordCount, sentenceCount, deckCount, dueCount, newCount, masteredCount, reviewsLast7Days, activity }` where `activity` is the 12 most recent word saves, sentence saves, and reviews.                                                                                                                                                     | `28000` (unauthenticated)                                                                        |
| `list_decks_with_counts()`                                              | Returns the authenticated user's Deck names and word counts, including empty Decks and legacy unmatched vocabulary Deck names; preserves creation order for saved Decks.                                                                                                                                                                                                 | `28000` (unauthenticated)                                                                        |

The separate `filter_user_vocabs(p_deck, p_search, p_status)` function uses `security invoker` and returns only the current user's matching vocabulary. The HTTP endpoint uses the function for literal search or review status filters. Exact Deck lists use an owner-scoped table query. Both paths preserve the same saved-time and ID order.

---

## 5. Browser & Extension Client Storage Model (`Observed`)

### 5.1 Web Application (`window.localStorage`)

| Key Pattern                               | Owner Module                              | Stored Shape & Purpose                                                                                    |
| :---------------------------------------- | :---------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| `lingora-theme`                           | `apps/web/src/app/layout.tsx`, `page.tsx` | `"light"` or `"dark"` UI theme mode.                                                                      |
| `lingora-demo-saved-words`                | `apps/web/src/app/page.tsx`               | `string[]` — Demo words saved on the public landing page preview.                                         |
| `lingora-session`                         | `LearningCenterContext.tsx`               | `Session` (`{ accessToken, refreshToken, expiresAt, email, userId }`).                                    |
| `lingora-preferences:{userId}`            | `LearningCenterContext.tsx`               | Cached sanitized `UserPreferencesState` for the signed-in user.                                           |
| `lingora-youtube-transcripts-v1:{userId}` | `transcript-storage.ts`                   | `SavedTranscript[]` (max `8` tracks per user, sorted by `savedAt desc`, auto-evicting oldest).            |
| `lingora-recall-settings-v1`              | `RecallDeckWorkspace.tsx`                 | `Record<string, RecallSettings>` — Per-deck study setup (`order`, `scope`, `mode`, `limit`, `direction`). |

Web `sessionStorage` key `lingora:review:{userId}` holds one in-flight word grade per account and tab. [Interrupted review storage](../../apps/web/src/features/learning-center/interrupted-review.ts) validates the word UUID, grade and mutation UUID before offering a retry. Confirmation or dismissal clears that attempt.

Web IndexedDB database `lingora-undo-deletions-v1` stores owner-scoped pending word/sentence deletions with a five-second deadline and a short commit lease. No access or refresh tokens are stored in the outbox.

### 5.2 Chrome Extension (`chrome.storage.local` & `chrome.storage.sync`)

[Reading tools](../../apps/ext/src/features/translation/learning-worker.ts) use `readingTools:owner:{userId}` or `readingTools:guest` in local storage for opt-in history, notes and an owner-specific random key. An HMAC-SHA-256 of origin, path and query scopes each entry to the article. The display URL omits the query. Only the Popup can show legacy entries without an article ID.

Other keys are defined in `apps/ext/src/platform/storage/index.ts`.

| Storage Area           | Key (`STORAGE_KEYS`)                               | Stored Shape & Purpose                                                                                                                                                                                                                                                                                                                 |
| :--------------------- | :------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chrome.storage.local` | `session`                                          | `Session` — Active user auth tokens and `userId`.                                                                                                                                                                                                                                                                                      |
| `chrome.storage.local` | `savedWords`                                       | `SavedWord[]` — Offline queue of pending saved words (`ownerId` or `null`).                                                                                                                                                                                                                                                            |
| `chrome.storage.local` | `pendingWordEdits`                                 | `PendingWordEdit[]` — Offline queue of pending context/translation edits (`mutationId`, `id`, `ownerId`, `editedAt`).                                                                                                                                                                                                                  |
| `chrome.storage.local` | `pendingDeletions`                                 | `PendingDeletion[]` — Tombstone queue of deleted words (`id`, `word`, `targetLanguage`, `ownerId`, `deletedAt`).                                                                                                                                                                                                                       |
| `chrome.storage.local` | `pendingSentences`                                 | `PendingSentence[]` — Offline queue of saved sentences (capped at `MAX_PENDING_SENTENCES = 500`).                                                                                                                                                                                                                                      |
| `chrome.storage.local` | `pendingReviews`                                   | `PendingReview[]` — Offline queue of SM-2 review grades (`wordId`, `grade`, `clientMutationId`, `ownerId`).                                                                                                                                                                                                                            |
| `chrome.storage.local` | `rejectedSyncItems`                                | `Array<{ id, kind: "word" \| "edit" \| "sentence", ownerId, item, error }>` — Account-scoped failed saves and edits, including deletion conflicts with an optional `item.deletionId` for explicit retry; old records receive IDs on inspection.                                                                                        |
| `chrome.storage.local` | `pendingUndoDeletions`                             | Owner-scoped word deletions held until their five-second deadline. Optional `surface` identifies the originating Popup, Side Panel or tab for display. Legacy items default to the Side Panel. ID-based entries may include lexical identity to distinguish homographs. After expiry they enter the existing offline deletion queue.   |
| `chrome.storage.local` | `studioCaptionTransfers`                           | At most five short-lived caption snapshots, scoped to a target tab and optional owner; expire after 15 minutes.                                                                                                                                                                                                                        |
| `chrome.storage.local` | `saveDeckCache`                                    | Recently fetched Deck names, isolated by owner for offline lookup.                                                                                                                                                                                                                                                                     |
| `chrome.storage.local` | `pendingPreferences` / `pendingPreferencesByOwner` | Queued preference patches waiting to sync to `/api/preferences`.                                                                                                                                                                                                                                                                       |
| `chrome.storage.local` | `preferencesCache`                                 | `{ userId, settings, updatedAt }` — Last synced server preferences snapshot.                                                                                                                                                                                                                                                           |
| `chrome.storage.local` | `preferencesOwner`                                 | Account ID for the settings projected into `chrome.storage.sync`. On an account switch the Extension projects defaults and the new owner’s pending settings before fetching cloud values.                                                                                                                                              |
| `chrome.storage.local` | `wordCache`                                        | `WordCache` (`{ userId, words, cachedAt, terms, termsCachedAt }`) — 24h cache for `words` and 5m/24h cache for highlight `terms`.                                                                                                                                                                                                      |
| `chrome.storage.local` | `wordLookupCounts`                                 | `Record<string, number>` — Per-word lookup frequency map (capped at 500 words).                                                                                                                                                                                                                                                        |
| `chrome.storage.local` | `wordSrsMap`                                       | `Record<string, SrsRecord>` — Local SRS state keyed by `${userId}:${wordId}` for remote words. Local words use `local:` plus a serialized tuple of owner (or null) and lexical identity. Legacy spelling keys migrate only for unambiguous matches.                                                                                    |
| `chrome.storage.sync`  | 23 preference keys                                 | Synced extension preferences (`enabled`, `sourceLanguage`, `targetLanguage`, `translationEngine`, `captionEngine`, `siteMode`, `siteRules`, `highlightStyle`, `highlightColor`, `knownWords`, `activeDeck`, `vocabularyDecks`, etc.). Automatically migrates legacy `vocabularyBooks`/`vocabularyDesks` and `activeBook`/`activeDesk`. |

---

## 6. Cloud Transcripts & Sentence SRS Extension (`20261124000000_cloud_transcripts_and_sentence_srs.sql`)

- **`public.user_transcripts`**: Stores account-scoped custom YouTube transcripts (`user_id`, `video_id`, `language`, `source_kind`, `cues` jsonb capped at 1..500 cues and <= 200KB, `saved_at`, `updated_at`), unique on `(user_id, video_id, language, source_kind)`. RLS allows `SELECT` and `DELETE` where `(select auth.uid()) = user_id`.
- **`public.save_user_transcript(p_video_id, p_language, p_source_kind, p_cues)`**: `SECURITY DEFINER` RPC verifying `auth.uid()`, acquiring a per-user advisory transaction lock, upserting the transcript, and evicting oldest tracks beyond the canonical **8-track quota** (`CONFLICT-014` / `REQ-016`).
- **`public.sentences` SRS columns**: Adds `review_stage`, `interval_days`, `ease_factor`, `reps`, `lapses`, `due_at`, and `last_reviewed_at` (matching `public.vocabs`).
- **`public.sentence_reviews`**: Stores idempotent SM-2 sentence review history keyed by `(user_id, client_mutation_id)` with `ON DELETE CASCADE` from `public.sentences` and `SELECT`-only RLS for `(select auth.uid()) = user_id`.
- **`public.review_sentence(p_sentence_id, p_grade, p_mutation_id)`**: `SECURITY DEFINER` RPC verifying `auth.uid()` and executing SM-2 scheduling with exact parity to `public.review_vocab`.

## 7. VocaMori Dictionary and reading data

The [server package](../../packages/dictionary/) owns bilingual lookup, source analysis and pronunciation data. With no snapshot configured, lookups delegate directly to translation providers and fall back to the server US IPA lexicon when applicable. The [schema 4 builder](../../packages/dictionary/scripts/build-dictionary.ts) creates two read-only SQLite files for a gated snapshot. Each direction has only three tables — `meta`, compressed `blocks` and `forms(key, value, priority, pos_mask)` — with no hardcoded word-preference tables inside the reader. The [reader](../../packages/dictionary/src/snapshot.ts) checks direction, schema, version and file digest before use.

- `en-vi.db` stores compressed sense blocks (primary English/Vietnamese Wiktionary glosses plus optional CC BY-SA 4.0 bilingual supplements such as Skypedia) and resolved form rules (`priority` for surface-first vs lemma-first ordering and `pos_mask` for comparative/superlative POS filtering, derived from source metadata during import).
- `vi-en.db` stores compressed sense blocks and resolved Vietnamese forms. Each direction opens independently; algorithmic Vietnamese tone/spelling normalization handles old/new diacritics and `i/y` variants at query time.
- [morphology-data.ts](../../packages/dictionary/src/morphology-data.ts) holds only lightweight English text-analysis and external-API lemma fallback helpers for [analysis.ts](../../packages/dictionary/src/analysis.ts).

The [US IPA lexicon and source notice](../../packages/dictionary/data/ipa/NOTICE.txt) live on the server. The Extension retains selection routing heuristics, account-scoped saved data and lookup caches. These SQLite tables have no learner records or Supabase write path. The existing PostgreSQL ownership rules and [shared cache restrictions](../governance/conflicts.md#conflict-016-shared-dictionary-cache-write-trust) still apply.
