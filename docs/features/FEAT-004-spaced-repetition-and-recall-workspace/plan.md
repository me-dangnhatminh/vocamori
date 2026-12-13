---
id: PLAN-004
title: FEAT-004 Remediation Plan — SM-2 TS/SQL Parity & Per-Grade Review History API
type: feature-plan
status: draft
owner: shared-domain
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: partial
evidence_level: proposed
depends_on:
  - FEAT-004
related_docs:
  - TASKS-004
  - DOC-CONFLICTS-001
  - DOC-STATES-001
---

# PLAN-004: FEAT-004 Remediation Plan

## 1. Objective & Evidence Basis

Address two explicitly evidenced gaps in `FEAT-004`:

1. **`CONFLICT-001` and `CONFLICT-009` (SM-2 Parity)**: Resolved after human confirmation: TypeScript follows PostgreSQL interval minimum, ease cap, and decimal rounding, with paired TypeScript/SQL tests.
2. **Deck Review History**: This was missing when the plan was written. As of 2026-11-19, `GET /api/reviews` and the Activity view are implemented; browser verification remains pending.

## 2. Architecture & Boundary Impact

- **`packages/shared/src/srs/index.ts`**: Aligned `computeSm2Review` with PostgreSQL following human confirmation.
- **`apps/web/src/app/api/reviews/route.ts` & `apps/web/src/features/learning-center/reviews-server.ts`**: Add `GET /api/reviews` (joining `public.reviews` and `public.vocabs` for the authenticated user, optionally filtered by `deck`) so the Activity tab in `RecallDeckWorkspace.tsx` can display recent `grade` (`again`, `hard`, `good`, `easy`) and `reviewed_at` timestamps.

## 3. Phased Execution Strategy

1. **Phase 1 (completed)**: Shared scheduler aligned with PostgreSQL; parity cases cover TypeScript and SQL.
2. **Phase 2 (implemented)**: Add `GET` handler to `apps/web/src/app/api/reviews/route.ts` (`handleListReviewsRequest`), update the route contract, and render per-grade history in `RecallDeckWorkspace.tsx`. The user authorized this as part of the supplied plan; integrated browser verification is still pending.
