---
id: DOC-INDEX-001
title: Lingora Documentation Registry & Source-of-Truth Index
type: index
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: existing
evidence_level: observed
depends_on: []
related_docs:
  - DOC-AGENTS-001
  - DOC-CONST-001
  - DOC-STATES-001
---

# `docs/INDEX.md` — Central Documentation Registry

Welcome to the authoritative documentation registry for the **Lingora** monorepo (`lingora-workspace`). This document is the **primary discovery entry point** for both human engineers and AI coding agents.

---

## 1. Documentation Directory Map

```text
lingora-workspace/
├── AGENTS.md                                      # [DOC-AGENTS-001] Root AI Agent operational instructions
├── CLAUDE.md                                      # Pointer to AGENTS.md for Claude Code compatibility
├── README.md                                      # Human repository overview & Vietnamese quickstart
├── packages/
│   ├── shared/README.md                           # Package-level documentation for @lingora/shared
│   └── ui/README.md                               # Package-level documentation for @lingora/ui
└── docs/
    ├── INDEX.md                                   # [DOC-INDEX-001] Central registry & ownership matrix (this file)
    ├── README.md                                  # [DOC-README-001] Documentation guide (linked from root README.md)
    ├── STATES.md                                  # [DOC-STATES-001] Implementation states & known limitations (linked from root README.md)
    ├── constitution.md                            # [DOC-CONST-001] Durable engineering & AI governance principles
    ├── product/
    │   ├── vision.md                              # [DOC-PROD-001] Product purpose, personas, scope & boundaries
    │   ├── glossary.md                            # [DOC-PROD-002] Canonical domain terminology & ubiquitous language
    │   └── requirements.md                        # [DOC-PROD-003] Master requirement (REQ-XXX) & business rule (BR-XXX) catalog
    ├── architecture/
    │   ├── overview.md                            # [DOC-ARCH-001] Monorepo topology, components, data flow & boundaries
    │   ├── data-model.md                          # [DOC-ARCH-002] PostgreSQL + OntoLex-Lemon schema, RLS, triggers, RPCs & client storage
    │   └── decisions/
    │       ├── ADR-000-template.md                # [ADR-000] Reusable Architecture Decision Record template
    │       ├── ADR-001-workspace-boundaries.md         # [ADR-001] Bun workspace with strict one-way dependency boundaries
    │       ├── ADR-002-ontolex-lemon-lexical-schema.md # [ADR-002] Shared OntoLex-Lemon lexical model & user vocab separation
    │       ├── ADR-003-offline-first-extension-sync.md # [ADR-003] Offline-first Chrome storage queues & idempotent sync
    │       ├── ADR-004-multi-engine-translation-fallback.md # [ADR-004] Multi-provider translation fallback & auth gating
    │       ├── ADR-005-user-supplied-youtube-captions.md # [ADR-005] User-supplied/curated captions in Web vs DOM scanning in Extension
    │       ├── ADR-006-rls-and-security-definer-rpcs.md # [ADR-006] Publishable-key RLS + transactional security-definer RPCs
    │       ├── ADR-007-zero-dependency-shared-and-ui.md # [ADR-007] Zero external runtime dependencies in @lingora/shared and @lingora/ui
    │       ├── ADR-008-gitnexus-development-tool.md   # [ADR-008] GitNexus workspace development dependency
    │       ├── ADR-009-prettier-and-husky.md           # [ADR-009] Workspace formatting and Git hook tools
    │       └── ADR-010-gulp-workspace-tasks.md         # [ADR-010] Gulp workspace task orchestration
    ├── standards/
    │   ├── coding.md                              # [DOC-STD-001] TypeScript, React, CSS token, and module coding standards
    │   ├── testing.md                             # [DOC-STD-002] Node test runner, esbuild bundling, boundary & pgSQL testing standards
    │   └── security.md                            # [DOC-STD-003] Auth, RLS, SSRF/audio allowlisting, rate limiting & extension packaging security
    ├── contracts/
    │   ├── README.md                              # [DOC-CONTRACT-001] Interface contract catalog & discrepancy report
    │   ├── openapi.yaml                           # Machine-readable OpenAPI 3.1 contract for Next.js /api/* endpoints
    │   ├── extension-messages.schema.json         # Machine-readable JSON Schema for Chrome runtime messages
    │   └── preferences.schema.json                # Machine-readable JSON Schema for user preferences payload
    ├── features/
    │   ├── _templates/
    │   │   ├── spec-template.md                   # [DOC-TPL-SPEC] Reusable 20-section feature specification template
    │   │   ├── plan-template.md                   # [DOC-TPL-PLAN] Reusable implementation plan template
    │   │   └── tasks-template.md                  # [DOC-TPL-TASKS] Reusable task breakdown template
    │   ├── FEAT-001-auth-and-session/
    │   │   └── spec.md                            # [FEAT-001] Authentication & Cross-Context Session Management
    │   ├── FEAT-002-multi-engine-translation-and-dictionary/
    │   │   └── spec.md                            # [FEAT-002] Multi-Engine Translation, Dictionary Lookup & Text Analysis
    │   ├── FEAT-003-vocabulary-decks-and-sync/
    │   │   ├── spec.md                            # [FEAT-003] Vocabulary Shelf, Deck Management & Offline-First Sync
    │   │   ├── plan.md                            # [PLAN-003] Remediation plan for rejected-sync UX & pagination scaling
    │   │   └── tasks.md                           # [TASKS-003] Actionable tasks for FEAT-003 remediation
    │   ├── FEAT-004-spaced-repetition-and-recall-workspace/
    │   │   ├── spec.md                            # [FEAT-004] SM-2 Spaced Repetition, Active Recall & Study Workspace
    │   │   ├── plan.md                            # [PLAN-004] Remediation plan for review history & SM-2 parity
    │   │   └── tasks.md                           # [TASKS-004] Actionable tasks for FEAT-004 remediation
    │   ├── FEAT-005-youtube-learning-studio-and-captions/
    │   │   └── spec.md                            # [FEAT-005] YouTube Learning Studio, Curated/Imported Captions & Extension HUD
    │   ├── FEAT-006-web-page-highlighting-and-selection-bubble/
    │   │   └── spec.md                            # [FEAT-006] Web Page Vocabulary Highlighting, Hover Card & Selection Bubble
    │   └── FEAT-007-user-preferences-and-learning-overview/
    │       └── spec.md                            # [FEAT-007] User Preferences Synchronization & Learning Center Dashboard
    └── operations/
        ├── phase-2a-plan.md                       # [PLAN-2A] Cross-surface cohesion plan
        ├── phase-2a-tasks.md                      # [TASKS-2A] Cross-surface cohesion tasks
        ├── runbook.md                             # [DOC-OPS-001] Local dev, Supabase migration repair, extension packaging & Vercel deploy
        ├── ai-workflow.md                         # [DOC-WORKFLOW-001] 13-stage AI development process, DoR, DoD & autonomy rules
        ├── conflicts.md                           # [DOC-CONFLICTS-001] Active conflict & discrepancy register (CONFLICT-001..008)
        └── traceability.md                        # [DOC-TRACE-001] End-to-end Requirement → Feature → Rule → AC → Code → Test matrix
```

