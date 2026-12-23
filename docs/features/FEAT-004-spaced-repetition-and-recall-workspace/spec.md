---
id: FEAT-004
title: SM-2 Spaced Repetition, Active Recall & Study Workspace
type: feature-spec
status: draft
owner: shared-domain
version: 1.0.1
last_reviewed: 2026-12-17
implementation_state: partial
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - FEAT-003
related_docs:
  - PLAN-004
  - TASKS-004
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
---

# FEAT-004: SM-2 Spaced Repetition, Active Recall & Study Workspace

Shared owns SRS calculation, practice eligibility, masking and card rules. Recall and Side Panel Study render the same review-grade controls. Web Recall keeps account-scoped practice settings, mixed modes and its session configuration. Extension `features/practice` owns snapshot selection for the Side Panel, including known-word exclusion, and the vocabulary worker retains review replay. The Side Panel includes the owner captured with its queue when it grades a card.

## 1. Metadata

- **Feature ID**: `FEAT-004`
- **Status**: `draft`
- **Implementation State**: `partial` (SM-2 scheduling, idempotent reviews, Web and Extension practice, and recent per-grade Activity history are implemented; see Known Gaps).
- **Evidence Level**: `observed`
- **Owner**: `shared-domain` / `backend` / `extension`

## 2. Feature Overview

Provides spaced repetition scheduling (`SM-2`) and multi-mode vocabulary study across the Web Recall Deck Workspace (`apps/web/src/features/learning-center/RecallDeckWorkspace.tsx`) and the Chrome Extension Side Panel (`apps/ext/src/ui/sidepanel/controller.ts`), backed by pure functions in `@vocamori/shared/srs` and `@vocamori/shared/practice` and the transactional `public.review_vocab` PostgreSQL RPC.

## 3. Goal

Help learners retain saved vocabulary through customizable, context-aware practice sessions (Flashcards, Active Recall cloze sentences, Audio Dictation, Quick Quiz, and Reverse Recall) with idempotent cloud progress tracking.

## 4. Actors and Permissions

- **Anonymous Extension User**: Can practice saved words in the Extension Side Panel (`vocabulary.html`) with local SM-2 state stored in `chrome.storage.local.wordSrsMap` under `anonymous:<word>`.
- **Authenticated User (`authenticated`)**: Can practice in both Web (`/learning/vocab`) and Extension Side Panel, persisting review events via `POST /api/reviews` → `public.review_vocab(p_vocab_id, p_grade, p_mutation_id)`.

## 5. Scope

- SM-2 computation (`computeSm2Review`), due checking (`isWordDue`), deck counts (`wordCounts`), and queue generation (`recallQueue`, `parseRecallSettings`) in `packages/shared/src/srs/index.ts`.
- Cloze word masking (`maskWordInContext`) in `packages/shared/src/practice/index.ts`.
- Server review endpoints (`GET` and `POST /api/reviews`, `apps/web/src/features/learning-center/reviews-server.ts`) and `public.review_vocab` RPC (`supabase/migrations/20261026000000_learning_center.sql:399`).
- Web study workspace (`RecallDeckWorkspace.tsx`) and Extension Side Panel practice stage (`apps/ext/src/ui/sidepanel/controller.ts`, `practice-queue.ts`).

## 6. Out of Scope

