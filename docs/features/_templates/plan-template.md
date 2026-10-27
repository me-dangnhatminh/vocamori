---
id: DOC-TPL-PLAN
title: Feature Implementation Plan Template
type: template
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: planned
evidence_level: proposed
depends_on:
  - DOC-TPL-SPEC
related_docs:
  - DOC-TPL-TASKS
---

# PLAN-XXX: [Feature Title] — Implementation Plan

## 1. Objective & Scope
Reference the owning `FEAT-XXX/spec.md`, target `REQ-XXX`, and any `CONFLICT-XXX` being addressed.

## 2. Architecture & Boundary Impact
- **`packages/shared`**: Pure types, constants, or domain functions to add/modify.
- **`packages/ui`**: Tokens or components affected.
- **`supabase/migrations`**: New SQL migration or RPC changes required.
- **`apps/web`**: Next.js routes, server handlers, or UI components affected.
- **`apps/extension`**: Background handlers, content scripts, or Popup/Side Panel changes.

## 3. Phased Execution Strategy
1. **Phase 1 — Domain & Contract Updates**
2. **Phase 2 — Database & Backend Implementation**
3. **Phase 3 — Client / Extension Implementation**
4. **Phase 4 — Automated Tests & Documentation Sync**

## 4. Risks, Rollback & Compatibility
Identify backward-compatibility constraints (e.g., offline queue migration, RLS safety) and rollback steps.
