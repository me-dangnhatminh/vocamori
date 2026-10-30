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
  - DOC-STATES-001
---

# PLAN-003: FEAT-003 Remediation Plan

## 1. Objective & Evidence Basis
While `FEAT-003` is functionally implemented and verified, repository analysis identified two concrete follow-up gaps grounded in existing code:
1. **Rejected Offline Sync Items**: The former banner-only gap is addressed by the Side Panel Inspector and owner-scoped retry, copy and clear actions. See [`FEAT-003`](spec.md) and `apps/extension/tests/cross-surface.test.cjs`.
2. **Deck Word Count Scaling (`apps/web/src/features/learning-center/decks-server.ts:11-16`)**: `GET /api/decks` fetches every `vocabs` row in 1,000-row pages over the network to count words per deck in JavaScript instead of aggregating in PostgreSQL.

## 2. Architecture & Boundary Impact
- **`apps/extension/src/features/vocabulary/background.ts`**: Add `list-rejected-sync` and `clear-rejected-sync` runtime message handlers (popup/sidepanel only, scoped to `session.userId`).
- **`apps/extension/src/ui/vocabulary.ts` & `VocabularyMarkup.tsx`**: Allow clicking the rejected-sync status banner to view or dismiss rejected items without altering the `.side-rail` grid layout invariant tested by `sidepanel-layout.test.cjs`.
- **`supabase/migrations/` & `apps/web/src/features/learning-center/decks-server.ts`**: Optional future SQL RPC `list_decks_with_counts()` to replace the 1,000-row loop while preserving the exact `{ decks: [{ name, wordCount }] }` response contract and existing tests in `decks-api.test.cjs`.

## 3. Phased Execution Strategy
1. **Completed**: Add owner-scoped list, retry and clear contracts and an Inspector in the Side Panel. The original payload can be copied as JSON.
2. **Deferred to 2B**: Evaluate SQL deck count aggregation. Phase 2A adds a separate vocabulary revision migration to protect staged deletions against already-committed updates.
