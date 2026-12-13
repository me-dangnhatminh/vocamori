---
id: ADR-000
title: Architecture Decision Record Template
type: template
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: proposed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-ARCH-001
---

# ADR-XXX: [Short Title of Architectural Decision]

## 1. Decision Classification

- **Decision Origin**: `explicitly-documented` | `inferred-from-implementation` | `proposed-future-decision`
- **Status**: `draft` | `in-review` | `approved` | `implemented` | `verified` | `superseded`
- **Date Recorded**: YYYY-MM-DD

## 2. Context & Problem Statement

Describe the technical or domain forces that require an architectural decision. Cite exact repository files if observed.

## 3. Decision

State the architectural decision clearly and concisely.

## 4. Rationale

- **Observed Evidence**: Cite comments, commit/migration notes, or test names that explain why this choice was made.
- **Uncertain / Unknown Rationale**: If historical rationale is not explicitly recorded in the repository, mark it as `Unknown (not explicitly recorded in repository history)` rather than inventing history.

## 5. Consequences

- **Positive**: Benefits enforced by this decision.
- **Negative / Trade-offs**: Known limitations or operational costs.

## 6. Verification & Implementation References

- **Source Files**: `path/to/file.ts`
- **Automated Tests**: `path/to/example.test.ts`
