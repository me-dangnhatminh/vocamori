---
id: TASKS-004
title: FEAT-004 Actionable Tasks — SM-2 Formula Parity & Per-Grade Review History
type: feature-tasks
status: draft
owner: shared-domain
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: planned
evidence_level: proposed
depends_on:
  - PLAN-004
related_docs:
  - FEAT-004
  - DOC-CONFLICTS-001
---

# TASKS-004: FEAT-004 Actionable Task Breakdown

## Milestone 1: Resolve `CONFLICT-001` (SM-2 `easy` Parity) (`Proposed — Requires Human Approval`)
- [ ] **TASK-004-01**: Confirm with human maintainer whether SQL `greatest(interval_days, 2)` is canonical, then update `computeSm2Review` in `packages/shared/src/srs/index.ts:75` to `Math.max(prevInterval, 2)` and `Math.min(9.99, Number((ease + 0.15).toFixed(2)))`.
  - **Requirements**: `REQ-013`, `CONFLICT-001`
  - **Target Files**: `packages/shared/src/srs/index.ts`, `packages/shared/tests/shared.test.cjs`, `docs/operations/conflicts.md`
  - **Verification**: `pnpm --filter @lingora/shared test`

## Milestone 2: Per-Grade Review Activity History in `/learning/vocab` (`Proposed — Requires Human Approval`)
- [ ] **TASK-004-02**: Implement `handleListReviewsRequest` in `apps/web/src/features/learning-center/reviews-server.ts` and expose `GET` in `apps/web/src/app/api/reviews/route.ts`.
  - **Requirements**: `REQ-013`, `REQ-014`
  - **Target Files**: `apps/web/src/features/learning-center/reviews-server.ts`, `apps/web/src/app/api/reviews/route.ts`, `apps/extension/tests/src-architecture.test.cjs`, `docs/contracts/openapi.yaml`
  - **Verification**: `pnpm test`
- [ ] **TASK-004-03**: Update the `Activity` tab in `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx:417` to display per-event `grade` badges and remove the limitation notice in `docs/STATES.md`.
  - **Requirements**: `REQ-014`
  - **Target Files**: `apps/web/src/features/learning-center/RecallDeckWorkspace.tsx`, `docs/STATES.md`
  - **Verification**: `pnpm typecheck && pnpm test`
