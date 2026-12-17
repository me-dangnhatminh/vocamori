---
id: DOC-CONST-001
title: VocaMori Engineering & AI Development Constitution
type: constitution
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-AGENTS-001
  - DOC-ARCH-001
  - DOC-STD-001
  - DOC-STD-002
  - DOC-STD-003
  - DOC-STD-004
  - DOC-STD-005
---

# Engineering & AI Development Constitution

This constitution defines the durable architectural, security, contract, testing, and AI governance principles for the **VocaMori** monorepo.

To maintain strict intellectual honesty, this document explicitly separates:

- **Section A — Established Project Constraints (`Observed`)**: Rules already enforced in the repository via automated tests, build scripts, SQL constraints, or explicit documentation.
- **Section B — AI Governance & Documentation Rules (`Proposed`)**: Sustainable governance rules established during the AI-first documentation bootstrap, awaiting formal human promotion to `approved`.

---

## Section A — Established Project Constraints (`Observed`)

### 1. Architectural Integrity & Monorepo Boundaries

1. **Strict One-Way Dependency Graph (`Observed` — enforced by `apps/ext/tests/workspace-boundaries.test.ts`)**:
   - `@vocamori/shared` (`packages/shared`) MUST remain 100% pure TypeScript with **zero external runtime dependencies** and **zero imports** from `chrome`, `next`, `react`, `react-dom`, DOM globals (`window`, `document`, `localStorage`), or any `@vocamori/*` package.
   - `@vocamori/ui` (`packages/ui`) MUST NOT import from `apps/web` or `apps/ext` and MUST NOT introduce external runtime dependencies beyond its `react` / `react-dom` peer dependencies (`packages/ui/tests/ui.test.ts`).
   - Application packages (`apps/web` and `apps/ext`) MUST NOT import code from each other. Cross-app code sharing goes through `@vocamori/shared` for domain rules, `@vocamori/ui` for generic primitives, and `@vocamori/learning-ui` for product presentation.
2. **Thin Entrypoints & Feature Delegation (`Observed` — enforced by `apps/ext/tests/src-architecture.test.ts`)**:
   - Next.js App Router API routes (`apps/web/src/app/api/**/route.ts`) MUST declare `export const runtime = "nodejs"` and delegate request handling to server modules under `apps/web/src/features/**/server.ts`.
   - Extension entrypoints (`apps/ext/entrypoints/**`) MUST remain thin wrappers that mount controllers/services from `apps/ext/src/**`.
   - All source files inside `apps/ext/src/**` MUST be written in TypeScript (`.ts` / `.tsx`); raw `.js` files inside `src/` are prohibited (`src-architecture.test.ts:69`).

### 2. Security & Data Isolation Fundamentals

1. **Zero Service-Role Key Exposure (`Observed` — enforced by `src-architecture.test.ts` & `package-extension.ts`)**:
   - Neither `apps/web` nor `apps/ext` may reference `SUPABASE_SERVICE_ROLE_KEY` or secret keys.
   - Next.js server handlers authenticate callers via `userClient(request)` (`apps/web/src/lib/supabase/server.ts`), which verifies the `Authorization: Bearer <jwt>` header against `auth.getUser(token)` and creates a request-scoped Supabase client using `SUPABASE_PUBLISHABLE_KEY`.
2. **Defense-in-Depth Row-Level Security (RLS) & Owner-Scoped Queries (`Observed` — `supabase/migrations/*.sql`, `supabase/tests/learning_center.sql`)**:
   - Every user-owned table (`user_preferences`, `vocabs`, `decks`, `sentences`, `reviews`) enables RLS, revokes `anon` access, and restricts `authenticated` policies to `(select auth.uid()) = user_id`.
   - Multi-step mutations (`ensure_lexemes`, `upsert_user_vocabs`, `create_deck`, `rename_deck`, `delete_deck`, `review_vocab`, `learning_overview`) execute inside transactional `security definer` PL/pgSQL functions with `set search_path = public, pg_temp` and explicit `auth.uid()` checks.
3. **Extension Packaging & Runtime Hardening (`Observed` — `apps/ext/scripts/package-extension.ts`)**:
   - Production/Vercel builds MUST reject packaging if `EXTENSION_API_ORIGIN` points to `localhost:3000` or uses non-HTTPS outside localhost.
   - The extension package script scans all bundled files and aborts if `.map`, `.ts`, `.tsx`, `.env`, private keys, or environment secret values (`>= 16` chars) are detected.
   - `chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })` is enforced on background startup (`apps/ext/src/background/index.ts:34`).

### 3. Contract & Data Consistency

1. **Unicode NFC Normalization & Bounded Inputs (`Observed`)**:
   - All user-supplied words, lemmas, contexts, deck names, and sentences are trimmed, normalized to Unicode `NFC`, and length-checked at both application and PostgreSQL constraint boundaries.
