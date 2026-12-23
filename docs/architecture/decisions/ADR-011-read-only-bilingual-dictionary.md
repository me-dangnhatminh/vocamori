---
id: ADR-011
title: Read-only SQLite snapshots for English–Vietnamese lookup
type: adr
status: draft
owner: backend
version: 1.0.0
last_reviewed: 2026-12-23
implementation_state: partial
evidence_level: proposed
depends_on:
  - FEAT-002
  - ADR-001
  - ADR-002
  - ADR-004
related_docs:
  - DOC-ARCH-001
  - DOC-CONTRACT-001
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
---

# ADR-011 — Read-only SQLite snapshots for English–Vietnamese lookup

## 1. Decision classification

This draft recommends **bundling two read-only SQLite files with the Web dictionary Function** for the next implementation stage. The [opt-in probe](../../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#sqlite-probe) exists today. The full dataset and production rollout remain subject to review.

## 2. Context

The [proposed extension to REQ-006](../../product/requirements.md#translation-and-lookup) should return a bilingual sense on a dictionary hit without sending the word to a translation engine. A new Function instance must be able to answer with empty memory. Existing clients still need English definitions and proxied audio through the [word-only contract](../../contracts/README.md#bilingual-dictionary-proposal).

## 3. Proposed decision

- **Build one versioned package.** Generate `en-vi.db` and `vi-en.db` offline from sources cleared for redistribution. Finish writes and close the databases in DELETE journal mode. Include a single `manifest.json` and `NOTICE.txt`. Reject missing files, checksum or size mismatches, inconsistent schema, direction, version or counts, and unreadable blocks before deployment.
- **Keep binary snapshots in GitHub Releases.** Publish the four verified files as immutable **GitHub Release assets** (for example under tag `dictionary-v2.0.0`, with `--latest=false` so app releases keep the latest badge; overridable to another repo via `DICTIONARY_RELEASE_REPO`) rather than committing binaries to application or orphan branches.
- **Pin the release.** The [source pin](../../../scripts/dictionary-mode.ts) binds a version, schema, release tag and byte counts and SHA-256 digests of all four files. [Prebuild](../../../apps/web/scripts/dictionary-release.ts) resolves the repository from `DICTIONARY_RELEASE_REPO` or [project.json](../../../infra/vercel/project.json), downloads those exact GitHub Release assets into `apps/web/data/dictionary/` (restricting redirects to official GitHub asset hosts without forwarding credentials) and stops on any discrepancy. Keep a missing pin fatal when release mode is requested.
- **Read on the server.** Map each validated language pair to a fixed filename under `apps/web/data/dictionary/`. Trace these files only for `/api/dictionary`. Open each direction lazily with `node:sqlite` in read-only mode. Requests must never create files, run migrations or download a snapshot. A bounded in-memory cache of decoded blocks may be discarded at any time. Scope it by dataset version and direction.
- **Isolate failures.** A missing key confirms a SQLite miss and permits translation fallback under the proposal. An unreadable database or invalid block leaves that direction unresolved. Keep the healthy direction available and apply the [bilingual fallback and partial-result rules](../../contracts/README.md#bilingual-dictionary-proposal) when implementing provider support. The probe runs with providers disabled for bilingual requests.
- **Release code and data together.** A data change requires a new deployment. To roll back, restore the previous code and snapshot together, invalidate stale results and verify both the version and a changed sense. Keep saved vocabulary, review schedules and pending sync operations intact.

## 4. Rationale and alternatives

**Observed on protected Preview.** Two Node.js 26.x deployments in Singapore served all 84 bilingual lookups and three legacy requests correctly. Switching between immutable deployment URLs restored the original meaning of `light` while `phát triển` stayed correct. A separate diagnostic build isolated three file failures to one direction. See the [measurements and test scope](../../operations/traceability.md#dictionary-preview-verification).

**Why bundle the files?** Each instance starts with a known snapshot and can read it without a network fetch. A separately hosted file would allow independent updates but would add a remote dependency and require coordination between code and dataset versions.

A writable Supabase cache would require trusted ingestion and a policy for shared writes. Preserve [lexical identity and learner data ownership](ADR-002-ontolex-lemon-lexical-schema.md) and the restrictions in [CONFLICT-005](../../governance/conflicts.md#conflict-005-ontolex-lemon-sense--pronunciation-tables-provisioned-in-sql-but-unused-by-dictionary-api) and [CONFLICT-016](../../governance/conflicts.md#conflict-016-shared-dictionary-cache-write-trust). Shipping the files to clients would increase download size and require browser-side database updates. Keep bilingual SQLite files out of public assets and Extension archives.

## 5. Consequences and release conditions

The probe reads one gzip block containing one entry per direction. Its warm requests reuse a decoded sense. HTTP timings include transport and deployment protection, so they cannot establish indexed lookup performance. Synchronous reads, decompression and integrity checks may delay concurrent requests on a larger dataset.

Before production, repeat the Preview matrix with a reproducible release snapshot and verify attribution, coverage, cold starts, memory, cost and rollback. The proposed storage targets are **at most 50,000,000 bytes** across all server SQLite files (well within Vercel's 250 MB unzipped Function budget, distributed via GitHub Releases) and **P95 below 10 ms per direction** after initialization, including block reads, decompression and decoding. Measure these separately from HTTP latency. If the package misses either target, retain the existing lookup flow and revisit the storage choice before rollout.

## 6. Verification and implementation references

[FEAT-002](../../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#bilingual-dictionary-proposal) owns `AC-002-20` through `AC-002-28`. The [fixture tests](../../../apps/web/scripts/dictionary-fixtures.test.ts) exercise the [SQLite probe reader](../../../packages/dictionary/src/probe-storage.ts). The [trace check](../../../apps/web/scripts/check-dictionary-trace.ts) verifies route packaging. The [release tests](../../../apps/web/scripts/dictionary-release.test.ts) cover GitHub Release asset downloads, output auditing, and synthetic schema/importer checks. The [verification history](../../operations/traceability.md#verification-history) records the remaining client and release checks.
