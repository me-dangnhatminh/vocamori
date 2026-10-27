---
id: ADR-003
title: Offline-First Chrome Storage Queues & Idempotent Sync
type: adr
status: verified
owner: extension
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-ARCH-001
related_docs:
  - FEAT-003
  - FEAT-004
---

# ADR-003: Offline-First Chrome Storage Queues & Idempotent Sync

## 1. Decision Classification
- **Decision Origin**: `inferred-from-implementation` (explicitly tested in `apps/extension/tests/vocabulary-sync.test.cjs`, `extension.test.cjs`, and `learning-center.test.cjs`)
- **Status**: `verified`
- **Date Recorded**: 2026-10-27

## 2. Context & Problem Statement
Browser extension users frequently translate captions, save words/sentences, edit meanings, delete words, and grade flashcards while unauthenticated, offline, or when the backend API is temporarily unreachable. Blocking UI interactions on network round-trips or losing offline actions when switching accounts would degrade the extension experience.

## 3. Decision
Implement an **owner-scoped, offline-first synchronization architecture** in the Chrome Extension background worker (`apps/extension/src/features/vocabulary/background.ts`, `learning-center/background.ts`, `preferences/background.ts`):
1. Every local mutation (`savedWords`, `pendingWordEdits`, `pendingDeletions`, `pendingReviews`, `pendingSentences`, `pendingPreferencesByOwner`) is tagged with `ownerId: session?.userId || null` and a timestamp or UUID `clientMutationId`.
2. Legacy/anonymous ownerless words (`ownerId: null`) are claimed by the first account that signs in; subsequent account switches strictly isolate each owner's pending queues.
3. `overlayPendingWords()` replays local `save`, `edit`, and `delete` actions in chronological timestamp order (`a.at - b.at`) on top of the cached server word list (`wordCache`).
4. Server endpoints (`POST /api/sentences`, `POST /api/reviews`) enforce `UNIQUE (user_id, client_mutation_id)` for idempotent retry, and `upsert_user_vocabs` guards against stale timestamps (`excluded.saved_at >= vocabs.saved_at`).
5. Permanent validation failures (HTTP `400`) during batch/item sync are moved to `chrome.storage.local.rejectedSyncItems` so poison items never block the rest of the queue.

## 4. Rationale
- **Observed Evidence**: Comments in `apps/extension/src/features/vocabulary/background.ts:180` (*"// Legacy ownerless saves belong to the first account that signs in after migration."*) and `supabase/migrations/20261028000000_vocab_sync_and_crud.sql:5`.

## 5. Consequences
- **Positive**: Instant optimistic UI in the extension, zero cross-account data leakage on shared browsers, and resilience against network drops or malformed items.
- **Trade-offs**: Higher state management complexity in `apps/extension/src/features/vocabulary/background.ts`; items moved to `rejectedSyncItems` currently surface only as a count banner without a dedicated inspection UI (`PLAN-003`).

## 6. Verification & Implementation References
- **Source Files**: `apps/extension/src/features/vocabulary/background.ts`, `apps/extension/src/features/learning-center/background.ts`, `apps/extension/src/features/preferences/background.ts`
- **Automated Tests**: `apps/extension/tests/vocabulary-sync.test.cjs`, `apps/extension/tests/extension.test.cjs`
