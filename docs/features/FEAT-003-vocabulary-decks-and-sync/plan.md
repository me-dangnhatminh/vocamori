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
1. **Rejected Offline Sync Items (`apps/extension/src/ui/vocabulary.ts:865`, `apps/extension/src/features/vocabulary/background.ts:207`)**: Items rejected with HTTP `400` during sync are stored in `chrome.storage.local.rejectedSyncItems` and trigger the banner `"X item(s) could not be synced and were kept separately."`, but users currently have no UI or message action to inspect or clear those items.
2. **Deck Word Count Scaling (`apps/web/src/features/learning-center/decks-server.ts:11-16`)**: `GET /api/decks` fetches every `vocabs` row in 1,000-row pages over the network to count words per deck in JavaScript instead of aggregating in PostgreSQL.

## 2. Architecture & Boundary Impact
- **`apps/extension/src/features/vocabulary/background.ts`**: Add `list-rejected-sync` and `clear-rejected-sync` runtime message handlers (popup/sidepanel only, scoped to `session.userId`).
- **`apps/extension/src/ui/vocabulary.ts` & `VocabularyMarkup.tsx`**: Allow clicking the rejected-sync status banner to view or dismiss rejected items without altering the `.side-rail` grid layout invariant tested by `sidepanel-layout.test.cjs`.
- **`supabase/migrations/` & `apps/web/src/features/learning-center/decks-server.ts`**: Optional future SQL RPC `list_decks_with_counts()` to replace the 1,000-row loop while preserving the exact `{ decks: [{ name, wordCount }] }` response contract and existing tests in `decks-api.test.cjs`.

## 3. Phased Execution Strategy
1. **Phase 1**: Add extension message contracts (`list-rejected-sync`, `clear-rejected-sync`) to `docs/contracts/extension-messages.schema.json` and implement handlers in `vocabulary/background.ts`.
2. **Phase 2**: Wire a lightweight dismissal/export control in `apps/extension/src/ui/vocabulary.ts` and add unit tests in `apps/extension/tests/vocabulary-sync.test.cjs`.
3. **Phase 3**: Evaluate SQL deck count aggregation (requires human approval before changing `decks-server.ts` query mocks if tests mock `.from("vocabs").select("deck")`).
