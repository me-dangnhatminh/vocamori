---
id: DOC-STD-001
title: Lingora Coding & Design System Standards
type: standard
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - ADR-001
  - ADR-007
  - DOC-STD-002
---

# `docs/standards/coding.md` — Coding & Design System Standards

This document captures the coding conventions, TypeScript compiler rules, module boundaries, and design system practices observed in the Lingora repository.

---

## 1. TypeScript & Compiler Configuration (`Observed`)

Defined in `tsconfig.base.json`, `apps/web/tsconfig.json`, and `apps/ext/tsconfig.json`:

Use `.ts` for modules and tooling scripts without JSX. Files with JSX use `.tsx`, and TypeScript declaration files use `.d.ts`.

1. **Strict Mode**: `"strict": true` is enabled across the entire monorepo (`tsconfig.base.json`).
2. **Module Resolution**: `"module": "ESNext"`, `"moduleResolution": "Bundler"`, `"target": "ES2017"`, `"allowImportingTsExtensions": true`.
3. **Pure TypeScript in Extension**: `apps/ext/tsconfig.json` does **not** set `allowJs`. All files under `apps/ext/src/**` MUST use `.ts` or `.tsx` extensions; `.js` files in `apps/ext/src/` are rejected by `apps/ext/tests/src-architecture.test.ts:69`.
4. **Workspace Path Aliases (`tsconfig.base.json`)**:
   - `@lingora/shared` → `./packages/shared/src/index.ts`
   - `@lingora/shared/*` → `./packages/shared/src/*` (`./types`, `./constants`, `./utils`, `./vocabulary`, `./srs`, `./linguistics`, `./practice`, `./preferences`)
   - `@lingora/ui` → `./packages/ui/src/index.ts`
   - `@lingora/ui/tokens` → `./packages/ui/src/tokens/index.ts`
   - `@lingora/ui/tokens.css` → `./packages/ui/src/styles/tokens.css`
   - `@lingora/ui/styles.css` → `./packages/ui/src/styles/index.css`
   - `@lingora/ui/assets/*` → `./packages/ui/src/assets/*`

---

## 2. Package & Application Boundary Rules (`Observed`)

Enforced by `apps/ext/tests/workspace-boundaries.test.ts` and `apps/ext/tests/src-architecture.test.ts`:

1. **`@lingora/shared` Isomorphism**:
   - Must contain **zero** references to `chrome`, `next`, `react`, `react-dom`, `window`, `document`, `localStorage`, or `@lingora/*`.
   - Use pure functions with injectable defaults (e.g., `now = Date.now()`, `random = Math.random` in `packages/shared/src/srs/index.ts`) for deterministic unit testing.
2. **Next.js Route Handler Delegation**:
   - Every `apps/web/src/app/api/**/route.ts` file must remain a thin adapter that:
     - Declares `export const runtime = "nodejs";`
     - Applies `rateLimitResponse(...)` when applicable (`auth/session`, `translate`, `dictionary`)
     - Delegates to `handle*Request` in `apps/web/src/features/**/server.ts`.
   - Dynamic route parameters in Next.js 15 (`[id]/route.ts`) are asynchronous (`context: { params: Promise<{ id: string }> }`) and must be awaited (`src-architecture.test.ts:43`).
3. **Extension Entrypoint & UI Conventions**:
   - `apps/ext/entrypoints/**` contains only WXT entrypoint wiring (`defineBackground`, `defineContentScript`, `createRoot`).
   - All Lucide SVG icons used in the extension must live in `apps/ext/src/ui/icons.ts` (never as a separate `public/icons.js` script tag; verified by `src-architecture.test.ts:69`).
   - Do **not** alter the child index of `.caption` (`box`) inside the YouTube content script Shadow DOM (`apps/ext/src/content/youtube/index.ts:48`): `box` MUST remain `shadow.children[1]` with two children (`.original`, `.translation`).
   - Do **not** move `.rail-close` outside `<aside class="side-rail top-nav">` in `apps/ext/src/ui/sidepanel/VocabularyMarkup.tsx` (`sidepanel-layout.test.ts`).

---

## 3. Text Normalization & Input Hygiene (`Observed`)

1. **Unicode NFC Normalization**:
   - Always normalize user-facing strings (`word`, `lemma`, `deck`, `sourceText`, `translatedText`, preference strings) using `.trim().normalize("NFC")` (or `normalizeText()` from `@lingora/shared/utils`).
   - SQL functions mirror this with `btrim(normalize(..., NFC))`.
