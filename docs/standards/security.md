---
id: DOC-STD-003
title: Security and privacy
type: standard
status: draft
owner: security
version: 2.0.0
last_reviewed: 2026-12-13
implementation_state: partial
evidence_level: proposed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - ADR-004
  - ADR-006
  - DOC-OPS-001
  - DOC-CONFLICTS-001
---

# Security and privacy

Use the [review guidelines](README.md#reading-a-standard) to examine each route through which data or authority crosses a boundary. Include background work, cached data, retries and release artifacts.

## Secure defaults and trust boundaries

A trusted component can receive untrusted input. Identify the caller, protected resource, requested action and enforcement point for each boundary.

- Access MUST default to denial when identity, origin or permission cannot be established for a protected action. Verify the sender and execution context before handling privileged messages.
- Grant only the permissions needed for the operation. Keep untrusted content isolated from privileged storage, account actions and credentials.
- Apply defense in depth. Validate requests at entry and enforce ownership where the data is read or changed.

**Trade-off.** Multiple enforcement points can drift. Derive them from the same authorization rule and test each independently. Hiding a control in the UI cannot enforce access.

## Authentication, authorization and isolation

A valid session establishes an identity. Each operation still needs authorization for the target resource.

- Verify credentials through a trusted authority. Derive the acting identity from verified context. A caller-supplied owner identifier is insufficient.
- Scope reads, writes, caches, offline queues and replay to the authorized owner. Check access after an account change and before delayed work executes.
- Restrict privileged routines to necessary callers and operations. Verify identity and ownership inside the routine and constrain how it resolves dependencies.

**Trade-off.** Shared caches can reduce repeated work. Share entries only when their contents and access rules are safe for every eligible reader.

## Input, output and resource limits

Parsing establishes structure. Each destination imposes additional constraints on how that data can be used.

- Validate type, length, allowed values and normalized form. Render untrusted text as text and use context-appropriate encoding for structured output.
- Restrict outbound requests to allowed destinations and protocols. Recheck each redirect. Bound response time, size and type before accepting external data.
- Limit expensive operations using trusted caller information. Define behavior for exhaustion and enforcement outages. Preserve the specified behavior when a dependency fails.

**Trade-off.** A fallback can change the scope of a limit or bypass an access check. Treat such a change as a policy decision and follow the [conflict register](../governance/conflicts.md#conflict-018-rate-limit-store-outage-policy).

## Secrets, privacy and errors

Data can escape through diagnostics, local persistence or distributable files even when the primary operation succeeds.

- Collect and retain only what the operation requires. Keep privileged credentials in authorized environments and restrict access to local configuration.
- Secrets MUST stay out of client bundles, archives, logs, documentation and error responses. Keep session material out of notifications to less trusted contexts.
- Return an actionable error that discloses only what the caller may know. Preserve sanitized diagnostic context for authorized operators.

**Trade-off.** Raw payloads simplify debugging but can expose private data. Prefer a correlation identifier and a bounded error category.

## Dependencies and release integrity

Build tools and dependencies can change the permissions and contents of a release.

- Review dependency origin, necessity, update scope and requested privileges. Check resolved versions and changes to build scripts.
- Verify the final artifact against permitted origins, permissions and file types. Reject a release that contains forbidden material or fails a required check.
- Isolate development services and credentials. Distinguish controls that only report violations from controls that enforce a decision.

**Trade-off.** Development exceptions can ease local testing. Keep them scoped to separate environments and verify that production packaging rejects them.

## Security review checklist

- Can another account, an untrusted sender or a stale session perform the same action?
- Where are permissions enforced if a caller bypasses the UI?
- What happens when validation, a redirect or an enforcement dependency fails?
- What private data can reach a log, cache, notification or release archive?
- Which tests demonstrate denial and isolation at the actual boundary?

See [project controls](../architecture/overview.md#security-boundaries), [non-functional requirements](../product/requirements.md) and [deployment procedures](../operations/runbook.md) for implementation details and limits.