---

## 2. Canonical Ownership Matrix

To prevent duplicated or contradictory definitions, every piece of project knowledge has a single canonical owner. Other documents must link to the canonical owner rather than restating rules.

| Knowledge Domain                                     | Canonical Document / Artifact                                                                               | Secondary Code Authority                                                                                |
| :--------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------ |
| **AI Agent Behavior & Autonomy**                     | [`AGENTS.md`](../AGENTS.md) (`DOC-AGENTS-001`)                                                              | `CLAUDE.md`                                                                                             |
| **Engineering Principles & Governance**              | [`docs/constitution.md`](constitution.md) (`DOC-CONST-001`)                                                 | `apps/ext/tests/workspace-boundaries.test.ts`                                                          |
| **Product Purpose & Scope Boundaries**               | [`docs/product/vision.md`](product/vision.md) (`DOC-PROD-001`)                                              | [`docs/STATES.md`](STATES.md) (`DOC-STATES-001`)                                                        |
| **Domain Terminology**                               | [`docs/product/glossary.md`](product/glossary.md) (`DOC-PROD-002`)                                          | `packages/shared/src/types/index.ts`                                                                    |
| **Requirements (`REQ-*`) & Business Rules (`BR-*`)** | [`docs/product/requirements.md`](product/requirements.md) (`DOC-PROD-003`)                                  | `packages/shared/src/**`                                                                                |
| **Feature Behavior & Acceptance Criteria (`AC-*`)**  | `docs/features/FEAT-XXX-*/spec.md` (`FEAT-001`..`FEAT-007`)                                                 | `apps/web/src/features/**`, `apps/ext/src/features/**`                                                  |
| **System Architecture & Module Boundaries**          | [`docs/architecture/overview.md`](architecture/overview.md) (`DOC-ARCH-001`)                                | `apps/ext/tests/src-architecture.test.ts`                                                              |
| **Architectural Decisions (`ADR-*`)**                | `docs/architecture/decisions/ADR-*.md` (`ADR-001`..`ADR-010`)                                               | Enforcing test suites                                                                                   |
| **Database Schema, RLS, Triggers & RPCs**            | [`docs/architecture/data-model.md`](architecture/data-model.md) (`DOC-ARCH-002`)                            | `supabase/migrations/*.sql`, `apps/web/src/types/database.ts`                                           |
| **HTTP API Contracts**                               | [`docs/contracts/openapi.yaml`](contracts/openapi.yaml) + [`docs/contracts/README.md`](contracts/README.md) | `apps/web/src/app/api/**/route.ts`                                                                      |
| **Extension Runtime Message Contracts**              | [`docs/contracts/extension-messages.schema.json`](contracts/extension-messages.schema.json)                 | `apps/ext/src/background/index.ts`                                                                      |
| **User Preferences Schema**                          | [`docs/contracts/preferences.schema.json`](contracts/preferences.schema.json)                               | `packages/shared/src/preferences/index.ts`                                                              |
| **Design Tokens & UI Component Rules**               | [`docs/standards/coding.md`](standards/coding.md) (`DOC-STD-001`)                                           | `packages/ui/src/tokens/index.ts`, `packages/ui/README.md`                                              |
| **Shared Learning Presentation**                     | [`docs/architecture/overview.md`](architecture/overview.md)                                                 | `packages/learning-ui/src/`                                                                             |
| **Testing & Quality Gates**                          | [`docs/standards/testing.md`](standards/testing.md) (`DOC-STD-002`)                                         | `apps/ext/tests/*.test.ts`, `packages/*/tests/*.test.ts`                                                        |
| **Security & Packaging Controls**                    | [`docs/standards/security.md`](standards/security.md) (`DOC-STD-003`)                                       | `apps/ext/scripts/package-extension.ts`                                                                 |
| **Operations, Deployment & Migrations**              | [`docs/operations/runbook.md`](operations/runbook.md) (`DOC-OPS-001`)                                       | `.github/workflows/ci.yml`, `infra/vercel/project.json`, `apps/web/vercel.json`, `supabase/migrations/` |
| **Conflict Register (`CONFLICT-*`)**                 | [`docs/operations/conflicts.md`](operations/conflicts.md) (`DOC-CONFLICTS-001`)                             | N/A                                                                                                     |
| **Requirement-to-Test Traceability**                 | [`docs/operations/traceability.md`](operations/traceability.md) (`DOC-TRACE-001`)                           | All `*.test.ts` and `supabase/tests/learning_center.sql`                                               |

