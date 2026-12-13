---
id: DOC-STD-001
title: Coding and design principles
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
  - DOC-STD-002
  - DOC-STD-003
  - DOC-STD-004
  - ADR-001
  - ADR-007
---

# Coding and design principles

Use these [review guidelines](README.md#reading-a-standard) when designing a change or simplifying existing code.

## SOLID

A change to one responsibility should have a predictable impact. Apply these principles to functions, modules and components as well as classes.

- **Single Responsibility.** Group code that changes for the same reason. A transport adapter can decode a request and delegate the business decision so a protocol change stays local.
- **Open/Closed.** When several implementations share a stable policy, support another implementation through that contract. Keep the policy in one place.
- **Liskov Substitution.** A replacement MUST accept every supported input and honor promised results, errors and side effects. A storage adapter that reports success before a promised durable write breaks that contract.
- **Interface Segregation.** Give each caller the smallest coherent set of operations it needs. A read-only view can depend on a query without gaining access to deletion.
- **Dependency Inversion.** Domain rules SHOULD depend on capabilities expressed in domain terms. Let platform adapters supply them. A function that returns the current time may be enough.

**Trade-off.** Splitting every operation into a separate interface scatters related logic. Introduce a boundary where responsibilities, dependencies or contracts actually differ.

## KISS, DRY and YAGNI

Indirection costs readers time. Duplicating a rule costs maintainers time whenever it changes.

- **KISS (Keep It Simple).** Prefer the simplest design that handles the required success and failure paths. Use direct control flow and names that describe the decision.
- **DRY (Don't Repeat Yourself).** Give each rule one owner. Share a calculation when its callers must agree. When separate runtimes must implement the rule independently, use common examples to check parity.
- **YAGNI (You Aren't Gonna Need It).** Defer unused configuration, extension points and speculative abstractions until a concrete requirement justifies them.

**Trade-off.** Similar expressions can represent independent rules. Two fields with the same length limit today may evolve separately. A shared constant is appropriate only when changing the limit for one must change it for both.

## Cohesion, coupling and composition

A caller should be able to use a module without understanding its internal dependencies.

- Keep related data and behavior together. Separate I/O, presentation and domain decisions when they change independently.
- Dependencies MUST follow the project's allowed direction. Expose a small public API and avoid cycles or imports into private internals.
- Prefer composition over inheritance for independently varying behavior. Introduce a dependency only after checking existing capabilities, maintenance cost and runtime constraints.

**Trade-off.** A pure calculation often needs only an input and a result. Adding layers that merely forward arguments can obscure who owns the decision.

## Readability, types and errors

Make the contract visible at the call site so readers can tell which states are valid and how failures propagate.

- Name actions with verbs and values in domain terms. Include units when ambiguous. Keep each function focused on a coherent operation.
- Treat external data as unknown. Validate its shape and bounds before use, apply the required normalization consistently and represent valid states explicitly. An unchecked cast can hide a malformed value.
- Handle errors where recovery is possible. Distinguish absence, rejection and temporary failure. Preserve diagnostic context internally and follow the [security standard](security.md) for user-facing errors.

**Trade-off.** Extract a helper when its name explains a decision or it isolates a responsibility. Keep a short, single-use expression local when extracting it would force readers to chase implementation details.

## Compatibility and refactoring

Existing consumers and persisted records can outlive a release. Refactoring MUST preserve public behavior unless the change explicitly revises the contract.

- Check existing callers, older data, retries and partial failures before modifying a shared operation. Preserve ordering and side effects that callers rely on.
- Use [regression tests](testing.md#regression-and-coverage) to capture behavior before simplifying duplicated branches, long parameter lists or hidden state.
- For an intentional breaking change, agree on a migration path and update the affected contracts and callers together.

**Trade-off.** Compatibility layers add maintenance cost. Document which consumers require them and when removal becomes safe.

## Code review checklist

- Can a transport or storage change leave domain decisions intact?
- Which rules must evolve together? Would the proposed abstraction also couple independent rules?
- Can a caller distinguish an empty result from a failure and recover safely?
- What happens to older records and in-flight operations during rollout?
- Which test would catch an accidental change to the contract?

See [project architecture](../architecture/overview.md#implementation-conventions) for language conventions and [UI standards](ui.md) for component design.
