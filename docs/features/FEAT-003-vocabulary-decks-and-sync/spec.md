---
id: FEAT-003
title: Vocabulary Shelf, Deck Management & Offline-First Synchronization
type: feature-spec
status: draft
owner: backend
version: 1.0.1
last_reviewed: 2026-12-17
implementation_state: partial
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - ADR-002
  - ADR-003
  - ADR-006
related_docs:
  - PLAN-003
  - TASKS-003
  - DOC-ARCH-002
  - DOC-CONTRACT-001
---

# FEAT-003: Vocabulary Shelf, Deck Management & Offline-First Synchronization

Web Studio and Extension Popup use `DeckSaveControl`. The injected word card uses the shared Deck choice rules with its native Shadow DOM controls. Queue feedback distinguishes local capture from a confirmed online save. A confirmed queue replay preserves a cached highlight term as it removes the local queue entry. Shared Undo uses the staged epoch deadline and common notices. Web persists operations in IndexedDB and coordinates tabs. Extension stages owner-scoped word deletions in the worker and rearms future deadlines at startup. Bulk API deletion stays immediate. Web Library and Side Panel selections retain per-word staged Undo.

## 1. Metadata

- **Feature ID**: `FEAT-003`
- **Status**: `draft`
- **Implementation State**: `partial` (rejected-sync inspection and 2A capture/undo flows are implemented; SQL-aggregated Deck counts are implemented)
- **Evidence Level**: `observed`
- **Owner**: `backend` / `extension`

## 2. Feature Overview

Manages the lifecycle of user-saved vocabulary words (`public.vocabs`), custom decks (`public.decks`), and saved context sentences (`public.sentences`) across the Next.js API, Web Learning Center (`/learning/vocab`), Chrome Extension Popup (`popup.html`), and Chrome Extension Side Panel (`vocabulary.html`), including offline-first queueing and conflict-safe synchronization.

## 3. Goal

Enable learners to capture words and sentences in context from any video or webpage—online or offline—organize them into decks, and keep their collection synchronized across devices without losing SRS progress or leaking data across accounts.

## 4. Actors and Permissions

- **Anonymous Extension User**: Can save, edit, move, delete, and export words locally in `chrome.storage.local.savedWords` and queue sentences in `pendingSentences`.
- **Authenticated User (`authenticated`)**: Full CRUD access to their own `vocabs`, `decks`, and `sentences` via RLS and `security definer` RPCs (`ensure_lexemes`, `upsert_user_vocabs`, `create_deck`, `rename_deck`, `delete_deck`).

## 5. Scope

- Vocabulary API (`GET/POST/DELETE /api/words`, `PATCH/DELETE /api/words/[id]`).
- Decks API (`GET/POST/PATCH/DELETE /api/decks`).
- Sentences API (`GET/POST /api/sentences`, `DELETE /api/sentences/[id]`).
- Extension background sync engine (`apps/ext/src/features/vocabulary/background.ts`, `vocabulary/sentences.ts`).
- Extension Side Panel (`apps/ext/src/ui/sidepanel/controller.ts`) and Web Deck/Sentence Library (`RecallDeckWorkspace.tsx`, `SavedSentencesLibrary.tsx`).

## 6. Out of Scope

- Importing vocabulary from CSV/Anki files (currently only CSV **export** is implemented in `apps/ext/src/features/vocabulary/export.ts`).
- Sharing decks publicly between different user accounts.

## 7. Preconditions

- Database migrations `20261025000000` through `20261030000000` are applied.

## 8. Functional Requirements

