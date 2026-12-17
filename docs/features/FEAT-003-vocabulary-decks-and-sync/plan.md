---
id: PLAN-003
title: FEAT-003 Remediation Plan — Rejected Sync Recovery UI & SQL Deck Count Aggregation
type: feature-plan
status: draft
owner: extension
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: partial
evidence_level: proposed
depends_on:
  - FEAT-003
related_docs:
  - TASKS-003
---

# PLAN-003: FEAT-003 Remediation Plan

## 1. Objective & Evidence Basis

While `FEAT-003` is functionally implemented and verified, repository analysis identified two concrete follow-up gaps grounded in existing code:

1. **Rejected Offline Sync Items**: The former banner-only gap is addressed by the Side Panel Inspector and owner-scoped retry, copy and clear actions. See [`FEAT-003`](spec.md) and `apps/ext/tests/cross-surface.test.ts`.
2. **Deck Word Count Scaling**: `GET /api/decks` now uses the owner-scoped `list_decks_with_counts()` RPC to aggregate counts in PostgreSQL, including empty Decks.

## 2. Architecture & Boundary Impact

- **`apps/ext/src/features/vocabulary/background.ts`**: Add `list-rejected-sync` and `clear-rejected-sync` runtime message handlers (popup/sidepanel only, scoped to `session.userId`).
- **`apps/ext/src/ui/sidepanel/controller.ts` & `VocabularyMarkup.tsx`**: Allow clicking the rejected-sync status banner to view or dismiss rejected items without altering the `.side-rail` grid layout invariant tested by `sidepanel-layout.test.ts`.
- **`supabase/migrations/` & `apps/web/src/features/vocabulary/decks-server.ts`**: `list_decks_with_counts()` replaces the 1,000-row loop while preserving the `{ decks: [{ name, wordCount }] }` response contract.

## 3. Phased Execution Strategy

1. **Completed**: Add owner-scoped list, retry and clear contracts and an Inspector in the Side Panel. The original payload can be copied as JSON.
2. **Implemented**: SQL Deck count aggregation. Phase 2A separately added a vocabulary revision migration to protect staged deletions against already-committed updates.

## 4. Cross-device deletion and offline replay

For `REQ-011`, store a random deletion ID per owner, lexeme and target language. Check it inside the write transaction even if a device clock runs ahead. Serialize saves and individual or bulk deletion for the same account. A conflict rejects the whole vocabulary batch. Replay single items in the worker, retain conflicts for inspection, and allow an explicit new save with the matching deletion ID. Never reconstruct a removed schedule from a client cache. An offline move patches only the Deck by ID.

Deploy the additive migration before the API and the updated clients. A legacy client cannot silently recreate a deleted item and may require an upgrade to resolve a conflict. Verify PostgreSQL owner isolation, stale IDs, mixed batches, Undo and explicit new saves in two isolated Chrome profiles against disposable local accounts. No production migration is part of this check.