---

## 3. Document ID Registry

Every Markdown governance/specification document in `docs/` and root `AGENTS.md` carries YAML frontmatter with a unique `id`:

| Document ID         | Path                                                                                                                                                | Type                | Status     | Implementation State | Evidence Level |
| :------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------ | :--------- | :------------------- | :------------- |
| `DOC-AGENTS-001`    | [`AGENTS.md`](../AGENTS.md)                                                                                                                         | `governance`        | `draft`    | `existing`           | `observed`     |
| `DOC-INDEX-001`     | [`docs/INDEX.md`](INDEX.md)                                                                                                                         | `index`             | `draft`    | `existing`           | `observed`     |
| `DOC-README-001`    | [`docs/README.md`](README.md)                                                                                                                       | `guide`             | `draft`    | `existing`           | `observed`     |
| `DOC-STATES-001`    | [`docs/STATES.md`](STATES.md)                                                                                                                       | `status-report`     | `draft`    | `partial`            | `observed`     |
| `DOC-CONST-001`     | [`docs/constitution.md`](constitution.md)                                                                                                           | `constitution`      | `draft`    | `existing`           | `observed`     |
| `DOC-PROD-001`      | [`docs/product/vision.md`](product/vision.md)                                                                                                       | `product-vision`    | `draft`    | `existing`           | `observed`     |
| `DOC-PROD-002`      | [`docs/product/glossary.md`](product/glossary.md)                                                                                                   | `glossary`          | `draft`    | `existing`           | `observed`     |
| `DOC-PROD-003`      | [`docs/product/requirements.md`](product/requirements.md)                                                                                           | `requirements`      | `draft`    | `existing`           | `observed`     |
| `DOC-ARCH-001`      | [`docs/architecture/overview.md`](architecture/overview.md)                                                                                         | `architecture`      | `draft`    | `existing`           | `observed`     |
| `DOC-ARCH-002`      | [`docs/architecture/data-model.md`](architecture/data-model.md)                                                                                     | `data-model`        | `draft`    | `existing`           | `observed`     |
| `ADR-000`           | [`docs/architecture/decisions/ADR-000-template.md`](architecture/decisions/ADR-000-template.md)                                                     | `template`          | `draft`    | `existing`           | `proposed`     |
| `ADR-001`           | [`docs/architecture/decisions/ADR-001-workspace-boundaries.md`](architecture/decisions/ADR-001-workspace-boundaries.md)                             | `adr`               | `verified` | `existing`           | `observed`     |
| `ADR-002`           | [`docs/architecture/decisions/ADR-002-ontolex-lemon-lexical-schema.md`](architecture/decisions/ADR-002-ontolex-lemon-lexical-schema.md)             | `adr`               | `verified` | `existing`           | `observed`     |
| `ADR-003`           | [`docs/architecture/decisions/ADR-003-offline-first-extension-sync.md`](architecture/decisions/ADR-003-offline-first-extension-sync.md)             | `adr`               | `verified` | `existing`           | `observed`     |
| `ADR-004`           | [`docs/architecture/decisions/ADR-004-multi-engine-translation-fallback.md`](architecture/decisions/ADR-004-multi-engine-translation-fallback.md)   | `adr`               | `verified` | `existing`           | `observed`     |
| `ADR-005`           | [`docs/architecture/decisions/ADR-005-user-supplied-youtube-captions.md`](architecture/decisions/ADR-005-user-supplied-youtube-captions.md)         | `adr`               | `verified` | `existing`           | `observed`     |
| `ADR-006`           | [`docs/architecture/decisions/ADR-006-rls-and-security-definer-rpcs.md`](architecture/decisions/ADR-006-rls-and-security-definer-rpcs.md)           | `adr`               | `verified` | `existing`           | `observed`     |
| `ADR-007`           | [`docs/architecture/decisions/ADR-007-zero-dependency-shared-and-ui.md`](architecture/decisions/ADR-007-zero-dependency-shared-and-ui.md)           | `adr`               | `verified` | `existing`           | `observed`     |
| `ADR-008`           | [`docs/architecture/decisions/ADR-008-gitnexus-development-tool.md`](architecture/decisions/ADR-008-gitnexus-development-tool.md)                   | `adr`               | `draft`    | `existing`           | `observed`     |
| `ADR-009`           | [`docs/architecture/decisions/ADR-009-prettier-and-husky.md`](architecture/decisions/ADR-009-prettier-and-husky.md)                                 | `adr`               | `draft`    | `existing`           | `observed`     |
| `ADR-010` | [`docs/architecture/decisions/ADR-010-gulp-workspace-tasks.md`](architecture/decisions/ADR-010-gulp-workspace-tasks.md) | `adr` | `draft` | `existing` | `observed` |
| `DOC-STD-001`       | [`docs/standards/coding.md`](standards/coding.md)                                                                                                   | `standard`          | `draft`    | `existing`           | `observed`     |
| `DOC-STD-002`       | [`docs/standards/testing.md`](standards/testing.md)                                                                                                 | `standard`          | `draft`    | `existing`           | `observed`     |
| `DOC-STD-003`       | [`docs/standards/security.md`](standards/security.md)                                                                                               | `standard`          | `draft`    | `existing`           | `observed`     |
| `DOC-CONTRACT-001`  | [`docs/contracts/README.md`](contracts/README.md)                                                                                                   | `contract-index`    | `draft`    | `existing`           | `observed`     |
| `DOC-TPL-SPEC`      | [`docs/features/_templates/spec-template.md`](features/_templates/spec-template.md)                                                                 | `template`          | `draft`    | `existing`           | `proposed`     |
| `DOC-TPL-PLAN`      | [`docs/features/_templates/plan-template.md`](features/_templates/plan-template.md)                                                                 | `template`          | `draft`    | `existing`           | `proposed`     |
| `DOC-TPL-TASKS`     | [`docs/features/_templates/tasks-template.md`](features/_templates/tasks-template.md)                                                               | `template`          | `draft`    | `existing`           | `proposed`     |
| `FEAT-001`          | [`docs/features/FEAT-001-auth-and-session/spec.md`](features/FEAT-001-auth-and-session/spec.md)                                                     | `feature-spec`      | `draft`    | `partial`            | `observed`     |
| `FEAT-002`          | [`docs/features/FEAT-002-multi-engine-translation-and-dictionary/spec.md`](features/FEAT-002-multi-engine-translation-and-dictionary/spec.md)       | `feature-spec`      | `draft`    | `existing`           | `observed`     |
| `FEAT-003`          | [`docs/features/FEAT-003-vocabulary-decks-and-sync/spec.md`](features/FEAT-003-vocabulary-decks-and-sync/spec.md)                                   | `feature-spec`      | `draft`    | `existing`           | `observed`     |
| `PLAN-003`          | [`docs/features/FEAT-003-vocabulary-decks-and-sync/plan.md`](features/FEAT-003-vocabulary-decks-and-sync/plan.md)                                   | `feature-plan`      | `draft`    | `partial`            | `proposed`     |
| `TASKS-003`         | [`docs/features/FEAT-003-vocabulary-decks-and-sync/tasks.md`](features/FEAT-003-vocabulary-decks-and-sync/tasks.md)                                 | `feature-tasks`     | `draft`    | `partial`            | `proposed`     |
| `PLAN-2A`           | [`docs/operations/phase-2a-plan.md`](operations/phase-2a-plan.md)                                                                                   | `feature-plan`      | `draft`    | `existing`           | `proposed`     |
| `TASKS-2A`          | [`docs/operations/phase-2a-tasks.md`](operations/phase-2a-tasks.md)                                                                                 | `feature-tasks`     | `draft`    | `existing`           | `proposed`     |
| `FEAT-004`          | [`docs/features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md`](features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md)         | `feature-spec`      | `draft`    | `existing`           | `observed`     |
| `PLAN-004`          | [`docs/features/FEAT-004-spaced-repetition-and-recall-workspace/plan.md`](features/FEAT-004-spaced-repetition-and-recall-workspace/plan.md)         | `feature-plan`      | `draft`    | `partial`            | `proposed`     |
| `TASKS-004`         | [`docs/features/FEAT-004-spaced-repetition-and-recall-workspace/tasks.md`](features/FEAT-004-spaced-repetition-and-recall-workspace/tasks.md)       | `feature-tasks`     | `draft`    | `planned`            | `proposed`     |
| `FEAT-005`          | [`docs/features/FEAT-005-youtube-learning-studio-and-captions/spec.md`](features/FEAT-005-youtube-learning-studio-and-captions/spec.md)             | `feature-spec`      | `draft`    | `existing`           | `observed`     |
| `FEAT-006`          | [`docs/features/FEAT-006-web-page-highlighting-and-selection-bubble/spec.md`](features/FEAT-006-web-page-highlighting-and-selection-bubble/spec.md) | `feature-spec`      | `draft`    | `existing`           | `observed`     |
| `FEAT-007`          | [`docs/features/FEAT-007-user-preferences-and-learning-overview/spec.md`](features/FEAT-007-user-preferences-and-learning-overview/spec.md)         | `feature-spec`      | `draft`    | `partial`            | `observed`     |
| `DOC-OPS-001`       | [`docs/operations/runbook.md`](operations/runbook.md)                                                                                               | `runbook`           | `draft`    | `existing`           | `observed`     |
| `DOC-WORKFLOW-001`  | [`docs/operations/ai-workflow.md`](operations/ai-workflow.md)                                                                                       | `workflow`          | `draft`    | `existing`           | `proposed`     |
| `DOC-CONFLICTS-001` | [`docs/operations/conflicts.md`](operations/conflicts.md)                                                                                           | `conflict-register` | `draft`    | `existing`           | `observed`     |
| `DOC-TRACE-001`     | [`docs/operations/traceability.md`](operations/traceability.md)                                                                                     | `traceability`      | `draft`    | `existing`           | `observed`     |

