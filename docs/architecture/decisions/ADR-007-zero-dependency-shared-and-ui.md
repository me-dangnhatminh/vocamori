---
id: ADR-007
title: Zero External Runtime Dependencies in @vocamori/shared and @vocamori/ui
type: adr
status: verified
owner: ui-system
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - ADR-001
related_docs:
  - DOC-STD-001
---

# ADR-007: Zero External Runtime Dependencies in `@vocamori/shared` and `@vocamori/ui`

## 1. Decision Classification

- **Decision Origin**: `explicitly-documented` (`packages/shared/README.md`, `packages/ui/README.md`)
- **Status**: `verified`
- **Date Recorded**: 2026-10-27

## 2. Context & Problem Statement

Chrome Extension Content Scripts (`web.content.ts`, `youtube.content.ts`) and Popup/Side Panel bundles are injected into third-party web pages or loaded on every browser interaction. Heavy third-party runtime libraries (e.g., CSS-in-JS runtimes, external state managers, or NLP libraries) would bloat extension bundles, risk CSP/style collisions on host pages, and complicate Node.js unit testing.

## 3. Decision

1. `@vocamori/shared` (`packages/shared/package.json`) has **zero `"dependencies"`** and **zero `"peerDependencies"`**. All linguistics (`deriveLemmaCandidates`, `segmentCaptionTokens` via native `Intl.Segmenter`), token diffing (Levenshtein + DP), SM-2 scheduling, and schema validation are implemented in pure TypeScript.
2. `@vocamori/ui` (`packages/ui/package.json`) has **zero `"dependencies"`** and only `"react"` / `"react-dom"` (`^19.0.0`) as `"peerDependencies"`. All styling uses native CSS Custom Properties (`tokens.css`) and `.lg-*` prefixed classes (`components.css`).

## 4. Rationale

- **Observed Evidence**: `packages/shared/README.md` (_"Zero runtime dependencies (không phụ thuộc thư viện ngoài)"_) and `packages/ui/README.md` (_"Zero External Runtime Dependencies: Không cài thêm thư viện nặng (như Emotion, Styled-Components, hay UI framework cồng kềnh) để giữ bundle size tối ưu cho cả Web và Extension"_).

## 5. Consequences

- **Positive**: Fast `esbuild` compilation in tests (`shared.test.ts`, `ui.test.ts`), minimal extension bundle size, and zero CSS collisions via `.lg-*` prefix and Shadow DOM `:host { all: initial }`.
- **Trade-offs**: UI hooks (`use-controllable-state`, `use-escape-key`, `use-outside-click`, `use-theme`) and morphological rules (`deriveLemmaCandidates`) are maintained in-house.

## 6. Verification & Implementation References

- **Source Files**: `packages/shared/package.json`, `packages/ui/package.json`
- **Automated Tests**: `packages/shared/tests/shared.test.ts:31`, `packages/ui/tests/ui.test.ts:33`
