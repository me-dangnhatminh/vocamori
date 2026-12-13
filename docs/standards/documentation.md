---
id: DOC-STD-005
title: Documentation standards
type: standard
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: proposed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-TRACE-001
  - DOC-WORKFLOW-001
  - DOC-CONFLICTS-001
---

# Documentation standards

Use the [review guidelines](README.md#reading-a-standard) to keep decisions, implementation evidence and proposed changes distinguishable. The metadata vocabulary below describes the existing documentation system.

## Ownership and scope

Readers need a single place to resolve a question when two descriptions diverge.

- Give each rule, contract and operational procedure one [canonical owner](../governance/constitution.md#canonical-sources). Link to that owner wherever the same information is needed.
- State the durable principle and its rationale in a standard. Keep implementation choices in architecture documents, exact behavior in requirements and contracts, and commands in the runbook.
- Prefer stable headings and document IDs for navigation. Put file-level evidence and test references in the owning specification or traceability record.

**Trade-off.** A short example can make a principle actionable. A copied list of every current implementation creates another inventory to maintain.

## Documentation metadata

Every governed Markdown document, including the agent instructions, MUST have YAML frontmatter. Use the [feature templates](../features/_templates/) or [decision template](../architecture/decisions/ADR-000-template.md) for the expected structure.

| Fields                                             | Meaning                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| `id`, `title`, `type`, `owner`                     | Stable unique identifier, descriptive name, document kind and accountable owner |
| `version`, `last_reviewed`                         | Revision and date of the latest review in `YYYY-MM-DD` format                   |
| `status`, `implementation_state`, `evidence_level` | Document lifecycle, delivery state and basis for claims, tracked independently  |
| `depends_on`, `related_docs`                       | Lists of prerequisite and related document IDs. Use `[]` for an empty list.     |

An optional `description` can summarize the document for search. If supplied, it must be a nonempty string.

Keep the ID stable across renames. Update the version when revising the document and refresh the review date when its content has been checked. Make each document reachable from the [documentation hub](../README.md) through relative links. A linked directory covers its contents.

Use `DOC-*` for reference and governance documents, `FEAT-*`, `PLAN-*` and `TASKS-*` for feature work, and `ADR-*` for decisions. [Requirements](../product/requirements.md) own `REQ-*` and `BR-*`, [feature specifications](../features/) own `AC-*` and the [conflict register](../governance/conflicts.md) owns `CONFLICT-*`.

### Lifecycle status

- `draft` indicates a working document awaiting review or formal sign-off.
- `in-review` indicates active review by maintainers.
- `approved` requires explicit human sign-off. Record the decision before changing the status.
- `implemented` indicates that implementation is complete and verification is pending.
- `verified` requires both implementation evidence and automated assertions.
- `superseded` identifies a retired document. Link to its replacement and record the replacement ID.

### Implementation state

- `existing` indicates full implementation of the described scope.
- `partial` indicates some delivery with outstanding gaps. Record them under **Known Gaps** in the owning specification.
- `planned` indicates work specified for future delivery.
- `unknown` indicates insufficient evidence to establish delivery.

### Evidence level

- `observed` identifies behavior directly supported by implementation, configuration, migrations or tests.
- `inferred` identifies an interpretation based on available evidence. Explain the reasoning and uncertainty.
- `proposed` identifies a recommendation awaiting a decision.

Label individual claims when their evidence differs from the document default. For example, a passing test can establish observed behavior. Approval of that behavior as product policy requires a human decision.

## Traceability and synchronization

Readers should be able to follow a requirement to an acceptance criterion, implementation and test, including any gaps.

- Update affected owners in the same change. Follow the [synchronization rules](../governance/constitution.md#6-change-management--documentation-synchronization) and record verification in the [traceability matrix](../operations/traceability.md).
- Record unresolved business questions under **Open Questions** in the owning spec. Check the conflict register before adding a discrepancy. Include exact sources, locations, owner and impact, then pause disputed behavior for review.
- Check metadata, references, links and anchors using the [verification workflow](../operations/runbook.md#workspace-verification).

**Trade-off.** A working link verifies navigation. Review the destination as well to confirm it supports the claim, especially after a refactor.

## Documentation review checklist

- Which document owns the rule, and can a reader reach it from the hub?
- Can a reader distinguish observed behavior, inference and a proposed change?
- Do lifecycle status and implementation state match the available evidence?
- Have dependent links, contracts, acceptance criteria and test references been checked?