2. **Idempotent Offline Replay (`Observed`)**:
   - Sentence creation (`sentences.client_mutation_id`) and SRS reviews (`reviews.client_mutation_id`) enforce `UNIQUE (user_id, client_mutation_id)` so offline queue retries replay deterministically without duplicating records or double-incrementing SRS counters.
3. **Non-Destructive Stale Sync (`Observed` — `20261028000000_vocab_sync_and_crud.sql`)**:
   - `upsert_user_vocabs` compares `excluded.saved_at >= vocabs.saved_at` before overwriting `word`, `context`, `url`, `translation`, `phonetic`, or `deck`, and never overwrites SRS progress (`review_stage`, `interval_days`, `ease_factor`, `reps`, `lapses`, `due_at`).
   - Updating `user_preferences.settings->'vocabularyDecks'` only inserts new decks and never deletes existing decks that may have been created on another device.

### 4. Testing Expectations

1. **Workspace Test Runners (`Observed`)**:
   - Shared, UI and Extension use `bun test` and bundle isolated modules where needed with `esbuild` (`buildSync`). Web tests use Vitest on Node.js.
   - Architectural boundaries, DOM layout invariants, offline sync edge cases, and RLS/RPC security must remain covered by automated tests.

---

## Section B — AI Governance & Documentation Rules (`Proposed`)

The following governance rules are established by this documentation bootstrap (`status: draft`, `evidence_level: proposed`) to govern all AI coding sessions:

### 5. Requirement Authority & Evidence Classification

1. **No Implicit Promotion**: Existing code behavior is classified as `observed`. AI agents must not label inferred behavior or newly proposed changes as `approved` product policy without human sign-off.
2. **Single source of truth**. Keep each definition with its owner. Link to that definition from the [documentation hub](../README.md) and related documents.

#### Canonical sources

| Question                                   | Consult first                                                                                                                                                                                                                                                                                 |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What is the intended behavior?             | [Product scope](../product/vision.md), [terminology](../product/glossary.md), [requirements and business rules](../product/requirements.md) and the owning [feature specification](../features/) for acceptance criteria                                                                      |
| What is implemented and verified?          | The feature's `implementation_state`, **Known Gaps**, implementation references and [test evidence](../operations/traceability.md)                                                                                                                                                            |
| Which architectural boundaries apply?      | This constitution, [system overview](../architecture/overview.md) and [decisions](../architecture/decisions/)                                                                                                                                                                                 |
| Where do shared rules and components live? | [Domain types and logic](../../packages/shared/src/), [tokens and primitives](../../packages/ui/src/) and [learning components](../../packages/learning-ui/src/)                                                                                                                              |
| Which contracts apply across clients?      | [Contract catalog](../contracts/README.md), [HTTP API](../contracts/openapi.yaml), [extension messages](../contracts/extension-messages.schema.json) and [preferences](../contracts/preferences.schema.json)                                                                                  |
| How are schema, RLS and RPCs defined?      | [Migrations](../../supabase/migrations/) define the repository schema. [SQL tests](../../supabase/tests/learning_center.sql) exercise it. Use the [data model](../architecture/data-model.md) for context and verify migration history in the target environment before reporting deployment. |
| How are changes made and released?         | [Agent instructions](../../AGENTS.md), [workflow](ai-workflow.md), [coding](../standards/coding.md), [testing](../standards/testing.md), [security](../standards/security.md) and [runbook](../operations/runbook.md)                                                                         |

Use the [engineering standards](../standards/README.md) for review guidance and direct implementation and test evidence for current behavior. Check [lifecycle and evidence metadata](../standards/documentation.md#documentation-metadata) before interpreting a claim as policy. If evidence conflicts with product intent, follow the [conflict register](conflicts.md) and the escalation rule below.

### 6. Change Management & Documentation Synchronization

1. **Docs-as-Code Atomic Updates**: Any code change that alters an API route, Chrome runtime message, preference key, database table/RPC, or user-visible workflow MUST update the corresponding documentation and [`docs/operations/traceability.md`](../operations/traceability.md) in the same session.
2. **Automated Documentation Validation**: `bun scripts/docs/validate-docs.ts` must pass before completing any documentation or feature task.

### 7. AI Autonomy Boundaries & Conflict Escalation

1. **Safe Autonomous Actions**: AI agents may autonomously fix bugs covered by unambiguous specs, add tests, update documentation to match verified code, and implement planned tasks whose requirements have no open conflicts.
2. **Mandatory Escalation**: When an AI agent detects a contradiction between two authoritative sources or encounters an unspecified business rule, it must record the conflict and halt the affected behavioral change until a human resolves it.
