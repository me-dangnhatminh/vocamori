---
id: ADR-006
title: Publishable-Key Authentication with PostgreSQL RLS & Security-Definer RPCs
type: adr
status: verified
owner: security
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-ARCH-002
related_docs:
  - DOC-STD-003
  - ADR-002
---

# ADR-006: Publishable-Key Authentication with PostgreSQL RLS & Security-Definer RPCs

## 1. Decision Classification

- **Decision Origin**: `explicitly-documented` ([security standard](../../standards/security.md), [architecture tests](../../../apps/ext/tests/src-architecture.test.ts), [migrations](../../../supabase/migrations/))
- **Status**: `verified`
- **Date Recorded**: 2026-10-27

## 2. Context & Problem Statement

Using a Supabase `service_role` key in application servers bypasses PostgreSQL Row-Level Security (RLS), meaning any missing `.eq("user_id", ...)` filter in TypeScript would cause a catastrophic cross-account data leak, and accidental bundling would expose full database control.

## 3. Decision

1. Configure `apps/web` with **only** `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (`.env.example`, `apps/web/src/lib/supabase/server.ts`). Prohibit `SERVICE_ROLE` across both `apps/web` and `apps/ext`.
2. In `userClient(request)`, verify the incoming `Authorization: Bearer <token>` via `verifier.auth.getUser(token)`, then instantiate a request-scoped Supabase client forwarding `Authorization: Bearer <token>` so PostgreSQL sets `auth.uid()` for every query.
3. Enforce RLS (`(select auth.uid()) = user_id`) on all user tables (`user_preferences`, `vocabs`, `decks`, `sentences`, `reviews`) and also include explicit `.eq("user_id", account.userId)` filters in TypeScript as defense-in-depth.
4. Encapsulate multi-table or privileged operations (`ensure_lexemes`, `upsert_user_vocabs`, `create_deck`, `rename_deck`, `delete_deck`, `review_vocab`, `learning_overview`) in `security definer` PL/pgSQL functions with `set search_path = public, pg_temp` that explicitly verify `auth.uid() is not null` and scope all writes to `auth.uid()`.

## 4. Rationale

- **Observed Evidence**: `apps/ext/tests/src-architecture.test.ts:53` (`assert.doesNotMatch(supabase, /SERVICE_ROLE|service_role/i)`), `supabase/migrations/20261027000000_deck_management.sql:1` (_"-- Deck changes run in one transaction so vocab and preferences cannot diverge."_), and `supabase/tests/learning_center.sql`.

## 5. Consequences

- **Positive**: Database-enforced tenant isolation even if application code has a bug; multi-table mutations (`rename_deck`, `delete_deck`, `review_vocab`) are atomic and race-free (`FOR UPDATE` row locking).
- **Trade-offs**: Every complex cross-table mutation requires a SQL migration defining or updating a PL/pgSQL RPC.

## 6. Verification & Implementation References

- **Source Files**: `apps/web/src/lib/supabase/server.ts`, `supabase/migrations/*.sql`
- **Automated Tests**: `supabase/tests/learning_center.sql`, `apps/ext/tests/src-architecture.test.ts`, `apps/ext/tests/decks-api.test.ts`
