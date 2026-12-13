---
id: ADR-009
title: Prettier and Husky as Workspace Development Tools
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
  - DOC-STD-001
---

# ADR-009: Prettier and Husky as Workspace Development Tools

## Decision

Declare Prettier and Husky in the root `devDependencies` and resolve both through `bun.lock`. The root `.prettierrc.json` sets a target line width of 100, two-space indentation, double quotes, semicolons, trailing commas where supported, LF line endings, and preserved Markdown prose wrapping. The root `.prettierignore` excludes dependencies, lockfiles, generated output, local tool state, and Supabase migrations.

From the workspace root, run `bun run format:check <path>` to check a file or `bun run format <path>` to format it.

## Consequences

Husky is available for future repository hooks. Hook activation requires a separate setup.
