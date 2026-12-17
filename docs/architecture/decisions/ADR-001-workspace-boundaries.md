---
id: ADR-001
title: Bun Workspace with Strict One-Way Dependency Boundaries
type: adr
status: verified
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-ARCH-001
related_docs:
  - DOC-CONST-001
  - ADR-007
---

# ADR-001: Bun Workspace with Strict One-Way Dependency Boundaries

## 1. Decision Classification

- **Decision Origin**: `explicitly-documented` (documented in `README.md`, `packages/shared/README.md`, `packages/ui/README.md`, and enforced by automated tests)
- **Status**: `verified`
- **Date Recorded**: 2026-10-27

## 2. Context & Problem Statement

VocaMori executes code across four distinct runtime environments: Next.js Node.js Server Routes, Next.js Browser Client, Chrome MV3 Service Worker, and Chrome Content Scripts / Extension UI pages. Without strict import boundaries, browser/extension globals (`chrome.*`, `window.*`) or Next.js modules (`next/*`) could leak into shared business logic and break compilation or runtime execution across targets.

## 3. Decision

Organize the repository as a five-package Bun workspace (`apps/web`, `apps/ext`, `packages/shared`, `packages/ui`, `packages/learning-ui`) with strict one-way import rules:

1. `packages/shared` (`@vocamori/shared`) cannot import from `chrome`, `next`, `react`, `react-dom`, or any `@vocamori/*` package.
2. Workspace packages (`packages/*`) never import from `apps/*`.
3. Applications (`apps/web` and `apps/ext`) may import all three packages and never import from each other.
4. `@vocamori/learning-ui` may import both foundation packages. `@vocamori/ui` provides generic primitives and is independent of product components and shared domain code.

Bun installs workspace dependencies with the isolated linker and records resolutions in `bun.lock`. CI uses `bun install --frozen-lockfile`. Bun runs the local Next.js CLI, repository tooling, and Shared, UI and Extension tests. Deployed Next.js routes declare the Node.js runtime, and the Web Vitest suite runs on Node.js for module mock compatibility.

## 4. Rationale

- **Observed Evidence**: `README.md` states _"Package không import từ app, app không import trực tiếp từ app khác."_ `packages/shared/README.md` specifies _"Chạy đồng nhất trên 4 môi trường: Node.js / Edge Runtime, Next.js Browser, Extension Service Worker, và Extension Content Script."_

## 5. Consequences

- **Positive**: Domain logic (SM-2, CJK segmentation, preference sanitization, token diffing) is written once in `@vocamori/shared` and safely imported everywhere.
- **Trade-offs**: Platform-specific adapters (`chrome.storage`, `supabase-js`) must live in `apps/ext/src/platform/` and `apps/web/src/lib/`, respectively. Application features own their session, persistence and lifecycle policies.

## 6. Verification & Implementation References

- **Source Files**: `package.json`, `bun.lock`, `tsconfig.base.json`, `packages/shared/package.json`, `packages/ui/package.json`
- **Automated Tests**: `apps/ext/tests/workspace-boundaries.test.ts`, `packages/shared/tests/shared.test.ts`, `packages/ui/tests/ui.test.ts`
