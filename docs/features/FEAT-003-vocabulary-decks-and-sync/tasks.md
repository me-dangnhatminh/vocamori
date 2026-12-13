---
id: TASKS-003
title: FEAT-003 Actionable Tasks — Rejected Sync Recovery & Deck Count Optimization
type: feature-tasks
status: draft
owner: extension
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: partial
evidence_level: proposed
depends_on:
  - PLAN-003
related_docs:
  - FEAT-003
---

# TASKS-003: FEAT-003 Actionable Task Breakdown

## Milestone 1: Rejected Sync Item Management (`Proposed`)
- [x] **TASK-003-01**: Add owner-scoped `list-rejected-sync`, `retry-rejected-sync` and `clear-rejected-sync` handlers restricted to Extension UI senders.
  - **Requirements**: `REQ-011`
  - **Target Files**: `apps/extension/src/features/vocabulary/background.ts`, `apps/extension/src/background/index.ts`, `docs/contracts/extension-messages.schema.json`
  - **Verification**: `pnpm --filter @lingora/extension test`
- [x] **TASK-003-02**: Add an Inspector in `apps/extension/src/ui/sidepanel/controller.ts` with repair, retry, copy and clear actions when `result.rejectedCount > 0`.
  - **Requirements**: `REQ-011`, `REQ-012`
  - **Target Files**: `apps/extension/src/ui/sidepanel/controller.ts`, `apps/extension/tests/vocabulary-sync.test.cjs`
  - **Verification**: `pnpm test`

## Milestone 2: Server-Side Deck Word Count Aggregation (implemented)
- [x] **TASK-003-03**: Add `public.list_decks_with_counts()` in `supabase/migrations/20261123000000_list_decks_with_counts.sql` and update `apps/web/src/features/vocabulary/decks-server.ts`.
  - **Requirements**: `REQ-009`
  - **Target Files**: `supabase/migrations/`, `apps/web/src/features/vocabulary/decks-server.ts`, `apps/extension/tests/decks-api.test.cjs`
  - **Verification**: `pnpm test` and `supabase/tests/learning_center.sql`
