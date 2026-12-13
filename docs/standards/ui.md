---
id: DOC-STD-004
title: UI engineering
type: standard
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-12-13
implementation_state: partial
evidence_level: proposed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-STD-001
  - DOC-STD-002
  - DOC-ARCH-001
---

# UI engineering

Use the [review guidelines](README.md#reading-a-standard) for changes to interactive surfaces, shared controls and visual styles.

## Consistency and design tokens

Users should recognize the same action across surfaces and themes. A shared vocabulary for color, spacing and typography makes that possible.

- Use existing semantic tokens for the roles they describe. Introduce a new role when a recurring design need cannot be expressed by the existing ones.
- Give equivalent actions consistent labels, states, keyboard behavior and feedback. Distinguish destructive actions and explain their scope.
- Scope styles so a component can coexist with its host without changing unrelated controls.

**Trade-off.** A visually identical value can serve different roles. Reusing a warning color for decoration can make a later theme update misleading.

## Component composition

A reusable control needs a clear contract for state and behavior.

- Compose existing primitives before creating a variant. Keep generic interaction behavior in primitives and product decisions in the feature that owns them.
- Pass data, labels, state and callbacks explicitly. Keep transport, persistence and host integration with their owners.
- Define who owns each state transition. Duplicated local and parent state can disagree after a failed or delayed update.

**Trade-off.** A single component with many unrelated mode flags is difficult to verify. Share the common interaction and compose the differing parts locally.

## Accessibility and interaction

Users MUST be able to complete essential actions with a keyboard and identify controls and their current state.

- Prefer native semantics. Provide accessible names, accurate roles and states, a logical tab order and visible focus. Convey status through more than color.
- Move focus into modal dialogs, contain it while open and restore it to a useful control on dismissal. Support Escape for dismissible overlays.
- Associate errors with affected inputs. Announce meaningful asynchronous results without repeatedly interrupting the user.

**Trade-off.** Moving focus helps when a task changes context. Moving it after every background refresh interrupts typing and navigation.

## Responsive layout and feedback

A workflow should remain usable as available space, content length and connectivity change.

- Check narrow and wide layouts, zoom, long translations and text wrapping. Keep primary actions reachable and avoid clipped content.
- Distinguish loading, empty, filtered-empty, error and successful states. Show a relevant next action, such as clearing a filter or retrying a failed request.
- Preserve user input on recoverable failures. Prevent duplicate submissions while work is pending and reconcile optimistic changes when the operation fails.

**Trade-off.** Optimistic feedback improves responsiveness when a change is reversible. For irreversible actions, show progress until the outcome is known.

## UI review checklist

- Can a user navigate, act, dismiss and resume with only a keyboard?
- Are labels, status and errors understandable without relying on color or pointer hover?
- Do the narrowest supported layout and long localized text keep actions reachable?
- Can users tell whether data is missing, still loading or unavailable? Can they recover safely?

See [implementation conventions](../architecture/overview.md#implementation-conventions) and [cross-application coverage](../operations/traceability.md#cross-application-ownership-and-coverage).
