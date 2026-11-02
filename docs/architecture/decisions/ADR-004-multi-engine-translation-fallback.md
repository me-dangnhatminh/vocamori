---
id: ADR-004
title: Multi-Provider Translation Fallback & Server Key Protection
type: adr
status: verified
owner: backend
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-ARCH-001
related_docs:
  - FEAT-002
  - DOC-STD-003
---

# ADR-004: Multi-Provider Translation Fallback & Server Key Protection

## 1. Decision Classification
- **Decision Origin**: `explicitly-documented` (documented in `README.md`, `PopupMarkup.tsx`, and tested in `learning-center-api.test.cjs` & `extension.test.cjs`)
- **Status**: `verified`
- **Date Recorded**: 2026-10-27

## 2. Context & Problem Statement
Free machine translation endpoints (Google GTX, MyMemory, LibreTranslate/Lingva public mirrors, Microsoft Edge `dict-chrome-ex`) are subject to rate limits, byte-length limits (MyMemory 500-byte limit), or regional downtime, while LLM translation (`siliconflow`) requires an API key (`SILICONFLOW_API_KEY`) that must be protected from anonymous abuse.

## 3. Decision
1. Support 5 normalized translation engines (`google`, `siliconflow`, `mymemory`, `libretranslate`, `microsoft`) configured independently for web text (`translationEngine`) and subtitles (`captionEngine`).
2. In `POST /api/translate` (`apps/web/src/features/translation/server.ts`), try the user's preferred engine first, then automatically fall back across `["google", "mymemory", "libretranslate", "microsoft"]` with per-provider timeouts (`6000ms`–`8000ms`).
3. Split MyMemory inputs into sentence-aware chunks `<= 460` UTF-8 bytes (up to 5 chunks).
4. Gate server-side `process.env.SILICONFLOW_API_KEY` usage behind `userClient(request)` verification so anonymous callers cannot consume the server LLM key (`BR-AUTH-002`).
5. In the Chrome Extension (`apps/extension/src/features/translation/background.ts`), if the Next.js API is unreachable (`TypeError`), fall back to direct browser-to-provider requests (`directFallbackTranslate`) and cache YouTube caption translations in memory (`CACHE_TTL_MS = 5 minutes`, max 300 entries).

## 4. Rationale
- **Observed Evidence**: `apps/web/src/features/translation/server.ts:276` (*"Free providers remain available"*) and `apps/extension/tests/learning-center-api.test.cjs:23` (*"anonymous translation cannot consume the server SiliconFlow key"*).

## 5. Consequences
- **Positive**: High translation availability without requiring users to supply paid API keys; server LLM key is protected from unauthenticated scraping.
- **Trade-offs**: Translation quality and latency vary if the primary provider fails over to a secondary free provider (`fallback: true` is returned in the response payload).

## 6. Verification & Implementation References
- **Source Files**: `apps/web/src/features/translation/server.ts`, `apps/extension/src/features/translation/background.ts`, `packages/shared/src/constants/index.ts`
- **Automated Tests**: `apps/extension/tests/learning-center-api.test.cjs`, `apps/extension/tests/extension.test.cjs`
