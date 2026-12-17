---
id: DOC-STD-006
title: Engineering standards
type: index
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-STD-001
  - DOC-STD-002
  - DOC-STD-003
  - DOC-STD-004
  - DOC-STD-005
---

# Engineering standards

Choose the standards that apply to the change. A change that adds a form, for example, involves interaction states, input validation and tests for both accepted and rejected submissions.

| Review topic                                                  | Standard                          |
| ------------------------------------------------------------- | --------------------------------- |
| Responsibilities, dependencies, compatibility and refactoring | [Coding](coding.md)               |
| Test strategy, failure cases and evidence                     | [Testing](testing.md)             |
| Trust boundaries, data access and releases                    | [Security](security.md)           |
| Components, accessibility and interaction states              | [UI](ui.md)                       |
| Ownership, evidence, metadata and synchronization             | [Documentation](documentation.md) |

## Reading a standard

Each section explains the reason for a rule, how to apply it, a common mistake and a trade-off. Use the review questions to check a specific change.

- **MUST** marks a requirement. An exception requires a decision by the relevant owner.
- **SHOULD** marks the default. Explain the trade-off when choosing a different approach.
- **MAY** marks an option. Use it when it solves a concrete problem.

These words describe the strength of a rule within its document's [lifecycle status](documentation.md#lifecycle-status). Draft proposals require human sign-off. Existing project constraints still apply independently.

## Applying the standards in VocaMori

- Check [project constraints](../governance/constitution.md), [architecture](../architecture/overview.md) and [decisions](../architecture/decisions/) for the allowed implementation.
- Use the [requirements](../product/requirements.md), [feature specifications](../features/) and [contracts](../contracts/README.md) for exact behavior and limits. Follow the [conflict register](../governance/conflicts.md) for disputed behavior.
- Find verification commands in the [runbook](../operations/runbook.md#workspace-verification) and coverage in the [traceability matrix](../operations/traceability.md).

When a file moves or a tool changes, update its owning reference. Change a standard when the underlying engineering rule changes.
