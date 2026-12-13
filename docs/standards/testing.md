---
id: DOC-STD-002
title: Testing and verification
type: standard
status: draft
owner: architecture-governance
version: 2.0.0
last_reviewed: 2026-12-13
implementation_state: partial
evidence_level: proposed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-STD-001
  - DOC-STD-003
  - DOC-TRACE-001
  - DOC-OPS-001
---

# Testing and verification

Use the [review guidelines](README.md#reading-a-standard) to choose evidence for a change. Start by naming the behavior at risk and the failure a test should detect.

## Test strategy and the test pyramid

Fast, focused tests help locate defects. Tests that cross real boundaries reveal integration failures that isolated examples can miss.

| Risk                                                        | Preferred evidence                                                             |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| A calculation, state transition or validation rule is wrong | Unit tests with representative inputs and boundary values                      |
| Consumers disagree on a request, event or error             | Contract tests covering both sides and supported older payloads                |
| Persistence, permissions or transaction boundaries fail     | Integration tests with the real storage engine and representative identities   |
| A user cannot complete a critical workflow                  | A small set of end-to-end tests in the target environment                      |
| An architectural or release constraint regresses            | Automated checks on the dependency graph, source boundary or packaged artifact |

Choose the narrowest test that can observe the failure. Add broader tests where the interaction itself creates risk. The pyramid guides cost and feedback time. A fixed ratio can leave high-risk boundaries uncovered.

## Behavior and test structure

A failing test should explain what a caller lost.

- **Arrange** the smallest realistic starting state. **Act** through a supported entry point. **Assert** the observable result and any required side effects.
- Name the condition and expected outcome. Given/When/Then examples can connect acceptance criteria to executable cases.
- Include ordinary values, the exact limit and values just outside it. For rejected requests, check that protected state was preserved.
- Where relevant, exercise timeouts, duplicate delivery, interrupted writes, concurrent updates and recovery. Verify the final state after a retry.

**Trade-off.** Assertions about private call order make refactoring costly. A structural assertion is appropriate when the structure itself is a documented constraint, such as a forbidden dependency.

## Isolation and test doubles

A test SHOULD produce the same result alone, in another order and alongside other tests.

- Control clocks, randomness and network responses. Isolate data and clean up resources even when assertions fail. Wait for an observable condition with a bounded timeout.
- Use a stub for controlled responses, a fake for stateful behavior or a mock when an interaction is part of the contract. Keep each double consistent with the real boundary.
- Verify storage rules, authorization and transaction behavior against their actual enforcement layer. A mocked permission check cannot establish that the data store rejects cross-account access.

**Trade-off.** A real dependency improves fidelity but can add latency and shared state. Use isolated fixtures and reserve expensive environments for risks that require them.

## Regression and coverage

A passing suite is meaningful only within the behaviors it exercises.

- Changed behavior MUST have automated evidence. For a defect, reproduce the failure with a focused case and verify the fix. Check both the happy path and the relevant failure path.
- Trace important requirements to assertions. Record gaps, skipped checks and environmental limitations alongside the evidence.
- Treat coverage metrics as a way to locate untested paths. A high line count can coexist with missing assertions about outcomes.

**Trade-off.** Repeating the same scenario at every layer increases maintenance. Add a second test when it detects a distinct failure.

## Test review checklist

- Would the test fail for the defect it claims to catch?
- Are state, time and external dependencies under control?
- Which edge case, unauthorized action or retry could corrupt state?
- Which boundaries were exercised with real dependencies? What remains unverified?

See [verification commands](../operations/runbook.md#workspace-verification) and [test evidence](../operations/traceability.md#test-suite-guide).
