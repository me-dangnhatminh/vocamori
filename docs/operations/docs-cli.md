---
id: DOC-TOOLS-001
title: Docs CLI for VocaMori
description: Find VocaMori requirements, contracts, code references, and test evidence from the workspace.
type: runbook
status: draft
owner: ai-governance
version: 1.0.0
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - ADR-008
related_docs:
  - DOC-AGENTS-001
  - DOC-WORKFLOW-001
  - DOC-TRACE-001
---

# Docs CLI for VocaMori

Use the CLI to locate the sources governing a change and to find the code, contracts, conflicts, and tests cited by those sources. Run commands from the workspace root.

| Command                                                   | What it reports                                                                                |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `bun run docs doctor`                                     | Documentation hub and GitNexus availability and freshness                                      |
| `bun run docs validate`                                   | Structure, metadata, links, references, HTTP operations and existing contract checks           |
| `bun run docs context REQ-021 --with-code`                | Feature context, related sources and available GitNexus context for OpenAPI operation IDs      |
| `bun run docs search "offline preferences"`               | Ranked matches by ID or terms with source locations. Use `--type` to restrict the entity kind. |
| `bun run docs impact --symbol sanitizePreferenceSettings` | Related source paths and documents to review. Pass paths directly for a documentation lookup.  |
| `bun run docs changes --staged`                           | Staged paths, related documents and optional GitNexus change summary                           |
| `bun run docs trace AC-007-07`                            | Direct citations and candidate evidence when an acceptance criterion lacks an explicit mapping |
| `bun run docs conflicts --open --feature FEAT-007`        | Open conflicts associated with the selected feature                                            |

Use `--format json` for machine-readable reports or `--format markdown` for a Markdown report. JSON reports contain `schemaVersion`, `command`, `status`, and `data`. Exit codes are 0 for success, 1 for validation findings, 2 for invalid usage and 3 for a repository or required provider failure. Use `bun run docs --help` to see supported options.

## Read the evidence

Follow file and line references to the [canonical sources](../governance/constitution.md#canonical-sources). `trace` reports citations and candidate evidence. Check assertions and run the relevant tests before reporting verification. Review suggested documents against the synchronization rules in [AGENTS.md](../../AGENTS.md). Open conflicts require a scope review under the [conflict register](../governance/conflicts.md).

By default, `changes` compares the current workspace to `HEAD` and includes untracked, non-ignored files. With `--base <ref>`, the comparison starts from that commit. With `--staged`, the file list comes from the Git index. Documentation lookups use the current workspace in all three modes. The GitNexus change summary covers tracked diffs.

## GitNexus

The CLI uses the pinned workspace CLI described in [ADR-008](../architecture/decisions/ADR-008-gitnexus-development-tool.md). The default `--gitnexus auto` mode uses a current index for code queries. With a missing or stale index, the CLI reports its status and uses documentation references, Git and repository search as applicable. Search matches identify locations for review. `--gitnexus off` skips GitNexus and `--gitnexus required` makes an unavailable requested provider fail the command.

Refresh the code index explicitly when needed.

```sh
bun run gitnexus analyze --index-only
```

## Known Gaps

- Code enrichment in `context` starts from documented OpenAPI operation IDs. Impact can also start from a named symbol. Use `impact --symbol <name> --file <path>` to resolve common names when possible.
- GitNexus change summaries are displayed as provider text. The changed file list and documentation suggestions have structured fields.
- The validator parses the extension message schema as JSON. Runtime message parity and test assertion coverage need independent verification.

## Open Questions

- Compare candidate references with future explicit file and symbol references before extending the documentation format.

See the [traceability matrix](traceability.md#documentation-tooling) for verification evidence.
