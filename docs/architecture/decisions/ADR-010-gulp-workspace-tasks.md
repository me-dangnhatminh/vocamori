---
id: ADR-010
title: Gulp for Workspace Task Orchestration
type: adr
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - ADR-001
related_docs:
  - DOC-OPS-001
  - DOC-STD-002
---

# ADR-010: Gulp for Workspace Task Orchestration

## Decision

Declare `gulp`, `gulp-cli` and `ts-node` in the root `devDependencies`. The root `gulpfile.ts` defines the ordered steps for workspace checks, workspace tests and the Phase 2A browser test. Both test workflows reuse the Extension build task before running their suites. Each workflow stops as soon as a step fails.

Run the workflows through `bun run check`, `bun run test` and `bun run test:browser:phase2a`. These entry points invoke the local Gulp CLI with Bun directly so child commands retain their configured runtimes, including Node.js for Web Vitest. The CLI can also load the TypeScript gulpfile with `ts-node` when launched on Node.js.
