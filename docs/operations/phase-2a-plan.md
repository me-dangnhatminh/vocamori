---
id: PLAN-2A
title: Cross-Surface Cohesion Implementation Plan
type: feature-plan
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-29
implementation_state: existing
evidence_level: proposed
depends_on:
  - FEAT-003
  - FEAT-005
  - FEAT-006
  - FEAT-007
related_docs:
  - TASKS-2A
  - PLAN-003
  - DOC-TRACE-001
---

# Phase 2A: Cross-Surface Cohesion

## Objective

Connect a learner's YouTube viewing, word capture, Deck selection and safe data recovery across Web and Extension. The implementation uses existing HTTP APIs, preferences, permissions and database schema.

## Implementation

1. **Caption handoff (`REQ-025`)**: Collect only rendered YouTube caption DOM in the active tab, bounded to 500 cues and 200,000 characters. The Extension opens Studio with a short-lived, target-tab and owner-scoped transfer; Studio reports partial coverage and estimated timing, preserves existing tracks until the user chooses the transfer, and stores accepted cues in the existing local transcript quota. Caption endpoints are not fetched.
2. **Capture and enrichment (`REQ-026`, `REQ-027`)**: Offer the active Deck on lookup surfaces, synchronize selection through the existing preference mechanism, and enrich Add Vocab using debounced dictionary and translation requests. Preserve manually edited fields and support consecutive saves.
3. **Rejected sync (`REQ-028`)**: Quarantine invalid word, edit and sentence items atomically; allow the current owner to inspect, edit, retry, copy or clear them in the Side Panel.
4. **Undo (`REQ-029`)**: Stage individual word and sentence deletions durably for five seconds. Web uses owner-scoped IndexedDB operations; Extension uses trusted local storage and resumes expired operations when the worker starts. Deck deletion remains a confirmation dialog.

## Verification and boundaries

Run the documentation validator, workspace typecheck, workspace tests and Web build. Cover sender/account isolation, offline recovery, service-worker restart, late lookup results and deletion/undo behavior. Browser checks use disposable accounts on the local Supabase stack. SQL deck aggregation and the theme/navigation redesign remain later work; no product analytics baseline exists for the roadmap's adoption KPI.
