---
id: DOC-TPL-SPEC
title: Feature Specification Template (20-Section Standard)
type: template
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: planned
evidence_level: proposed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-TPL-PLAN
  - DOC-TPL-TASKS
---

# FEAT-XXX: [Feature Title]

## 1. Metadata

- **Feature ID**: `FEAT-XXX`
- **Status**: `draft` | `in-review` | `approved` | `implemented` | `verified`
- **Implementation State**: `existing` | `partial` | `planned` | `unknown`
- **Evidence Level**: `observed` | `inferred` | `proposed`
- **Owner**: `product` | `backend` | `extension` | `shared-domain` | `ui-system`

## 2. Feature Overview

Concise summary of the feature and its role in the VocaMori ecosystem.

## 3. Goal

Primary user and system outcome delivered by this feature.

## 4. Actors and Permissions

- **Anonymous / Local Learner**: Allowed actions and boundaries.
- **Authenticated Learner (`authenticated`)**: Allowed actions, RLS policies, and RPC scopes.

## 5. Scope

Explicitly included capabilities across `apps/web`, `apps/ext`, `packages/shared`, `packages/ui`, and `supabase/`.

## 6. Out of Scope

Explicitly excluded capabilities to prevent scope creep or hallucinated features.

## 7. Preconditions

Required environment state, database schema, or user session state before execution.

## 8. Functional Requirements

Link to canonical `REQ-XXX` entries in [`docs/product/requirements.md`](../../product/requirements.md) and detail feature-specific sub-requirements.

## 9. Business Rules

Link to canonical `BR-XXX` entries in [`docs/product/requirements.md`](../../product/requirements.md) and detail validation constraints.

## 10. Main Flows

Step-by-step happy path execution flow across client, background, API, and database.

## 11. Alternative Flows

Fallback paths, offline queueing, or anonymous/cached execution paths.

## 12. Edge Cases

Boundary conditions, race conditions, CJK/Unicode handling, or stale sync scenarios.

## 13. Error Handling

HTTP status codes, runtime error messages, and UI fallback states.

## 14. Acceptance Criteria

Testable criteria in `Given / When / Then` format (`AC-XXX-01`, `AC-XXX-02`, ...), explicitly labeled as `observed` or `inferred`.

## 15. Related API/Data Contracts

Links to [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml), [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json), and [`docs/architecture/data-model.md`](../../architecture/data-model.md).

## 16. Dependencies

Upstream features (`FEAT-*`), ADRs (`ADR-*`), and packages (`@vocamori/shared`, `@vocamori/ui`).

## 17. Implementation References

Exact repository-relative paths to source files implementing this feature.

## 18. Test References

Exact repository-relative paths and test names verifying this feature.

## 19. Known Gaps

Verified missing capabilities, partial implementations, or active `CONFLICT-XXX` items.

## 20. Open Questions

Unresolved product or architectural questions requiring human sign-off.
