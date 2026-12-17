---
id: DOC-WORKFLOW-001
title: VocaMori 13-Stage AI Development Workflow, DoR, DoD & Autonomy Governance
type: workflow
status: draft
owner: ai-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: proposed
depends_on:
  - DOC-INDEX-001
  - DOC-AGENTS-001
  - DOC-CONST-001
related_docs:
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
  - DOC-STD-001
  - DOC-STD-002
  - DOC-STD-003
---

# Standardized AI Development Workflow

This document defines the standardized 13-stage AI-assisted software engineering process for the VocaMori monorepo, including stage inputs, outputs, exit conditions, Definition of Ready (DoR), Definition of Done (DoD), and AI autonomy boundaries.

---

## 1. End-to-End 13-Stage Workflow Overview

```mermaid
flowchart TD
  S1["1. Requirement Intake"] --> S2["2. Repository & Doc Discovery"]
  S2 --> S3["3. Specification Drafting"]
  S3 --> S4["4. Clarification & Conflict Analysis"]
  S4 -->|"Blocking Conflict / Unclear Rule"| ESC["Stop & Escalate to Human<br/>(Record in conflicts.md)"]
  S4 -->|"Clear & Conflict-Free"| S5["5. Specification Approval"]
  S5 --> S6["6. Architecture & Contract Review"]
  S6 --> S7["7. Implementation Planning"]
  S7 --> S8["8. Task Decomposition"]
  S8 --> S9["9. AI Implementation"]
  S9 --> S10["10. Automated Verification"]
  S10 --> S11["11. Documentation Consistency Review"]
  S11 --> S12["12. Human Acceptance"]
  S12 --> S13["13. Merge & Status Update"]
```

---

## 2. Stage-by-Stage Specification

| Stage                                       | Inputs                                                                               | Core Activities & Responsibilities                                                                                                                                                                                                       | Outputs                                                                                  | Exit Condition                                                                                  |
| :------------------------------------------ | :----------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| **1. Requirement Intake**                   | User prompt, bug report, or feature request.                                         | Parse the request and identify whether it modifies existing behavior (`FEAT-001`..`FEAT-007`), adds a new feature (`FEAT-XXX`), or fixes a defect.                                                                                       | Scoped problem statement mapped to candidate `FEAT-XXX` / `REQ-XXX`.                     | Intent is categorized (bugfix, enhancement, new feature, or doc update).                        |
| **2. Repository & Documentation Discovery** | Scoped problem statement + [documentation hub](../README.md).                        | Read the [agent instructions](../../AGENTS.md), [conflicts](conflicts.md) and owning [spec](../features/), including implementation status and known gaps. Inspect affected code files before proposing changes.                         | Evidence inventory of affected files, database tables, contracts, and tests.             | All canonical owners and existing implementation files are identified.                          |
| **3. Specification Drafting**               | Discovery inventory + [`spec-template.md`](../features/_templates/spec-template.md). | Draft or update `docs/features/FEAT-XXX-name/spec.md`, `docs/product/requirements.md` (`REQ-XXX`, `BR-XXX`), and `AC-XXX` in Given/When/Then format. Set `status: draft` and accurate `evidence_level`.                                  | Updated or new `spec.md` (`status: draft`).                                              | Every functional change has explicit `REQ-XXX` and `AC-XXX` identifiers.                        |
| **4. Clarification & Conflict Analysis**    | Draft `spec.md` + [conflict register](conflicts.md).                                 | Compare proposed behavior against existing `BR-XXX`, applicable [ADRs](../architecture/decisions/), and `conflicts.md`. Never treat unresolved requirements as permission to invent business rules.                                      | Updated `Open Questions` in `spec.md` and/or new `CONFLICT-XXX` entry in `conflicts.md`. | Zero unresolved blocking contradictions remain for the target scope.                            |
| **5. Specification Approval**               | Conflict-free `spec.md`.                                                             | For breaking changes, new features, or conflict resolutions, obtain human sign-off (`status: approved`). For bugfixes strictly restoring already-verified behavior, proceed under existing spec authority.                               | Approved `spec.md` (or confirmed bugfix scope).                                          | **Definition of Ready (DoR)** is satisfied.                                                     |
| **6. Architecture & Contract Review**       | Approved `spec.md` + [`docs/contracts/`](../contracts/README.md).                    | Verify monorepo boundaries (`ADR-001`, `ADR-007`), RLS/RPC security (`ADR-006`), and update machine-readable contracts (`openapi.yaml`, `extension-messages.schema.json`, `preferences.schema.json`) and ADRs if needed.                 | Updated contract files and/or new `ADR-XXX`.                                             | Contracts match target specification and violate no constitutional constraints.                 |
| **7. Implementation Planning**              | Spec + Contracts + [`plan-template.md`](../features/_templates/plan-template.md).    | Create or update `docs/features/FEAT-XXX-name/plan.md` detailing affected layers (`packages/shared`, `packages/ui`, `supabase/migrations`, `apps/web`, `apps/ext`), rollout order, and test strategy.                                    | `docs/features/FEAT-XXX-name/plan.md`.                                                   | Execution order respects package dependencies (`shared`/`ui` → `supabase` → `web`/`extension`). |
| **8. Task Decomposition**                   | `plan.md` + [`tasks-template.md`](../features/_templates/tasks-template.md).         | Break the plan into atomic, verifiable milestones in `docs/features/FEAT-XXX-name/tasks.md`, linking each task to `REQ-XXX`, `AC-XXX`, target files, and test files.                                                                     | `docs/features/FEAT-XXX-name/tasks.md`.                                                  | Every task is small enough to implement and verify deterministically.                           |
| **9. AI Implementation**                    | `tasks.md` + target source files.                                                    | Implement code changes incrementally following [`docs/standards/coding.md`](../standards/coding.md) and [`docs/standards/security.md`](../standards/security.md). Preserve DOM/layout invariants (`youtube.ts`, `VocabularyMarkup.tsx`). | Modified/created `.ts`, `.tsx`, `.css`, or `.sql` files.                                 | All tasks in `tasks.md` are implemented without boundary or security violations.                |
| **10. Automated Verification**              | Implemented code + test suites.                                                      | Add/update unit, integration, boundary, and SQL tests (`AC-XXX`). Run `bun run typecheck`, `bun run test`, `supabase/tests/learning_center.sql` (if DB changed), and `bun scripts/docs/validate-docs.ts`.                                | Passing test output across all suites.                                                   | Zero typecheck errors, zero test failures, zero doc validation errors.                          |
| **11. Documentation Consistency Review**    | Code + Tests + `docs/`.                                                              | Synchronize [traceability](../operations/traceability.md), [data model](../architecture/data-model.md), and `spec.md` (`implementation_state`, `Implementation References`, `Test References`, `Known Gaps`).                            | Updated documentation and traceability matrix.                                           | `bun scripts/docs/validate-docs.ts` passes and no stale claims exist.                           |
| **12. Human Acceptance**                    | Verified PR / diff + updated docs.                                                   | Present a concise summary of changes, verification results, and any remaining open questions to the human maintainer.                                                                                                                    | Human review decision.                                                                   | Human maintainer accepts the implementation (where required by Section 5).                      |
| **13. Merge & Status Update**               | Accepted change set.                                                                 | Update document frontmatter (`status: implemented` or `verified`, `implementation_state: existing`, `last_reviewed: YYYY-MM-DD`) and mark completed tasks `[x]` in `tasks.md`.                                                           | Final merged state with synchronized lifecycle metadata.                                 | **Definition of Done (DoD)** is fully satisfied.                                                |

