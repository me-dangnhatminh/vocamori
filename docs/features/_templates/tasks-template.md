---
id: DOC-TPL-TASKS
title: Feature Task Breakdown Template
type: template
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: planned
evidence_level: proposed
depends_on:
  - DOC-TPL-PLAN
related_docs:
  - DOC-TPL-SPEC
---

# TASKS-XXX: [Feature Title] — Actionable Task Breakdown

## Task Status Legend
- `- [ ]` Pending
- `- [/]` In Progress
- `- [x]` Completed & Verified

## Milestones & Tasks

### Milestone 1: Shared Contracts & Database Layer
- [ ] **TASK-XXX-01**: [Description]
  - **Requirements / ACs**: `REQ-XXX`, `AC-XXX-01`
  - **Target Files**: `packages/shared/src/...`
  - **Verification**: `pnpm --filter @lingora/shared test`

### Milestone 2: Application & Extension Layer
- [ ] **TASK-XXX-02**: [Description]
  - **Requirements / ACs**: `REQ-XXX`, `AC-XXX-02`
  - **Target Files**: `apps/web/src/...`, `apps/extension/src/...`
  - **Verification**: `pnpm test`

### Milestone 3: Documentation Synchronization
- [ ] **TASK-XXX-03**: Update `spec.md`, `openapi.yaml`, `traceability.md`, and run `node scripts/validate-docs.mjs`.
