---
id: DOC-AGENTS-001
title: Lingora AI Coding Agent Instructions & Governance Entry Point
type: governance
status: draft
owner: ai-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-WORKFLOW-001
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
---

# AGENTS.md — AI Coding Agent Instructions

This file is the root entry point for all AI coding agents (`CLAUDE.md`, Cursor, Copilot, Gemini, Codex, and custom agents) working in the `lingora-workspace` monorepo. Read and follow these instructions before modifying any code, configuration, schema, or documentation.

---

## 1. Agent Mission

Maintain and evolve **Lingora**—a cross-platform language-learning system consisting of a Next.js 15 web application (`apps/web`), a WXT Manifest V3 Chrome extension (`apps/ext`), a pure TypeScript domain library (`packages/shared`), a zero-dependency React/CSS design system (`packages/ui`), shared learning components (`packages/learning-ui`), and a Supabase PostgreSQL + OntoLex-Lemon database (`supabase/`).

Every change you make must preserve:

1. **Strict monorepo boundaries** (enforced by automated tests in `apps/ext/tests/workspace-boundaries.test.ts` and `apps/ext/tests/src-architecture.test.ts`).
2. **Evidence-backed accuracy** (distinguishing `observed` repository facts from `inferred` behavior and `proposed` changes).
3. **Contract and schema integrity** across Web, Extension, Shared packages, and Supabase RPCs/migrations.
4. **Synchronized documentation** so future sessions can operate with zero prior conversation context.

---

## 2. Documentation Entry Points

Always start discovery from [`docs/INDEX.md`](docs/INDEX.md). Never guess where rules live:

| Concern                                                        | Canonical Document                                                                                                                                                           |
| :------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Central Registry, Ownership Matrix & ID Index                  | [`docs/INDEX.md`](docs/INDEX.md)                                                                                                                                             |
| Engineering & AI Governance Principles                         | [`docs/constitution.md`](docs/constitution.md)                                                                                                                               |
| Implementation Status & Known Limitations                      | [`docs/STATES.md`](docs/STATES.md)                                                                                                                                           |
| Product Vision, Scope & Personas                               | [`docs/product/vision.md`](docs/product/vision.md)                                                                                                                           |
| Ubiquitous Domain Glossary                                     | [`docs/product/glossary.md`](docs/product/glossary.md)                                                                                                                       |
| Functional & Non-Functional Requirements (`REQ-XXX`, `BR-XXX`) | [`docs/product/requirements.md`](docs/product/requirements.md)                                                                                                               |
| System Architecture & Module Boundaries                        | [`docs/architecture/overview.md`](docs/architecture/overview.md)                                                                                                             |
| Database Schema, RLS, RPCs & Storage Model                     | [`docs/architecture/data-model.md`](docs/architecture/data-model.md)                                                                                                         |
| Architecture Decision Records (`ADR-001`..`ADR-007`)           | [`docs/architecture/decisions/`](docs/architecture/decisions/ADR-000-template.md)                                                                                            |
| Coding, Testing & Security Standards                           | [`docs/standards/coding.md`](docs/standards/coding.md), [`docs/standards/testing.md`](docs/standards/testing.md), [`docs/standards/security.md`](docs/standards/security.md) |
| HTTP OpenAPI & Extension Message Contracts                     | [`docs/contracts/README.md`](docs/contracts/README.md), [`docs/contracts/openapi.yaml`](docs/contracts/openapi.yaml)                                                         |
| Feature Specifications (`FEAT-001`..`FEAT-007`)                | [`docs/features/`](docs/INDEX.md#4-feature-specification-index)                                                                                                              |
| Local Development, Packaging & Deployment Runbook              | [`docs/operations/runbook.md`](docs/operations/runbook.md)                                                                                                                   |
| 13-Stage AI Development Workflow (DoR / DoD)                   | [`docs/operations/ai-workflow.md`](docs/operations/ai-workflow.md)                                                                                                           |
| Conflict & Discrepancy Register (`CONFLICT-XXX`)               | [`docs/operations/conflicts.md`](docs/operations/conflicts.md)                                                                                                               |
| Requirement → Code → Test Traceability Matrix                  | [`docs/operations/traceability.md`](docs/operations/traceability.md)                                                                                                         |

---

## 3. Source-of-Truth Discovery Rules

Authority is **domain-based**, not a flat global ranking (see [`docs/INDEX.md`](docs/INDEX.md#7-source-of-truth-resolution-policy)):

1. **Database Schema, RLS & RPC Behavior**: `supabase/migrations/*.sql` + `supabase/tests/learning_center.sql` are authoritative for what is deployed in PostgreSQL; [`docs/architecture/data-model.md`](docs/architecture/data-model.md) is the canonical human documentation.
2. **Cross-Platform Types, Constants, SRS & Linguistics Logic**: `packages/shared/src/*` is the single code authority; [`docs/contracts/`](docs/contracts/README.md) documents external wire contracts.
3. **Design Tokens & Shared UI Primitives**: `packages/ui/src/*` is the single code authority.
4. **Product Intent & Business Rules**: [`docs/product/requirements.md`](docs/product/requirements.md) and approved `docs/features/FEAT-XXX-*/spec.md`.
5. **Architectural Boundaries**: [`docs/constitution.md`](docs/constitution.md), [`docs/architecture/overview.md`](docs/architecture/overview.md), and `docs/architecture/decisions/ADR-*.md`.
6. **Agent Operational Rules**: `AGENTS.md` and [`docs/operations/ai-workflow.md`](docs/operations/ai-workflow.md).

---

## 4. Repository Navigation Guidelines

```text
lingora-workspace/
├── AGENTS.md                  # Canonical AI agent instructions (referenced by CLAUDE.md)
├── CLAUDE.md                  # Pointer to AGENTS.md (preserve compatibility)
├── .agents/skills/            # Optional GitNexus skills
├── README.md                  # Human quickstart & workspace overview (Vietnamese)
├── docs/                      # Canonical AI-first documentation system (start at docs/INDEX.md)
├── apps/
│   ├── web/                   # Next.js 15 App Router (UI pages + /api/* route handlers)
│   └── ext/                   # WXT Chrome MV3 extension (entrypoints/, src/background, platform, features, ui, content)
├── packages/
│   ├── shared/                # @lingora/shared — 100% pure isomorphic TS (zero deps, no DOM/Chrome/React)
│   ├── ui/                    # @lingora/ui — CSS tokens, brand SVGs, React 19 primitives (.lg-* prefix)
│   └── learning-ui/           # @lingora/learning-ui — shared product presentation
├── supabase/
│   ├── config.toml            # Local Supabase CLI stack config (Postgres 17, ports 55320-55329)
│   ├── migrations/            # Ordered SQL schema, RLS policies, triggers, and security-definer RPCs
│   └── tests/                 # Transactional pgSQL verification suite (learning_center.sql)
└── scripts/                   # Workspace tooling
    ├── docs/                  # Documentation validator
    ├── supabase/              # Local Supabase helpers
    └── testing/               # Shared test helpers and browser checks
```

> **Optional GitNexus Support**: `.agents/skills/gitnexus-*` contains optional skills for querying a GitNexus knowledge graph if `.gitnexus/` is initialized in the environment. If `.gitnexus/` is absent, use standard file search and [`docs/INDEX.md`](docs/INDEX.md).

---

## 5. Mandatory Rules Before Implementation

1. **Read First**: Locate the relevant `FEAT-XXX` spec in `docs/features/`, check `docs/product/requirements.md` (`REQ-XXX`, `BR-XXX`), and inspect `docs/operations/conflicts.md` for active conflicts touching your target files.
2. **Check Definition of Ready (DoR)**: Verify requirements, acceptance criteria (`AC-XXX`), and target contracts are clear (see [`docs/operations/ai-workflow.md`](docs/operations/ai-workflow.md)).
3. **Never Invent Requirements**: If a business rule is ambiguous or contradicts an existing `REQ-XXX` / `BR-XXX`, log it in `docs/operations/conflicts.md` or the feature's `Open Questions` section and escalate rather than guessing.

---

## 6. Mandatory Rules During Implementation

1. **Enforce Monorepo Import Boundaries** (`BR-ARCH-001`..`BR-ARCH-004`):
   - `packages/shared` MUST NOT import `chrome`, `next`, `react`, `react-dom`, `window`/`document`, or any `@lingora/*` package.
   - `packages/ui` MUST NOT import from `apps/web` or `apps/ext`.
   - `packages/learning-ui` may import `packages/ui` and `packages/shared`. Packages must not import application code.
   - `apps/web` and `apps/ext` may import all three packages and MUST NOT import from each other.
   - Next.js API route files (`apps/web/src/app/api/**/route.ts`) MUST declare `export const runtime = "nodejs"` and delegate logic to `apps/web/src/features/**/server.ts`.
   - Extension source files under `apps/ext/src/` MUST remain pure TypeScript (`.ts`/`.tsx` — no `.js` files).
2. **Preserve DOM & Layout Invariants Tested by Automated Suites**:
   - In `apps/ext/src/content/youtube/index.ts`, `.caption` (`box`) MUST remain `shadow.children[1]` with exactly two children (`.original`, `.translation`).
   - In `apps/ext/src/ui/sidepanel/VocabularyMarkup.tsx`, `.rail-close` MUST stay inside `<aside class="side-rail top-nav">` immediately following `</main>`.
3. **Respect Security Boundaries**:
   - Never introduce `SUPABASE_SERVICE_ROLE_KEY` into `apps/web` or `apps/ext`. All user data access must flow through `userClient(request)` with JWT verification and PostgreSQL RLS (`(select auth.uid()) = user_id`) or `security definer` RPCs that explicitly verify `auth.uid()`.
   - Never weaken `apps/ext/scripts/package-extension.ts` security checks.

---

## 7. Testing and Verification Obligations

Before declaring any task complete, run the applicable verification commands:

1. `bun scripts/docs/validate-docs.ts` — Verify documentation metadata, links, IDs, and canonical references.
2. `bun run typecheck` — Run TypeScript typechecking across all packages and apps.
3. `bun run test` — Build the extension and execute all workspace test suites. Shared, UI and Extension use Bun, and Web uses Vitest on Node.js.
4. If SQL migrations or RPCs were modified: run `supabase/tests/learning_center.sql` against local Postgres.

---

## 8. Documentation Synchronization Requirements

Code and documentation must evolve atomically in the same change:

- **New/changed HTTP endpoint**: Update `docs/contracts/openapi.yaml` and the owning `FEAT-XXX/spec.md`.
- **New/changed Chrome runtime message**: Update `docs/contracts/extension-messages.schema.json` and `docs/contracts/README.md`.
- **New/changed preference setting**: Update `ALLOWED_PREFERENCE_KEYS` in `packages/shared/src/preferences/index.ts`, `docs/contracts/preferences.schema.json`, and `FEAT-007`.
- **New/changed DB table, column, trigger, or RPC**: Add a new timestamped migration in `supabase/migrations/`, update `apps/web/src/types/database.ts`, and update `docs/architecture/data-model.md`.
- **New/changed requirement or test**: Update `docs/product/requirements.md`, `docs/features/FEAT-XXX/spec.md`, and `docs/operations/traceability.md`.

---

## 9. Conflict Detection and Escalation

When two sources disagree (e.g., code vs. spec, or web SM-2 vs. SQL SM-2):

1. Do **not** silently pick one side if business intent is uncertain.
2. Check [`docs/operations/conflicts.md`](docs/operations/conflicts.md) to see if the discrepancy is already tracked.
3. If new, record a `CONFLICT-XXX` entry with exact file paths, line numbers, canonical owner, and impact.
4. Halt autonomous changes on the conflicting behavior until resolved by human review, while continuing safe orthogonal work.

---

## 10. Prohibited Autonomous Decisions

An AI agent MUST NOT autonomously:

- Add external runtime dependencies to `packages/shared` or `packages/ui`.
- Modify or delete existing applied migration files in `supabase/migrations/` (always create a new migration unless explicitly instructed).
- Expose service-role keys, API tokens, or `.env.local` values in client bundles, extension zips, or documentation.
- Add unauthorized YouTube caption scraping endpoints (violates product & legal constraint `BR-YT-001`).
- Promote `draft` or `inferred`/`proposed` documentation to `approved` without explicit human sign-off.
- Destructively delete existing documentation or tests to make a failing check pass.

---

## 11. Definition of Done (DoD)

A task is **Done** only when:

- [ ] Implementation satisfies all linked `REQ-XXX`, `BR-XXX`, and `AC-XXX` criteria without violating `ADR-XXX` or monorepo boundaries.
- [ ] Automated unit/integration/architecture tests cover the change and pass.
- [ ] Canonical documentation (`spec.md`, contracts, data model, traceability matrix) is updated in the same change.
- [ ] `bun scripts/docs/validate-docs.ts` passes with zero errors.
- [ ] Any remaining unknowns or deferred items are explicitly recorded in `spec.md` (`Known Gaps` / `Open Questions`) or `docs/STATES.md`.
