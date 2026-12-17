---
id: DOC-AGENTS-001
title: VocaMori AI Coding Agent Instructions & Governance Entry Point
type: governance
status: draft
owner: ai-governance
version: 1.0.0
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-WORKFLOW-001
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
---

# VocaMori coding agents

Read these instructions before changing code, configuration, schema or documentation. Keep [CLAUDE.md](CLAUDE.md) as a pointer to this file.

## Before editing

1. Start at the [documentation hub](docs/README.md). Use the [canonical sources](docs/governance/constitution.md#canonical-sources) and [module boundaries](docs/architecture/overview.md) to locate the owner of the change.
2. Read the relevant [requirements and business rules](docs/product/requirements.md), [feature specification](docs/features/), [contracts](docs/contracts/README.md) and [conflicts](docs/governance/conflicts.md). Inspect the implementation and tests.
3. Check the [Definition of Ready](docs/governance/ai-workflow.md#3-definition-of-ready-dor) and [autonomy rules](docs/governance/ai-workflow.md#5-autonomy-matrix-autonomous-vs-approval-required-changes). Confirm the acceptance criteria, affected contracts and applicable [architectural decisions](docs/architecture/decisions/).
4. Use repository search for discovery. [GitNexus](docs/architecture/decisions/ADR-008-gitnexus-development-tool.md) is optional when a local index exists. The [Docs CLI](docs/operations/docs-cli.md) can locate requirements, contracts and test evidence from an ID or file path.

## Evidence and conflicts

- Distinguish observed facts, inferences and proposals using the [documentation standard](docs/standards/documentation.md#evidence-level). Human sign-off is required to mark a document or proposal as approved.
- When a business rule is unclear, record it under **Open Questions** in the owning spec and escalate. For a discrepancy, check the [conflict register](docs/governance/conflicts.md) first. Add a new `CONFLICT-XXX` with exact paths, line numbers, canonical owner and impact if needed.
- Pause the disputed behavior until human review. Continue independent work that respects the recorded constraints.

## Implementation constraints

Follow the [constitution](docs/governance/constitution.md) and the applicable [engineering standards](docs/standards/README.md), including [coding](docs/standards/coding.md), [security](docs/standards/security.md) and [UI](docs/standards/ui.md).

- Keep [shared](packages/shared/) pure TypeScript. Exclude browser globals, Chrome, Next.js, React and other workspace imports. Keep shared and [UI](packages/ui/) free of external runtime dependencies.
- [Learning UI](packages/learning-ui/) may import shared and UI. Packages must never import application code. [Web](apps/web/) and [Extension](apps/ext/) may use all three packages and must never import each other.
- [Web API routes](apps/web/src/app/api/) must declare `export const runtime = "nodejs"` and delegate to `apps/web/src/features/**/server.ts`. Keep [Extension source](apps/ext/src/) in TypeScript (`.ts` or `.tsx`).
- In the [YouTube overlay](apps/ext/src/content/youtube/index.ts), keep `.caption` at `shadow.children[1]` with exactly two children, `.original` and `.translation`.
- In [VocabularyMarkup](apps/ext/src/ui/sidepanel/VocabularyMarkup.tsx), keep `.rail-close` inside `<aside class="side-rail top-nav">` immediately after `</main>`.
- Use `userClient(request)` with JWT verification and owner-scoped RLS (`(select auth.uid()) = user_id`) or security-definer RPCs that explicitly verify `auth.uid()`. Keep `SUPABASE_SERVICE_ROLE_KEY` out of both apps and keep secrets out of bundles, archives and documentation.
- Preserve [extension packaging checks](apps/ext/scripts/package-extension.ts) and the [YouTube caption sourcing rules](docs/architecture/decisions/ADR-005-user-supplied-youtube-captions.md). Never add unauthorized scraping endpoints.

## Synchronize documentation

Update the owning documents in the same change. Link to the source wherever a value already has an owner.

| Change                                 | Required updates                                                                                                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP endpoint                          | [OpenAPI](docs/contracts/openapi.yaml) and owning [spec](docs/features/)                                                                                                                                                                    |
| Chrome runtime message                 | [Message schema](docs/contracts/extension-messages.schema.json) and [contract catalog](docs/contracts/README.md)                                                                                                                            |
| Preference                             | `ALLOWED_PREFERENCE_KEYS` in [shared preferences](packages/shared/src/preferences/index.ts), [schema](docs/contracts/preferences.schema.json) and [preferences spec](docs/features/FEAT-007-user-preferences-and-learning-overview/spec.md) |
| Database table, column, trigger or RPC | New timestamped [migration](supabase/migrations/), [database types](apps/web/src/types/database.ts) and [data model](docs/architecture/data-model.md). Never edit or delete applied migrations without explicit instructions.               |
| Requirement or test                    | [Requirements](docs/product/requirements.md), owning [spec](docs/features/) and [traceability](docs/operations/traceability.md)                                                                                                             |

Record implementation status, known gaps and open questions in the owning spec. Keep verification evidence in the traceability matrix. Add governance documents through [linked Markdown and frontmatter](docs/standards/documentation.md#documentation-metadata).

## Before completion

Verify the linked requirements, business rules and acceptance criteria against the [Definition of Done](docs/governance/ai-workflow.md#4-definition-of-done-dod). Cover changed behavior with automated tests, including [workspace boundaries](apps/ext/tests/workspace-boundaries.test.ts) and [source architecture](apps/ext/tests/src-architecture.test.ts). Never delete tests or documentation to make a check pass.

```sh
bun run check:docs
bun run typecheck
bun run test
```

For SQL migration or RPC changes, also run [learning_center.sql](supabase/tests/learning_center.sql) against local PostgreSQL. See the [testing standard](docs/standards/testing.md) and [runbook](docs/operations/runbook.md).