- For caption highlighting, authenticated `GET /api/words?view=caption-terms` requires supported `sourceLanguage` and `targetLanguage` codes. The owner-scoped response contains `groups` of saved spellings and their distinct forms, ordered by vocabulary ID. It excludes translations, context and personal identifiers. The worker scopes its five-minute snapshot by owner and pair, merges local saves and filters staged removals.
- **`REQ-008`**: Store, list (offset, microsecond cursor, and `?view=terms`), update, and delete saved words normalized via `ensure_lexemes` and `upsert_user_vocabs`. Editing a surface form retains the existing lemma, registers the new form with `ensure_lexemes`, and preserves SRS; changing language or part of speech selects the corresponding lexeme under the same lemma. The existing lexeme and target-language uniqueness rule returns HTTP 409 on collision.
- **`REQ-009`** exposes [Deck management](../../product/requirements.md#saving-and-organizing-material) in the library. Show the active destination and distinguish the protected Deck when presenting actions.
- **`REQ-010`**: Save (idempotently via `clientMutationId`), paginate, and delete context sentences. In Web, learners can practice an individual saved sentence using speech playback and dictation, check the answer, reveal it, and retry. Checking, revealing, and retrying are temporary. The current interface also offers a separate grade submission, which persists a schedule under the behavior recorded in [CONFLICT-021](../../governance/conflicts.md#conflict-021-saved-sentence-review-specification-drift).
- **`REQ-011`**: Queue offline word saves, edits, deletions, sentences, and reviews per `ownerId` in `chrome.storage.local`, overlay pending actions chronologically, and isolate permanent rejections and deletion conflicts in `rejectedSyncItems`.
- The Extension keeps up to the [pending-sentence capacity](../../../apps/ext/src/platform/storage/index.ts) on the device. A full queue preserves earlier saves and shows why the new save or Inspector retry could not be queued. With an active session, saving can free capacity by synchronizing that account's pending sentences first.
- **`REQ-012`**: Provide Side Panel filtering (`Library`, `On page`, `Due`), search, inline context/meaning editing, deck moving, Known toggling, and CSV export.
- **`REQ-026` / `REQ-027`**: Select the active Deck at capture time; auto-fill missing word metadata in Add Vocab while preserving user edits.
- Web Studio and the Extension Popup render the lookup destination and save action with `@vocamori/learning-ui` `DeckSaveControl`, which composes `Select` and `Button` from the design system. Each app supplies localized controls and status, handles Deck preferences and retry, and keeps the lookup result scoped to its current request.
- The Side Panel library uses shared `Input`, `Button`, and `Text` for search, scope selection, and the library empty state. The Side Panel controller supplies the counts and applies the existing filters to its cached vocabulary and pagination.
- **`REQ-028` / `REQ-029`**: Inspect and repair rejected sync items, and provide a durable five-second Undo for individual deletions.
- The Inspector exposes invalid source URLs, language codes and lexical fields for repair. ID-based Undo preserves lexical identity so saving a different sense does not cancel a pending deletion. Word deletion uses the server revision captured when staged; if the record has changed, the deletion is canceled and its owner is notified. Legacy pending word deletions without a revision are restored rather than sent unconditionally. When a Web tab processes either restoration, other open Web tabs for the same account also receive the restoration notice.
- Extension word saves enter the local queue before POST. `pendingWordSaveClaims` records the owner and lexical identity before sending; after a worker restart or uncertain response, the same identity cannot be staged for deletion until its queued save is confirmed or a definitive deletion conflict is returned. `undoDeletionNotices` retains owner-scoped restoration notices for conflicting or unverifiable deletions.
- The save-destination list includes locally configured empty Decks for signed-out users and owner-scoped cached, pending and queued-word Decks while an account is offline. Creating a Deck from the Side Panel move control creates it before moving the selected word and stores the resulting destination.
- An offline edit identifies one queued word by owner, lexical identity and queue mutation where available; an ambiguous legacy request is rejected. After a successful authenticated Deck rename or delete, the Extension updates the current owner's queued saves and relevant caches. It refuses the operation while a matching word save is in flight or has an unresolved save claim.
- Concurrent vocabulary and review sync requests share one in-flight pass per queue and run again when another request arrives during that pass. Queues remain scoped to their recorded owner.

## 9. Business Rules

- **`BR-VOCAB-001`**: Words are deduplicated per user by `(user_id, lexeme_id, target_language_code)` where `lexeme_id` is `(language_code, lemma_key, part_of_speech)`.
- **`BR-VOCAB-002`**: `upsert_user_vocabs` only overwrites fields when `excluded.saved_at >= vocabs.saved_at` (or when existing optional fields are empty) and never resets SRS columns.
- **`BR-VOCAB-003`** applies the [import and ownership rules](../../product/requirements.md#vocabulary-and-decks) when an account signs in. Keep pending changes partitioned by `ownerId`.
- **`BR-DECK-001`** applies the [Deck naming, quota and deletion rules](../../product/requirements.md#vocabulary-and-decks) to both the Web library and Extension. See `AC-003-03` and `AC-003-09` for protected names and legacy casing.
- **`BR-DECK-002`**: `sync_preference_decks()` only inserts new decks from `user_preferences.settings.vocabularyDecks` and never deletes existing decks.

## 10. Main Flows

1. **Batch / Single Word Save (`POST /api/words`)**:
   - `handleSaveWordsRequest` accepts a single word object or `{ words: [...] }` (`1..500` items).
   - Reads the user's default `sourceLanguage` and `targetLanguage` from `user_preferences`.
   - Calls `account.database.rpc("ensure_lexemes", { p_entries })` in chunks of `LEXEME_CHUNK_SIZE = 250` (`vocabulary/server.ts:7, 134`).
   - Maps each word to its resolved `lexeme_id` and calls `account.database.rpc("upsert_user_vocabs", { p_rows })`.
2. **Cursor Pagination (`GET /api/words` & `GET /api/sentences`)**:
   - Returns up to 500 rows ordered by `saved_at DESC, id ASC`.
   - An exact Deck filter without literal search or a specific review status applies directly to the owner-scoped vocabulary query. Literal search and status filters still use `filter_user_vocabs`.
   - When 500 rows are returned, computes `nextCursor = formatPaginationCursor(last.saved_at, last.id)` (`<iso_timestamp_with_microseconds>|<uuid>`).
   - Subsequent requests pass `?cursor=<nextCursor>`, filtering via `saved_at.lt.<iso>,and(saved_at.eq.<iso>,id.gt.<id>)`.
3. **Deck Rename & Delete (`PATCH / DELETE /api/decks`)**:
   - Calls `rename_deck(p_old_name, p_new_name)` or `delete_deck(p_name)` RPC, which locks `user_preferences`, updates `decks` and `vocabs`, and rewrites `user_preferences.settings` (`activeDeck` and `vocabularyDecks`) in a single transaction.

## 11. Alternative Flows

- **Offline Queue Replay & Poison-Item Isolation (`vocabulary/background.ts:175-232`)**:
  - `syncPending()` sorts queued `save`, `edit`, and `delete` actions by timestamp (`a.at - b.at`).
  - If a batch `POST /api/words` fails with HTTP `400` or `409`, `syncPending()` retries items one by one; any invalid item or confirmed deletion conflict is appended to `chrome.storage.local.rejectedSyncItems` and removed from `savedWords` so valid items succeed.

## 12. Edge Cases

- **Deleting One Target Language Preserves Another (`vocabulary-sync.test.ts:165`)**: `DELETE /api/words` accepts optional `targetLanguage`, so deleting `"probe"` for `'ja'` does not delete `"probe"` saved for `'vi'`.
- **Partial Word Edit Preserves SRS (`vocabulary/server.ts:160`)**: `PATCH /api/words/[id]` updates only provided fields (`deck`, `context`, `translation`, `phonetic`, `targetLanguage`, `sourceLanguage`, `lemma`, `partOfSpeech`) and `saved_at`, leaving all SRS columns untouched.
- The Web edit form exposes the existing surface form, pronunciation and part of speech. Surface-form edits retain the lemma under the decision in [`CONFLICT-012`](../../governance/conflicts.md#conflict-012-editing-a-words-surface-form-and-vocabulary-identity).

- **Legacy default deck casing**: The shared deck list and word deck resolver normalize case variants of `"My words"` to its canonical label so the Extension treats them as the protected default.

## 13. Error Handling

- `400 Bad Request`: `"Invalid words"`, `"Invalid word"`, `"Invalid word ID"`, `"Invalid word update"`, `"Invalid offset"`, `"Invalid cursor"`, `"Invalid deck name"`, `"Too many decks"`, `"Invalid sentence"`, `"Invalid pagination"`.
- `401 Unauthorized`: `"Sign in required"`.
- `404 Not Found`: `"Word not found"`, `"Deck not found"`, `"Sentence not found"`.
- `409 Conflict` on capture returns a deletion warning. A single identity receives a UUID for explicit confirmation. No vocabulary rows from the batch commit.
- `409 Conflict`: `"Word already exists"` (`PATCH /api/words/[id]` on unique constraint `23505`), `"Deck already exists"`.
- `503 Service Unavailable`: `"Vocabulary service unavailable"`, `"Decks unavailable"`, `"Sentences unavailable"`.

## 14. Acceptance Criteria

- **`AC-003-01` (`observed`)**: **Given** a 500-word batch submitted to `POST /api/words`, **When** `handleSaveWordsRequest` processes the batch, **Then** it calls `ensure_lexemes` in chunks of at most 250 entries before calling `upsert_user_vocabs`, and if a later chunk fails, no vocab rows are written.
  - A batch keeps distinct lexical identities separate when a lemma or part of speech contains punctuation, while retaining the surface forms of a shared lexeme.
- **`AC-003-02` (`observed`)**: **Given** an existing saved word with `saved_at = 2026-10-26` and `reps = 1`, **When** `upsert_user_vocabs` receives a stale sync row for the same `(user_id, lexeme_id, target_language_code)` with `saved_at = 2026-10-25`, **Then** the newer `context`, `translation`, `phonetic`, `deck`, and `reps = 1` are preserved.

**Word and sentence pagination (`observed`).** Both list handlers preserve microseconds and reject timestamps PostgreSQL would reject, such as impossible dates, before querying rows. [Shared parser](../../../packages/shared/src/utils/index.ts)

- **`AC-003-03` (`observed`)**: **Given** a custom deck `"Empty deck"` and `"My words"`, **When** a user attempts to rename or delete `"My words"`, **Then** `/api/decks` returns HTTP `400` `{ error: "Invalid deck name" }`; when deleting `"Empty deck"`, its words move to `"My words"`.
- **`AC-003-04` (`observed`)**: **Given** a batch of offline queued words or sentences containing one invalid entry (HTTP `400`), **When** `syncPending()` or `syncPendingSentences()` runs, **Then** the invalid item is moved to `rejectedSyncItems` and all valid items finish syncing.
- **`AC-003-05` (`observed`)**: **Given** a lookup on a supported surface, **When** the learner selects a Deck and saves, **Then** the saved word uses that Deck and the selection becomes `activeDeck`.
- **`AC-003-06` (`observed`)**: **Given** an Add Vocab form, **When** lookup results arrive, **Then** unedited fields receive available data and user-edited fields are preserved.
- **`AC-003-07` (`observed`)**: **Given** a rejected sync item, **When** its owner repairs and retries it, **Then** it is moved to the appropriate queue without exposing other owners' items.
- **`AC-003-08` (`observed`)**: **Given** an individual deletion, **When** the learner undoes it within five seconds, **Then** the original record remains and no DELETE is sent; otherwise the durable owner-scoped operation is processed after the deadline.

- **`AC-003-09` (`observed`)**: **Given** configured or saved-word decks with case variants of `"My words"`, **When** the Extension builds its deck list or resolves a word deck, **Then** it uses the canonical `"My words"` label.
- **`AC-003-10` (`observed`)**: **Given** an authenticated request containing 1–500 UUIDs, **When** the batch move or immediate batch delete API runs, **Then** only rows owned by that account are affected and the response lists affected IDs. Batch deletion is immediate and has no Undo or revision guard; clients needing those protections stage conditional individual deletions.
- **`AC-003-11` (`observed`)**: **Given** a Web Deck library, **When** the learner selects a save destination or opens the Deck list, **Then** the current save Deck and protected system Deck are identified, and custom Decks can be renamed or deleted. The word list supports multi-selection, individual moves, and staged individual deletions with Undo; partial failures are reported.
- **`AC-003-12` (`observed`)**: **Given** selected words in the Extension Side Panel, **When** the learner moves or deletes them, **Then** only selected words visible under the current search, Deck and scope are processed; the existing owner-scoped offline queues and per-word deletion Undo apply, and errors are reported rather than silently discarding remaining selections. Switching to `On page` clears selection mode and does not display selection checkboxes.
- **`AC-003-16` (`observed`)**: **Given** selected words in the Web or Extension library, **When** the learner requests bulk deletion, **Then** an in-app confirmation is presented before deletion. Web editing dialogs constrain their height and allow their content to scroll.
- **`AC-003-17` (`observed`)**: **Given** an authenticated user with empty and populated Decks, **When** the Deck list is requested, **Then** counts are aggregated in the database in one owner-scoped RPC, without reading another user's rows.
- **`AC-003-18` (`observed`)**: **Given** an authenticated vocabulary list request with Deck, literal search or status filters, **When** it is paginated by cursor, **Then** only the user's matching rows are returned and invalid filters are rejected. Web Recall ends the filtered list at its own last page and loads the full matching set when starting a review session. [Recall pagination tests](../../../apps/web/src/features/learning-center/__tests__/RecallDeckWorkspace.test.tsx)
- **`AC-003-19` (`observed`)**: **Given** a saved sentence in Web, **When** the learner starts dictation, **Then** the original sentence is hidden while it is spoken and the learner types an answer; checking displays its accuracy and the original. If speech is unavailable, the learner may reveal the sentence or return to the library. An account change ends the active practice.
- **`AC-003-13` (`observed`)**: **Given** a Web deletion started for an account, **When** the account changes before the pending operation is staged, **Then** the operation is rejected or rolled back. Deck word counts reflect staged deletions and recover on Undo.

- **`AC-003-14` (`observed`)**: **Given** a Web Deck editor, **When** a learner uses Tab or Shift+Tab, **Then** focus stays inside the dialog; Escape closes it when idle and closing restores focus to the opener. Deck deletion confirmation is a styled native dialog on Web and Side Panel.
- **`AC-003-15` (`observed`)**: **Given** a saved word with review progress, **When** its surface form, pronunciation or part of speech is edited, **Then** its lemma and review progress are retained; a lexeme-and-target collision returns 409 and leaves the form available for correction.

- **`AC-003-20` (`observed`)** If the saved-sentences API is unavailable, the Deck library can load independently. The sentences tab shows a retry and can recover without leaving the page. A previously graded sentence enters the scheduled queue at its stored due time. New sentences can join a practice session and keep their New label until graded.

- **`AC-003-21` (`observed`)** The Side Panel keeps usable cached words visible when a refresh reports a transient sync error. It shows retry feedback, renders large lists incrementally, and searches the full loaded library.

- **`AC-003-22` (`verified`)** Given a full Extension sentence queue, adding a sentence preserves every pending entry, including entries from other accounts. If the active account can synchronize available entries, the new save can proceed. An Inspector retry at capacity keeps the rejected record available for repair later.
- **`AC-003-23` (`verified`)** A signed-out sentence is assigned to the first account that begins syncing it and retains that owner through interrupted uploads. When the server permanently rejects an initial authenticated save, the user receives an error and can repair the item in the Sync Inspector.

- **`AC-003-24` (`observed`)** When a learner saves or removes a sample word on the landing page, the button’s accessible name starts with its visible label and includes the sample word in the English and Vietnamese interfaces. The button exposes whether the word is saved and supports keyboard activation.
- **`AC-003-25` (`verified`)** When a Deck spans multiple vocabulary pages, Recall displays its full word total and identifies progress calculated from loaded words. A filtered result does not change the Deck total. A staged deletion of a loaded word reduces the total, Undo restores it, and committing the deletion keeps it reduced once. A page requested before the commit cannot reintroduce the removed word.
- **`AC-003-26` (`observed`)** Side Panel vocabulary and Deck summary labels meet WCAG AA text contrast in both themes.
- **`AC-003-27`** Given the Web Add Vocab or Edit Vocab form, when the learner opens a source or target language list, the selectable options are English and Vietnamese. Saving an unrelated edit to an existing word preserves its recorded language pair.

- **`AC-003-28`** Given an empty Web Deck, when a learner selects Add first word from the library or Deck detail, the word editor opens for that Deck. Saving uses the selected Deck even when the default save destination differs.
- **`AC-003-29`** Given eligible words, the Side Panel shelf displays the selected Deck’s practice count or a resume action. Browsing a different Deck preserves the practice session. The shelf shows the saved meaning, review stage and due badge when applicable. At 320 px the navigation appears above the words. Word Shelf search includes matches beyond the first 50 visible words and Load more appends the next batch.

- **`AC-003-30`** Saving a phrase from the web card retains its surface text, phrase identity and chosen Deck. It follows word sync, deletion and review rules. Grades made before a remote ID exists remain local.
- **`AC-003-31`** Saved form matching uses the source and target pair, the existing server form index and conservative local forms. Show the candidate when the surface differs or several identities match before moving or deleting. Additional meanings and examples are local notes and do not replace the Deck identity, grades or sync queue.

- **`AC-003-32`** Given a committed deletion, when a pending capture arrives for the same owner, lexeme and target, even with a future timestamp, the server rejects it. The owner can inspect, copy, clear or explicitly save the draft again. Web Add Vocab and Studio require a second Save action. Only the matching deletion ID permits a fresh schedule. Another account, target language or newer deletion cannot consume that confirmation.
- **`AC-003-33`** Given a remote word, when an offline Deck change and an independent meaning edit synchronize, both apply to the same ID without altering SRS. A deleted ID rejects the stale move or edit and unrelated captures proceed. Replacing a queued move retains the latest destination.

- **`AC-003-34`** A successful word capture must confirm the expected number of distinct identities in `saved`. If a proxy redirects, sends HTML or acknowledges a different count, keep the queued Extension word and save claim for retry. Keep the Web draft or Studio lookup available. A non-JSON 401 cannot establish that the user's session expired.
- **`AC-003-35`** A staged Extension word deletion shows a single five-second Undo in the originating Popup, Side Panel or page tab. Derive the surface from Chrome, isolate accounts, persist the deadline across worker restarts and update highlights everywhere. Show persistent deletion conflicts in the Side Panel.

## 15. Related API/Data Contracts

- OpenAPI: `/api/words`, `/api/words/{id}`, `/api/decks`, `/api/sentences`, `/api/sentences/{id}` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- Extension Messages: `save-word`, `list-words`, `update-word`, `move-word`, `delete-word`, `create-deck`, `rename-deck`, `delete-deck`, `save-caption-sentence`, `save-selection-sentence`, `sync-pending-sentences` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@vocamori/shared` (`vocabulary`, `utils`, `types`)
- `FEAT-001` (Auth & `userClient`)

## 17. Implementation References

**[Opt-in bilingual lookup](../FEAT-002-multi-engine-translation-and-dictionary/spec.md#hybrid-lookup).** For `REQ-008` and `REQ-012`, Quick Lookup submits the surface spelling plus the selected lemma, part of speech and translation. The current Deck and edited example stay on the draft. The existing owner checks, deletion confirmation, retry queue and lexical identity still apply.

- `apps/ext/src/ui/popup/controller.ts`

- `packages/shared/src/vocabulary/index.ts`
- `packages/shared/src/utils/index.ts`
- `apps/web/src/features/vocabulary/server.ts`
- `apps/web/src/features/vocabulary/decks-server.ts`
- `apps/web/src/features/vocabulary/sentences-server.ts`
- `apps/web/src/features/vocabulary/load-words.ts`
- `apps/web/src/features/vocabulary/load-sentences.ts`
- `apps/web/src/features/learning-center/SavedSentencesLibrary.tsx`
- `apps/ext/src/features/vocabulary/background.ts`
- `apps/ext/src/features/vocabulary/save-decks.ts`
- `apps/ext/src/features/vocabulary/sentences.ts`
- `apps/ext/src/ui/sidepanel/controller.ts`
- `supabase/migrations/20261026000000_learning_center.sql`
- `supabase/migrations/20261027000000_deck_management.sql`
- `supabase/migrations/20261028000000_vocab_sync_and_crud.sql`
- `supabase/migrations/20261030000000_vocab_mutation_revision.sql`
- [Deck counts RPC](../../../supabase/migrations/20261123000000_list_decks_with_counts.sql)

## 18. Test References

The [signed-in browser test](../../../scripts/testing/browser/test-phase-2a-browser.ts) checks a staged Web deletion followed by an Extension save. After the conflict notice, the owner must still have exactly one copy with the new revision, same ID and updated context.

- `apps/ext/tests/sidepanel-layout.test.ts`
- `apps/ext/tests/popup-accessibility.test.ts`

- [Web interaction tests](../../../apps/web/src/features/learning-center/__tests__/RecallDeckWorkspace.test.tsx)

- [Landing sample controls](../../../apps/web/src/app/__tests__/page.test.tsx) verify keyboard activation, accessible names and pressed state in both interface languages.
- [Recall vocabulary forms](../../../apps/web/src/features/learning-center/__tests__/RecallDeckWorkspace.test.tsx) cover the English and Vietnamese choices for new words and preservation of saved language codes when editing other fields.
- [Chromium layout check](../../../scripts/testing/browser/test-audit-layout-browser.ts) verifies Side Panel vocabulary label contrast.
- `apps/ext/tests/web-undo-broadcast.test.ts` verifies restoration reasons and account-scoped delivery between Web tabs.
- `scripts/testing/browser/test-phase-2a-browser.ts` (authenticated Deck/word actions, Studio and Popup save destination, Popup lookup race and save retry, local Extension queue recovery, and Side Panel search/scope)
- `apps/web/src/features/learning-center/__tests__/YouTubeStudio.test.tsx` (Studio default Deck and preference sync, retry to the chosen Deck, and stale lookup or save responses)
- `apps/ext/tests/popup-accessibility.test.ts` and `apps/ext/tests/sidepanel-layout.test.ts` (shared controls and Side Panel rail structure)
- `packages/shared/tests/shared.test.ts` (`"default deck keeps its canonical name when legacy casing varies"`)
- `apps/ext/tests/vocabulary-api.test.ts`
- `apps/ext/tests/vocabulary-sync.test.ts`
- `apps/ext/tests/cross-surface.test.ts`
- `apps/ext/tests/decks-api.test.ts`
- `apps/ext/tests/learning-center-api.test.ts`
- `apps/ext/tests/learning-center.test.ts`
- [Sentence queue tests](../../../apps/ext/tests/rejected-sync-races.test.ts) exercise a full queue, recovery, Inspector repair and owner isolation after interruption.
- `supabase/tests/learning_center.sql`

- [Deletion conflict SQL checks](../../../supabase/tests/vocab_deletion_conflicts.sql), [two-profile browser suite](../../../scripts/testing/browser/test-phase-2a-browser.ts), [worker regressions](../../../apps/ext/tests/vocabulary-sync.test.ts) and [HTTP tests](../../../apps/ext/tests/vocabulary-api.test.ts) cover the [deletion protocol](../../architecture/data-model.md#4-database-triggers--security-definer-rpcs-observed).

## 19. Known Gaps

Closing the originating surface hides its countdown. The durable deadline continues. Legacy entries with no surface appear in the Side Panel.

- Authenticated local browser regression covers Popup meaning/context, Side Panel speech, the saved-sentence sidebar and pagination, and idle Undo polling; two-profile evidence is recorded in [traceability](../../operations/traceability.md#verification-history).

1. The [Deck library API](../../../apps/web/src/features/vocabulary/decks-server.ts) counts all words in PostgreSQL. The [Recall Deck detail](../../../apps/web/src/features/learning-center/RecallDeckWorkspace.tsx) labels stage counts and study percentages based on loaded vocabulary when it shows a partial breakdown. Changes on another device appear when the Deck count is fetched again.
2. Deletions before the migration have no marker. A confirmed new save begins with no prior review history. Legacy clients need an upgrade to resolve a deletion conflict. Two offline edits to the same field remain order-dependent.
3. **Deletion while a save is unresolved**: An Extension word with an unconfirmed POST cannot be staged for deletion until sync succeeds. If offline, the learner must reconnect and retry; if the item was rejected after an earlier uncertain POST, it must be repaired and retried using the original identity. Clearing it or changing its identity does not reconcile the earlier request, so the old identity remains blocked. This avoids removing the local queue while an earlier save may already have reached the server. A definitive HTTP 400 on the first attempt clears the marker. A deletion conflict with a valid deletion ID clears the pending save claim even after an uncertain POST because the server has confirmed the deletion.
4. Two Chrome profiles with separate sessions exercised replay against local Supabase. Separate hardware, prolonged connectivity loss and deployment upgrades remain untested.

## 20. Open Questions

- Should users be able to bulk export/import `rejectedSyncItems` as JSON/CSV? The Inspector currently copies individual items as JSON.

## Extension workflow update

Word Shelf, Practice and Settings own separate scroll positions. Browsing a Deck does not change the default save Deck. Reading records are available from the shelf.

The shelf groups reading notes, saved sentence links, Deck management and export under Notes & tools. Multi-select mode offers the selected subset only. Cancel selection to practice the filtered results.

At high zoom the word heading wraps independently of audio, known, save and more actions.