- Custom user-configurable SM-2 ease multipliers or custom step intervals.
- Sentence scheduling is covered by [FEAT-003](../FEAT-003-vocabulary-decks-and-sync/spec.md). [The grading policy remains under review](../../governance/conflicts.md#conflict-021-saved-sentence-review-specification-drift).

## 7. Preconditions

- User has at least 1 saved word in the selected Deck (or at least 2 words in the same target language with distinct meanings for `quiz` mode, or a word with a matching context sentence for `recall` mode).

## 8. Functional Requirements

- **`REQ-013`**: Compute SM-2 progressions for `again`, `hard`, `good`, and `easy` grades and persist reviews idempotently via `POST /api/reviews` (`clientMutationId`).
- **`REQ-014`**: Provide Web `/learning/vocab` Deck Library, Deck Detail, Study Setup (`order`, `scope`, selected modes, `limit`, `direction`), and 4 interactive study modes (`flashcard`, `recall`, `dictation`, `quiz`) with keyboard shortcuts (`Space`, `1`–`4`). Multiple modes can be combined and custom session limits are supported.
- **`REQ-015`**: Provide Extension Side Panel Practice (`flashcard`, `cloze`, `dictation`, `reverse`) snapshotting the session queue via `selectSidePanelPracticeQueue`.
- The Deck Activity tab loads recent per-grade review events, supports retry on failure, and refreshes after grading. Equal-priority due words are ordered by due time.
- Recall uses shared `Input` for Deck and vocabulary search, `Select` for sorting and vocabulary status, and `Text` for filtered empty states. The workspace owns query, pagination and study state.

## 9. Business Rules

- **`BR-SRS-001`**: `isWordDue(word, now)` is `true` only when `word.srs` exists, `word.srs.stage !== "new"`, and `word.srs.dueAt <= now`.
- **`BR-SRS-002`**: `review_vocab` is idempotent for `(user_id, client_mutation_id)` when `(vocab_id, grade)` match (`replayed: true`), and raises `23505` (`409 Conflict`) if the same `client_mutation_id` is reused for a different word or grade.
- **`BR-SRS-004`**: Shared previews follow PostgreSQL numeric arithmetic, including the Easy minimum and ease cap; Web shows predicted intervals.
- **`BR-SRS-003`** governs [eligibility, masking and session size](../../product/requirements.md#scheduling-and-study-eligibility). Apply eligibility before assigning modes. During Quick Quiz, missing meanings can be fetched before presenting distinct answers.
- **SM-2 Grade Progression Rules (`Observed`)**:
  - `again`: `stage = 'learning'`, `intervalDays = 0`, `easeFactor = max(1.30, ease - 0.20)`, `reps = 0`, `lapses = lapses + 1`, `dueAt = now + 10 minutes`.
  - `hard`: `intervalDays = reps === 0 ? 1 : max(1, round(prevInterval * 1.2))`, `easeFactor = max(1.30, ease - 0.15)`, `reps = reps + 1`, `stage = intervalDays >= 14 ? 'mastered' : 'review'`.
  - `good`: `intervalDays = reps === 0 ? 1 : reps === 1 ? 3 : max(2, round(prevInterval * ease))`, `easeFactor = ease`, `reps = reps + 1`, `stage = intervalDays >= 14 ? 'mastered' : 'review'`.
  - `easy`: `intervalDays = reps === 0 ? 4 : max(4, round(max(prevInterval, 2) * ease * 1.3))`, `easeFactor = min(9.99, ease + 0.15)`, `reps = reps + 1`, `stage = intervalDays >= 10 ? 'mastered' : 'review'`.

## 10. Main Flows

1. **Web Recall Session Flow (`RecallDeckWorkspace.tsx`)**:
   - Learner clicks **Quick Learn** using saved per-deck settings (defaults when absent), configures **Study Setup**, or opens `?start=due` for a snapshot of all due words across decks.
   - `recallQueue(selectedWords, settings)` builds the ordered word list.
   - For each card, the learner reveals the flashcard (`Space`) or checks their typed/selected answer (`recall`, `dictation`, `quiz`).
   - If `meaning` is missing on a flashcard or quiz choice, the workspace fetches it on demand from `POST /api/translate`.
   - Learner grades `1` (`again`), `2` (`hard`), `3` (`good`), or `4` (`easy`), calling `POST /api/reviews` with a fresh `clientMutationId`.
2. **Extension Side Panel Practice Flow (`src/ui/sidepanel/practice.tsx`)**:
   - The shelf and Practice tab share the selected Deck and session. [Queue selection](../../../apps/ext/src/features/practice/queue.ts) excludes Known words and takes due and new words, falling back to all eligible words when none are due or new.
   - Space reveals a flashcard. Enter checks a typed answer. The learner can also reveal the answer directly. The [card](../../../apps/ext/src/ui/sidepanel/PracticeCard.tsx) uses the shared grade controls and interval previews. Keys 1 through 4 rate a revealed card outside editable fields.
   - The [session controller](../../../apps/ext/src/ui/sidepanel/practice.tsx) sends `review-word` with the session owner, tracks accepted grades and offers another session or a return to the library.

## 11. Alternative Flows

- **Flashcard translation failure**: A revealed flashcard remains gradable after a meaning lookup fails; the learner can retry the lookup. Reverse-direction cards show the source word if the meaning is unavailable.
- **Interrupted Web review**. Before posting, [Recall](../../../apps/web/src/features/learning-center/RecallDeckWorkspace.tsx) saves the word ID, grade and mutation ID to [account-specific session storage](../../../apps/web/src/features/learning-center/interrupted-review.ts). Reopening the workspace in the same tab offers a retry or dismissal before a new word session. The retry uses the original identifiers, and the server returns the current schedule even if the original request succeeded. A successful response, dismissal, or definitive rejection clears the matching attempt.
- **Offline Review Queueing in Extension**
  - For a signed-in learner with a server word ID, `review-word` immediately updates `chrome.storage.local.wordSrsMap`, appends a `PendingReview` item to `pendingReviews`, and attempts `syncPendingReviews()`. If offline, returns `{ ok: true, srs: nextRecord, pending: true }` and retries on next connection while keeping the newer local SRS visible (`attachSrsToWords`).
  - For a word without a server ID, the grade remains local under the signed-in account or anonymous profile as specified by [AC-003-30](../FEAT-003-vocabulary-decks-and-sync/spec.md#14-acceptance-criteria). It does not enter the cloud queue.
  - [Shared schedule validation](../../../packages/shared/src/srs/index.ts) checks stage, counters, ease, timestamps and the word ID when supplied. Both surfaces retain the original mutation for retry if the response lacks a usable schedule.

## 12. Edge Cases

- **CJK Cloze Masking (`packages/shared/src/practice/index.ts:171`)**: When `CJK_CHAR.test(needle)` is true (e.g., Japanese `"勉強"` inside `"毎日日本語を勉強します"`), `maskWordInContext` masks the target substring directly without requiring whitespace word boundaries.
- **Latin Whole-Word Cloze Masking**: For Latin scripts, `maskWordInContext("learn", "We relearn daily")` returns `null` because `"learn"` is preceded by alphanumeric characters.

## 13. Error Handling

- `400 Bad Request`: `"Invalid JSON"`, `"Invalid review"` (missing/non-UUID `wordId` or `clientMutationId`, or invalid `grade`).
- `401 Unauthorized`: `"Sign in required"`.
- `404 Not Found`: `"Word not found"` (`P0002`).
- `409 Conflict`: `"Mutation ID already used"` (`23505` when `clientMutationId` is reused with different parameters).
- `503 Service Unavailable`: `"Review unavailable"`.

## 14. Acceptance Criteria

- **`AC-004-01` (`observed`)**: **Given** a saved word and a `clientMutationId`, **When** `POST /api/reviews` (`review_vocab`) is called twice with the same `(wordId, grade, clientMutationId)`, **Then** the first call increments `reps` to `1` (`replayed: false`) and the second call returns `reps: 1` (`replayed: true`) without double-incrementing.
- **`AC-004-02` (`observed`)**: **Given** a saved word `"learn"` with context `"We relearn daily"`, **When** `maskWordInContext("learn", "We relearn daily")` runs, **Then** it returns `null` and excludes the word from `mode: "recall"` queues; whereas for `"勉強"` in `"毎日日本語を勉強します"`, it returns `"毎日日本語を_____します"`.
- **`AC-004-09` (`observed`)**: **Given** multiple selected study modes, **When** a queue is built, **Then** each word with at least one eligible mode remains and receives an eligible mode in rotation. A custom limit from 1 to 500 is preserved; invalid limits fall back to 10.
- **`AC-004-03` (`observed`)**: **Given** a deck with `review` due words, `learning` due words, and `new` words, **When** `recallQueue` runs with `order: "priority"` and `scope: "dueNew"`, **Then** it orders `review` due words first (`rank 0`), `learning` due words second (`rank 1`), and `new` words third (`rank 2`).
- **`AC-004-04` (`observed`)**: **Given** an active practice session in the Extension Side Panel (`selectSidePanelPracticeQueue`), **When** a learner grades a card so it is no longer due, **Then** the snapshotted `practiceQueue` length remains unchanged for the rest of the session.
- **`AC-004-05` (`observed`)**: **Given** due words across multiple decks plus new and future words, **When** all-due review starts, **Then** all due words appear once and the other words are excluded from the snapshot.
- **`AC-004-06` (`observed`)**: **Given** a Quick Quiz question, **When** options are built, **Then** distractors come from the same deck and target language and their meanings are distinct.
- **`AC-004-07` (`observed`)**: **Given** matching review state, **When** a grade is computed by TypeScript and PostgreSQL, **Then** the interval and ease match, including Easy's two-day minimum, 9.99 ease cap and decimal ties; Web grading buttons display the interval calculated from the shared scheduler.

- **`AC-004-08` (`observed`)**: **Given** a context containing repeated occurrences of a saved word, **When** Active Recall builds the prompt, **Then** every case-insensitive whole-word occurrence is masked; CJK terms are matched as substrings. Inflected forms are not implicitly masked.
- **`AC-004-10` (`observed`)**: **Given** reviews of words in the selected Deck, **When** Activity loads, **Then** it displays recent grades and review times, with loading, empty and retry states. The API returns only the authenticated user's events.

- **`AC-004-11` (`observed`)** When a Deck has words beyond the initial account page, Quick Learn requests the selected Deck and builds a session with its saved settings. A learner can reach Setup and Activity using the arrow keys in the Deck tab list.

- **`AC-004-12`** Given an Active Recall card, when the learner reaches the prompt, the answer field receives focus. A blank guess cannot be submitted. Show answer reveals the word and any saved meaning before grading.
- **`AC-004-13`** Given an unconfirmed Web rating, when the learner retries in the same session, the request reuses the mutation ID and grade. The card and progress stay in place until confirmation. A rejected or deleted word offers a return to the library. On completion, [the session summary](../../../apps/web/src/features/learning-center/StudySummary.tsx) counts confirmed ratings and lists Again and Hard words with the server’s next review time in the learner’s local time zone.
- **`AC-004-14`** Given a typed Side Panel exercise, switching modes, tabs or UI language preserves the draft for that mode on the current card. Check requires a nonblank answer. Show answer allows self-assessment without a guess. An unavailable meaning still allows revealing the word.
- **`AC-004-15`** Given a revealed card, one rating can be in flight. A rejected rating retains the card. The summary counts accepted grades and lists Again and Hard words with their next review times when returned. Pending counts describe the worker response at grading time. A late response after an account change cannot populate the new session.

- **`AC-004-16`** Given an unconfirmed Web word rating and available session storage, when the learner reloads Recall in the same tab, only that account can retry or dismiss it. A retry sends the exact original grade, word ID and mutation ID. No request is sent just by reopening the workspace.
- **`AC-004-17`** Given a Side Panel rating, when the server confirms it, the worker returns that mutation’s schedule even if another device had already advanced the word. A deleted word returns an error and the worker removes only the affected owner's mutation. An incomplete confirmation stays pending. For words awaiting their first server ID, the same spelling in another account or a signed-out profile does not inherit local progress. Homographs with different lexical identities have separate local schedules.

- **`AC-004-18`** Given a loaded word scheduled for later, when its due time arrives with Recall open, [the review clock](../../../apps/web/src/features/learning-center/useReviewClock.ts) refreshes the counts and study options without reloading or changing the active session snapshot. [Web tests](../../../apps/web/src/features/learning-center/__tests__/RecallDeckWorkspace.test.tsx) exercise the final millisecond of the ten-minute Again interval.

## 15. Related API/Data Contracts

- OpenAPI: `GET` and `POST /api/reviews` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- Extension Messages: `review-word` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@vocamori/shared` (`srs`, `practice`)
- `FEAT-002` (on-demand meaning lookup via `/api/translate`)
- `FEAT-003` (Vocabulary & Decks)

## 17. Implementation References

**[Opt-in bilingual lookup](../FEAT-002-multi-engine-translation-and-dictionary/spec.md#hybrid-lookup).** For `REQ-013` through `REQ-015`, the Add Vocab dialog preserves manually edited suggestions and saves the selected sense. The Side Panel keeps incomplete results on the current card only. Lookup does not submit a grade or replace a saved schedule.

- `apps/ext/src/ui/sidepanel/PracticeCard.tsx`
- `apps/ext/src/ui/sidepanel/practice.tsx`

- `packages/shared/src/srs/index.ts`
- `packages/shared/src/practice/index.ts`
- `apps/web/src/app/api/reviews/route.ts`
- `apps/web/src/features/learning-center/reviews-server.ts`
- `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx`
- `apps/ext/src/features/practice/queue.ts`
- `apps/ext/src/ui/sidepanel/controller.ts`
- `apps/ext/src/features/vocabulary/background.ts`
- `supabase/migrations/20261026000000_learning_center.sql`

## 18. Test References

- `apps/ext/tests/sidepanel-layout.test.ts`
- `apps/ext/tests/practice-session.test.ts`

- [Web interaction tests](../../../apps/web/src/features/learning-center/__tests__/RecallDeckWorkspace.test.tsx) exercise retry after remount, owner isolation, invalid stored data and dismissal. [Worker tests](../../../apps/ext/tests/vocabulary-sync.test.ts) cover owner separation, the confirmed schedule, incomplete responses and a deleted word. [Shared tests](../../../packages/shared/tests/shared.test.ts) check malformed schedules and mismatched word IDs.

- `scripts/testing/browser/test-phase-2a-browser.ts` (shared search and status filter at narrow widths, direct-link custom limit, multiple-mode summary, and failed-translation grading)
- `packages/shared/tests/shared.test.ts` (Tests 6 & 7; `"active recall masks every matching whole word and CJK occurrence"`)
- `apps/ext/tests/learning-center.test.ts` (`"active recall masks only the saved whole word in its real context"`, `"recall Deck queue keeps unique IDs, SRS priority, scope and active recall eligibility"`)
- `apps/ext/tests/learning-center-api.test.ts` (`"review and overview handlers expose account and RPC failures"`)
- `apps/ext/tests/vocabulary-sync.test.ts` (`"review retries the same mutation ID and keeps the latest SRS"`, `"a partially synced review batch keeps the later offline grade visible"`)
- `apps/ext/tests/practice-queue.test.ts`
- `supabase/tests/learning_center.sql`
- `supabase/tests/srs_grade_parity.sql` and `packages/shared/tests/shared.test.ts` (paired first-review cases for all four grades)
- `apps/web/src/features/learning-center/__tests__/RecallDeckWorkspace.test.tsx` (all-due pagination, preserving the next card on refresh, and ending a filtered list at its own cursor)

- [TypeScript versus PostgreSQL](../../../scripts/testing/check-srs-parity.ts) compares every four-grade sequence and retries each mutation.

## 19. Known Gaps

Side Panel drafts and results live in memory until the card or session changes. Closing the panel discards them. The summary does not poll for subsequent sync completion.

Reloading ends the Web session and clears its summary. One unconfirmed rating can be recovered in the same tab when session storage is available. Closing the tab or disabling session storage can lose the retry. Confirmed reviews remain in PostgreSQL.

Grades before a remote ID exists stay local. The Side Panel supplies the queued lexical identity. A legacy spelling-only grade migrates only for an unambiguous local match. The worker never assigns legacy anonymous grades to an account.

1. **History scope**: Activity shows up to 30 events for words currently in the selected Deck. Moving a word changes where its history appears; deleting it cascades its review events. Browser integration coverage remains outstanding.

## 20. Open Questions

- Should Active Recall also mask inflected variants? See the [verification history](../../operations/traceability.md#verification-history).

## Extension workflow update

Practice can start from a Deck or a snapshot of selected or filtered words. Preview due, new and extra counts. Extra grades use the same scheduling operation. One paused session can be retained in memory while the panel stays open. Clear sessions on owner change and skip deleted cards. Preserve answer drafts across pause and mode changes.

Deck, counts, session options and word actions share a compact toolbar. Editing hides unrelated actions. The schedule reminder appears in the session preview or when grading, once per view.

Stack Deck and session actions and wrap the progress label and Deck name on very narrow panels.
