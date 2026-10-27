---
id: TASKS-003
title: FEAT-003 Actionable Tasks — Rejected Sync Recovery & Deck Count Optimization
type: feature-tasks
status: draft
owner: extension
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: planned
evidence_level: proposed
depends_on:
  - PLAN-003
related_docs:
  - FEAT-003
---

# TASKS-003: FEAT-003 Actionable Task Breakdown

## Milestone 1: Rejected Sync Item Management (`Proposed`)
- [ ] **TASK-003-01**: Add `list-rejected-sync` and `clear-rejected-sync` message handlers to `apps/extension/src/features/vocabulary/background.ts` (scoped to `session.userId` and restricted to `isPopup(sender.url)`).
  - **Requirements**: `REQ-011`
  - **Target Files**: `apps/extension/src/features/vocabulary/background.ts`, `apps/extension/src/background/index.ts`, `docs/contracts/extension-messages.schema.json`
  - **Verification**: `pnpm --filter @lingora/extension test`
- [ ] **TASK-003-02**: Add a "Dismiss / Export rejected items" action in `apps/extension/src/ui/vocabulary.ts` when `result.rejectedCount > 0`.
  - **Requirements**: `REQ-011`, `REQ-012`
  - **Target Files**: `apps/extension/src/ui/vocabulary.ts`, `apps/extension/tests/vocabulary-sync.test.cjs`
  - **Verification**: `pnpm test`

## Milestone 2: Server-Side Deck Word Count Aggregation (`Proposed — Requires Human Approval`)
- [ ] **TASK-003-03**: Create migration `supabase/migrations/20261029000000_list_decks_rpc.sql` defining `public.list_user_decks()` with `LEFT JOIN public.vocabs GROUP BY decks.id` and update `apps/web/src/features/learning-center/decks-server.ts`.
  - **Requirements**: `REQ-009`
  - **Target Files**: `supabase/migrations/`, `apps/web/src/features/learning-center/decks-server.ts`, `apps/extension/tests/decks-api.test.cjs`
  - **Verification**: `pnpm test` and `supabase/tests/learning_center.sql`