2. **Safe Error Extraction**:
   - Use `errorMessage(error, fallback)` from `@lingora/shared/utils` (`packages/shared/src/utils/index.ts:13`) rather than unsafe `error.message` casts on `unknown` catch variables.
3. **Type Guards**:
   - Validate untrusted JSON payloads with `isRecord(value)` (`packages/shared/src/utils/index.ts:8`) before property access.

---

## 4. Design System & Styling Standards (`@lingora/ui`) (`Observed`)

Documented in `packages/ui/README.md` and tested in `packages/ui/tests/ui.test.ts`:

1. **Design Tokens Single Source of Truth**:
   - Both `apps/web/src/app/layout.tsx` and `apps/ext/entrypoints/*/main.tsx` (plus `web.content.ts`) import `@lingora/ui/tokens.css`.
   - Never hardcode raw hex values in component stylesheets when a semantic CSS variable (`var(--color-bg-surface)`, `var(--color-text-primary)`, `var(--color-action-primary)`, `var(--space-4)`, `var(--radius-lg)`) exists in `packages/ui/src/styles/tokens.css`.
2. **`.lg-` Class Prefix in `@lingora/ui`**:
   - All shared UI component classes in `packages/ui/src/styles/components.css` use the `.lg-` prefix (`.lg-btn`, `.lg-card`, `.lg-dialog`, etc.) to prevent class name collisions.
3. **Accessibility (A11y) Defaults**:
   - Shared UI components use `React.forwardRef`, semantic ARIA attributes (`role="dialog"`, `aria-modal`, `aria-expanded`, `aria-selected`, `aria-current="page"`, `role="status"`, `role="alert"`), Escape key dismissal (`useEscapeKey`), and visible focus rings (`--color-focus-ring`).

## Documentation metadata

Use the [feature templates](../features/_templates/) or the [ADR template](../architecture/decisions/ADR-000-template.md) as examples. Every Markdown document under `docs/` and the root [agent instructions](../../AGENTS.md) carries YAML frontmatter.

- Supply a stable, unique `id`, a descriptive `title`, `type`, accountable `owner`, `version` and `last_reviewed` date (`YYYY-MM-DD`).
- Record document approval in `status`, delivery in `implementation_state` and the basis for claims in `evidence_level`. Keep gaps and open questions in the owning feature spec.
- Use document IDs in the `depends_on` and `related_docs` lists. Use `[]` for an empty list. The [validator](../../scripts/docs/validate-docs.ts) builds the ID registry directly from these fields.
- Make each document reachable from the [documentation hub](../README.md) through relative links. Directory links cover their contents, including new [features](../features/) and [decisions](../architecture/decisions/). Link to the [canonical owner](../governance/constitution.md#canonical-sources) for information that changes independently.
- Run `bun run check:docs` from the repository root to check metadata, references, links and Markdown heading anchors.

Use `DOC-*` for governance and reference material, `FEAT-*`, `PLAN-*` and `TASKS-*` for feature work and `ADR-*` for decisions. [Requirements](../product/requirements.md) own `REQ-*` and `BR-*`, feature specs own `AC-*`, and the [conflict register](../governance/conflicts.md) owns `CONFLICT-*`.

### Lifecycle status

- **`draft`**: Initial or bootstrap documentation awaiting formal human sign-off. All retrospective specs and governance docs generated during bootstrap default to `draft` unless backed by executable test/migration verification (`verified`).
- **`in-review`**: Under active review by human maintainers.
- **`approved`**: Explicitly approved by project maintainers as binding product/engineering policy.
- **`implemented`**: Code implementation for a planned spec is complete, awaiting final verification.
- **`verified`**: Backed by both implementation and automated test assertions in the repository.
- **`superseded`**: Replaced by a newer document or ADR (must note superseding ID).

### Implementation state

- **`existing`**: Fully implemented in current repository code.
- **`partial`**: Core functionality exists, but specific sub-features or edge cases remain incomplete (see **Known Gaps** in the owning spec).
- **`planned`**: Specified for future development; not yet implemented.
- **`unknown`**: Insufficient repository evidence to confirm implementation status.

### Evidence level

- **`observed`**: Directly verified from source code, SQL migrations, configuration, or automated tests.
- **`inferred`**: Reasonably derived from code structure or naming, but not explicitly stated in existing docs or tests.
- **`proposed`**: Recommended governance rule, workflow, or future improvement introduced during documentation bootstrap.