---

## 3. Definition of Ready (DoR)

An AI coding agent may begin **Stage 9 (AI Implementation)** only when all of the following are true:

- [ ] The target requirement (`REQ-XXX`), business rules (`BR-XXX`), and Given/When/Then acceptance criteria (`AC-XXX`) are documented in `docs/product/requirements.md` and `docs/features/FEAT-XXX-*/spec.md`.
- [ ] No unresolved **blocking** conflict in [conflict register](conflicts.md) affects the target code paths.
- [ ] Target API/message/schema contracts are defined in `docs/contracts/` or `supabase/migrations/`.
- [ ] The change does not require an unapproved autonomous decision listed in Section 5 below.

---

## 4. Definition of Done (DoD)

A task or feature is **Done** only when all of the following are verified:

- [ ] **Code & Architecture**: Implementation satisfies all target `REQ-XXX`, `BR-XXX`, and `AC-XXX` criteria and respects applicable [ADRs](../architecture/decisions/).
- [ ] **Automated Tests**: `bun run typecheck` and `bun run test` pass (`packages/shared`, `packages/ui`, `apps/ext`), and new behaviors have direct assertions mapped in `docs/operations/traceability.md`.
- [ ] **Database Verification (if applicable)**: Any schema or RPC change is in a new ordered migration file in `supabase/migrations/`, `apps/web/src/types/database.ts` is updated, and `supabase/tests/learning_center.sql` passes.
- [ ] **Documentation Synchronization**: `spec.md`, `openapi.yaml` / JSON schemas, `data-model.md`, and `traceability.md` reflect the change.
- [ ] **Quality Gate**: `bun scripts/docs/validate-docs.ts` exits with code `0` (zero broken links, zero invalid frontmatter fields, zero duplicate IDs).

---

## 5. Autonomy Matrix: Autonomous vs. Approval-Required Changes

| Change Category                                                                                                                                                 | AI Autonomy Level                    | Required Governance Action                                                                             |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------- | :----------------------------------------------------------------------------------------------------- |
| Updating documentation to reflect `observed` code, tests, or migrations                                                                                         | **Fully Autonomous**                 | Keep `status: draft` (or `verified` for test-backed ADRs) and run `bun scripts/docs/validate-docs.ts`. |
| Adding unit, integration, or SQL tests for existing behavior                                                                                                    | **Fully Autonomous**                 | Map new tests in `docs/operations/traceability.md`.                                                    |
| Fixing a bug that violates an existing `REQ-XXX` / `BR-XXX` / `AC-XXX`                                                                                          | **Autonomous**                       | Verify no `CONFLICT-XXX` is triggered; run full test suite.                                            |
| Implementing planned tasks in `TASKS-003` or `TASKS-004`                                                                                                        | **Autonomous after Plan Review**     | Follow `plan.md` and update the owning spec and [conflicts](conflicts.md) upon completion.             |
| Resolving a behavioral discrepancy in the [conflict register](conflicts.md) (e.g., `CONFLICT-001` SM-2 `easy` formula or `CONFLICT-002` selection length limit) | **Requires Explicit Human Approval** | Present options and wait for human sign-off before changing production logic.                          |
| Adding new database tables, altering RLS policies, or modifying `security definer` RPCs                                                                         | **Requires Explicit Human Approval** | Draft migration + `plan.md` first; require human review before applying to shared/production DBs.      |
| Adding external npm dependencies or changing Chrome MV3 `permissions` / `host_permissions`                                                                      | **Requires Explicit Human Approval** | Must include a new `ADR-XXX` and update `package-extension.ts` only with explicit authorization.       |
| Promoting any document `status` to `approved`                                                                                                                   | **Human Only**                       | AI agents must never self-approve specifications or governance policies.                               |
