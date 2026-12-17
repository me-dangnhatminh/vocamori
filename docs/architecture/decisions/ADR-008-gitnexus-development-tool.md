---
id: ADR-008
title: Pin GitNexus as a Workspace Development Tool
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
  - DOC-AGENTS-001
---

# ADR-008: Pin GitNexus as a Workspace Development Tool

## Context

VocaMori documents GitNexus as an optional tool for exploring a local code graph. Declaring it in the workspace gives developers a common CLI version.

## Decision

Pin `gitnexus` to `1.6.13-rc.260` in the root `devDependencies` and resolve it through the workspace lockfile. Run the local CLI from the workspace root with `bun run gitnexus`.

## Consequences

- The CLI declares Node.js `^22.18.0 || >=24.11.0` and brings native database and parser dependencies into the development install.
- The root `trustedDependencies` allows install scripts for GitNexus, `@ladybugdb/core`, and esbuild. Bun skips the `@scarf/scarf` reporting script.

## Verification

Check the pinned dependency with `bun install --frozen-lockfile` and `bun run gitnexus --version`.