---

Temporary working-note IDs `DOC-TEMP-001` and `DOC-TEMP-002` are registered for metadata validation only. Their contents are non-authoritative and do not replace the canonical sources above.

---

## 4. Feature Specification Index

| Feature ID | Title                                                              | Spec                                                                              | Plan & Tasks                                                                                                                                                   | Implementation State | Summary                                                                                                                                                                                                                  |
| :--------- | :----------------------------------------------------------------- | :-------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FEAT-001` | Authentication & Cross-Context Session Management                  | [`spec.md`](features/FEAT-001-auth-and-session/spec.md)                           | [Phase 1 debt](STATES.md#phase-1-closure--quick-wins--trust-repair-2026-10-28)                                                                                 | `partial`            | Cross-context bridge and linked sign-out are implemented; basic worker-restart coverage passes. Automatic Web recovery after linked token expiry and the browser token-rotation and deferred-sign-out cases remain open. |
| `FEAT-002` | Multi-Engine Translation, Dictionary Lookup & Text Analysis        | [`spec.md`](features/FEAT-002-multi-engine-translation-and-dictionary/spec.md)    | N/A (stable; no evidenced backlog)                                                                                                                             | `existing`           | 5-engine translation (`google`, `siliconflow`, `mymemory`, `libretranslate`, `microsoft`), compare mode, Free Dictionary API lookup, audio proxy, and CEFR/key-term analysis.                                            |
| `FEAT-003` | Vocabulary Shelf, Deck Management & Offline-First Sync             | [`spec.md`](features/FEAT-003-vocabulary-decks-and-sync/spec.md)                  | [`plan.md`](features/FEAT-003-vocabulary-decks-and-sync/plan.md), [`tasks.md`](features/FEAT-003-vocabulary-decks-and-sync/tasks.md)                           | `partial`            | Vocabulary, Decks, offline sync, rejected-item recovery, durable Undo and server-side deck word-count aggregation.                                                                                                       |
| `FEAT-004` | SM-2 Spaced Repetition, Active Recall & Study Workspace            | [`spec.md`](features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md)     | [`plan.md`](features/FEAT-004-spaced-repetition-and-recall-workspace/plan.md), [`tasks.md`](features/FEAT-004-spaced-repetition-and-recall-workspace/tasks.md) | `partial`            | SM-2 scheduling, idempotent reviews, recent per-grade Deck Activity, Web practice, and Extension Side Panel practice.                                                                                                    |
| `FEAT-005` | YouTube Learning Studio, Curated/Imported Captions & Extension HUD | [`spec.md`](features/FEAT-005-youtube-learning-studio-and-captions/spec.md)       | N/A (architectural constraint documented)                                                                                                                      | `existing`           | Web `/learning/youtube` studio (NASA VTT tracks, SRT/VTT/timestamp import, browser transcript slots, Watch/Shadowing/Dictation) and Extension YouTube HUD/drawer overlay.                                                |
| `FEAT-006` | Web Page Vocabulary Highlighting, Hover Card & Selection Bubble    | [`spec.md`](features/FEAT-006-web-page-highlighting-and-selection-bubble/spec.md) | N/A (stable; no evidenced backlog)                                                                                                                             | `existing`           | Shadow DOM content script on HTTP(S) pages, saved & suggested (`8+` char English) word highlighting, 6 highlight styles, site blacklist/whitelist, draggable selection/word cards, and lookup counters.                  |
| `FEAT-007` | User Preferences Synchronization & Learning Center Dashboard       | [`spec.md`](features/FEAT-007-user-preferences-and-learning-overview/spec.md)     | [Phase 1 debt](STATES.md#phase-1-closure--quick-wins--trust-repair-2026-10-28)                                                                                 | `partial`            | Preference sync and dashboard are implemented; full English/Vietnamese interface coverage remains open.                                                                                                                  |

> **Why `plan.md` and `tasks.md` are omitted for `FEAT-001`, `FEAT-002`, `FEAT-005`, `FEAT-006`, `FEAT-007`**: Historical implementation plans are not fabricated. Phase 1 was closed with the remaining `FEAT-001` and `FEAT-007` work recorded in [`docs/STATES.md`](STATES.md#phase-1-closure--quick-wins--trust-repair-2026-10-28); no follow-up implementation has been authorized by that closure. Existing `PLAN-003` and `PLAN-004` cover their separate evidenced backlogs. Reusable templates for future features are provided in [`docs/features/_templates/`](features/_templates/spec-template.md).

---

## 5. Architecture Decision Index

| ADR ID                                                                           | Title                                                                      | Status     | Evidence Level | Summary                                                                                                                                                                                                                   |
| :------------------------------------------------------------------------------- | :------------------------------------------------------------------------- | :--------- | :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`ADR-001`](architecture/decisions/ADR-001-workspace-boundaries.md)              | Bun Workspace with Strict One-Way Dependency Boundaries                    | `verified` | `observed`     | `packages/*` never import `apps/*`; `apps/web` and `apps/ext` never import each other; enforced by `workspace-boundaries.test.ts`.                                                                                       |
| [`ADR-002`](architecture/decisions/ADR-002-ontolex-lemon-lexical-schema.md)      | Shared OntoLex-Lemon Lexical Model & User Vocabulary Separation            | `verified` | `observed`     | Shared `languages`, `lexemes`, `forms`, `senses` tables are read-only to `authenticated` users and populated via `ensure_lexemes` RPC; `vocabs` links to `lexeme_id`.                                                     |
| [`ADR-003`](architecture/decisions/ADR-003-offline-first-extension-sync.md)      | Offline-First Chrome Storage Queues & Idempotent Sync                      | `verified` | `observed`     | Extension queues offline saves, edits, deletions, sentences, reviews, and preferences per `ownerId` and replays idempotently using `client_mutation_id` / timestamps.                                                     |
| [`ADR-004`](architecture/decisions/ADR-004-multi-engine-translation-fallback.md) | Multi-Provider Translation Fallback & Server Key Protection                | `verified` | `observed`     | Server and extension cascade across Google GTX, MyMemory, LibreTranslate/Lingva, Microsoft Edge fallback, and auth-gated SiliconFlow AI.                                                                                  |
| [`ADR-005`](architecture/decisions/ADR-005-user-supplied-youtube-captions.md)    | User-Supplied/Curated Captions in Web vs. DOM Scanning in Extension        | `verified` | `observed`     | Web studio never scrapes YouTube caption endpoints; it uses bundled NASA VTTs or user-imported SRT/VTT/timestamps. Extension scans live `.ytp-caption-segment` DOM nodes in the main player on valid YouTube watch pages. |
| [`ADR-006`](architecture/decisions/ADR-006-rls-and-security-definer-rpcs.md)     | Publishable-Key Authentication with PostgreSQL RLS & Security-Definer RPCs | `verified` | `observed`     | No service-role key is used at runtime. Next.js verifies Bearer JWTs via `userClient(request)` and executes queries under user-scoped RLS and atomic `security definer` RPCs.                                             |
| [`ADR-007`](architecture/decisions/ADR-007-zero-dependency-shared-and-ui.md)     | Zero External Runtime Dependencies in `@lingora/shared` and `@lingora/ui`  | `verified` | `observed`     | `@lingora/shared` is 100% pure TS; `@lingora/ui` uses only React 19 peer dependencies and `.lg-*` CSS custom properties.                                                                                                  |
| [`ADR-008`](architecture/decisions/ADR-008-gitnexus-development-tool.md)         | Pin GitNexus as a Workspace Development Tool                               | `draft`    | `observed`     | The workspace pins the CLI as a root dev dependency.                                                                                                                                                                      |
| [`ADR-009`](architecture/decisions/ADR-009-prettier-and-husky.md)                | Prettier and Husky as Workspace Development Tools                          | `draft`    | `observed`     | The workspace provides formatting and Git hook tools as root dev dependencies.                                                                                                                                            |
| [`ADR-010`](architecture/decisions/ADR-010-gulp-workspace-tasks.md) | Gulp for Workspace Task Orchestration | `draft` | `observed` | Gulp sequences workspace checks, tests and the Phase 2A browser suite. |

---

## 6. Document Metadata & Lifecycle Standard

All Markdown documents in `docs/` and `AGENTS.md` use YAML frontmatter with the following schema:

```yaml
---
id: DOC-XXX-001               # Unique, stable identifier (DOC-*, FEAT-*, PLAN-*, TASKS-*, ADR-*)
title: Human-readable title
type: governance | index | guide | status-report | constitution | product-vision | glossary | requirements | architecture | data-model | adr | standard | contract-index | feature-spec | feature-plan | feature-tasks | runbook | workflow | conflict-register | traceability | template
status: draft | in-review | approved | implemented | verified | superseded
owner: architecture-governance | product | backend | extension | shared-domain | ui-system | security | operations | ai-governance
version: 1.0.0
last_reviewed: YYYY-MM-DD
implementation_state: existing | partial | planned | unknown
evidence_level: observed | inferred | proposed
depends_on: []                # Array of Document IDs this document depends on
related_docs: []              # Array of related Document IDs
---
```

### Lifecycle Status Definitions (`status`)

- **`draft`**: Initial or bootstrap documentation awaiting formal human sign-off. All retrospective specs and governance docs generated during bootstrap default to `draft` unless backed by executable test/migration verification (`verified`).
- **`in-review`**: Under active review by human maintainers.
- **`approved`**: Explicitly approved by project maintainers as binding product/engineering policy.
- **`implemented`**: Code implementation for a planned spec is complete, awaiting final verification.
- **`verified`**: Backed by both implementation and automated test assertions in the repository.
- **`superseded`**: Replaced by a newer document or ADR (must note superseding ID).

### Implementation State (`implementation_state`)

- **`existing`**: Fully implemented in current repository code.
- **`partial`**: Core functionality exists, but specific sub-features or edge cases remain incomplete (see `docs/STATES.md`).
- **`planned`**: Specified for future development; not yet implemented.
- **`unknown`**: Insufficient repository evidence to confirm implementation status.

### Evidence Level (`evidence_level`)

- **`observed`**: Directly verified from source code, SQL migrations, configuration, or automated tests.
- **`inferred`**: Reasonably derived from code structure or naming, but not explicitly stated in existing docs or tests.
- **`proposed`**: Recommended governance rule, workflow, or future improvement introduced during documentation bootstrap.

### Stable Identifier Prefixes

- **`REQ-XXX`**: Functional or non-functional product requirement (owned in `docs/product/requirements.md`).
- **`FEAT-XXX`**: Feature specification unit (`FEAT-001`..`FEAT-007`).
- **`BR-XXX`**: Domain business rule or invariant (owned in `docs/product/requirements.md`).
- **`AC-XXX`**: Given/When/Then acceptance criterion (owned in `docs/features/FEAT-XXX-*/spec.md`).
- **`ADR-XXX`**: Architecture Decision Record (`ADR-001`..`ADR-010`).
- **`CONFLICT-XXX`**: Recorded discrepancy or unresolved ambiguity (`docs/operations/conflicts.md`).

---

## 7. Source-of-Truth Resolution Policy

When an AI agent or developer encounters a question or apparent contradiction:

1. **Identify the Subject Domain** using the [Canonical Ownership Matrix](#2-canonical-ownership-matrix) above.
2. **Consult the Canonical Owner first**. Never rely on a summary in a secondary document if it disagrees with the canonical owner.
3. **Check `evidence_level` and `status`**:
   - An `observed` constraint enforced by tests or SQL migrations overrides an `inferred` or `proposed` statement.
   - However, an `observed` implementation quirk is **not** automatically an `approved` business requirement if it contradicts documented product intent or causes data loss/inconsistency.
4. **Consult [`docs/operations/conflicts.md`](operations/conflicts.md)**: If the discrepancy is listed in the Conflict Register, follow its documented guardrails and do not silently pick a side.

---

## 8. How a New AI Agent Should Navigate the Documentation

1. **Step 1 — Read [`AGENTS.md`](../AGENTS.md)**: Learn the non-negotiable architectural boundaries, verification commands, and prohibited autonomous actions.
2. **Step 2 — Scan [`docs/INDEX.md`](INDEX.md) (this file) & [`docs/STATES.md`](STATES.md)**: Locate the exact feature (`FEAT-001`..`FEAT-007`), contract, or architecture doc relevant to your task, and check known incomplete areas.
3. **Step 3 — Read only the targeted canonical docs**:
   - Working on **UI / Styling**? Read [`docs/standards/coding.md`](standards/coding.md) and [`packages/ui/README.md`](../packages/ui/README.md).
   - Working on **Shared Domain / SRS / Linguistics**? Read [`packages/shared/README.md`](../packages/shared/README.md) and [`docs/product/requirements.md`](product/requirements.md).
   - Working on **Backend API or Database**? Read [`docs/architecture/data-model.md`](architecture/data-model.md), [`docs/contracts/openapi.yaml`](contracts/openapi.yaml), and the relevant `FEAT-XXX/spec.md`.
   - Working on **Chrome Extension**? Read [`docs/architecture/overview.md`](architecture/overview.md), [`docs/contracts/extension-messages.schema.json`](contracts/extension-messages.schema.json), and `FEAT-003`/`FEAT-005`/`FEAT-006`.
4. **Step 4 — Check [`docs/operations/conflicts.md`](operations/conflicts.md) & [`docs/operations/traceability.md`](operations/traceability.md)**: Verify existing tests (`AC-XXX`) and active conflicts before editing code.
5. **Step 5 — Follow [`docs/operations/ai-workflow.md`](operations/ai-workflow.md)**: Execute changes, run `bun run typecheck`, `bun run test`, and `bun scripts/docs/validate-docs.ts`, and update affected docs in the same turn.
