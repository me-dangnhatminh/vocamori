---
id: TASKS-004
title: FEAT-004 Actionable Tasks — SM-2 Formula Parity & Per-Grade Review History
type: feature-tasks
status: draft
owner: shared-domain
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: partial
evidence_level: proposed
depends_on:
  - PLAN-004
related_docs:
  - FEAT-004
  - DOC-CONFLICTS-001
---

# TASKS-004: FEAT-004 Actionable Task Breakdown

## Milestone 1: Resolve `CONFLICT-001` and `CONFLICT-009` (completed)

- [x] **TASK-004-01**: Following human confirmation, align shared SM-2 minimum interval, ease cap and decimal rounding with PostgreSQL; add paired parity tests.
  - **Requirements**: `REQ-013`, `CONFLICT-001`
  - **Target Files**: `packages/shared/src/srs/index.ts`, `packages/shared/tests/shared.test.ts`, `docs/governance/conflicts.md`
  - **Verification**: `bun run --filter @vocamori/shared test` and `supabase/tests/learning_center.sql`

## Milestone 2: Per-Grade Review Activity History in `/learning/vocab` (implemented; browser verification pending)

- [x] **TASK-004-02**: Implement `handleListReviewsRequest` in `apps/web/src/features/learning-center/reviews-server.ts` and expose `GET` in `apps/web/src/app/api/reviews/route.ts`.
  - **Requirements**: `REQ-013`, `REQ-014`
  - **Target Files**: `apps/web/src/features/learning-center/reviews-server.ts`, `apps/web/src/app/api/reviews/route.ts`, `apps/ext/tests/src-architecture.test.ts`, `docs/contracts/openapi.yaml`
  - **Verification**: `bun run test`
- [x] **TASK-004-03**: Update the `Activity` tab in `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx` to display per-event grades and record the [remaining history limitations](spec.md#19-known-gaps).
  - **Requirements**: `REQ-014`
  - **Target Files**: `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx`, [spec](spec.md)
  - **Verification**: `bun run typecheck && bun run test`
