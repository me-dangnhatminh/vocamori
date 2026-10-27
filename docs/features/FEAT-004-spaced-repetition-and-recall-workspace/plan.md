---
id: PLAN-004
title: FEAT-004 Remediation Plan — SM-2 TS/SQL Parity & Per-Grade Review History API
type: feature-plan
status: draft
owner: shared-domain
version: 1.0.0
last_reviewed: 2026-10-27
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
1. **`CONFLICT-001` (SM-2 `easy` Formula Parity)**: Align `computeSm2Review` in `packages/shared/src/srs/index.ts:75` (`(prevInterval || 2)` and uncapped `ease + 0.15`) with PostgreSQL `public.review_vocab` (`greatest(v_word.interval_days, 2)` and `least(9.99, v_ease + 0.15)` in `supabase/migrations/20261026000000_learning_center.sql:446`).
2. **Deck Review History (`apps/web/src/features/learning-center/RecallDeckWorkspace.tsx:419`)**: The UI currently displays *"Lịch sử chi tiết từng mức đánh giá chưa có trong dữ liệu trả về của API"* because `GET /api/reviews` does not exist yet to read `public.reviews` rows for a deck.

## 2. Architecture & Boundary Impact
- **`packages/shared/src/srs/index.ts`**: Update `easy` branch in `computeSm2Review` after human sign-off on `CONFLICT-001`.
- **`apps/web/src/app/api/reviews/route.ts` & `apps/web/src/features/learning-center/reviews-server.ts`**: Add `GET /api/reviews` (joining `public.reviews` and `public.vocabs` for the authenticated user, optionally filtered by `deck`) so the Activity tab in `RecallDeckWorkspace.tsx` can display recent `grade` (`again`, `hard`, `good`, `easy`) and `reviewed_at` timestamps.

## 3. Phased Execution Strategy
1. **Phase 1 (Requires Human Approval on `CONFLICT-001`)**: Align `computeSm2Review` and add parity unit tests in `packages/shared/tests/shared.test.cjs`.
2. **Phase 2 (Requires Human Approval on `src-architecture.test.cjs` Route Contract)**: Add `GET` handler to `apps/web/src/app/api/reviews/route.ts` (`handleListReviewsRequest`), update `src-architecture.test.cjs`, and render per-grade history in `RecallDeckWorkspace.tsx`.
