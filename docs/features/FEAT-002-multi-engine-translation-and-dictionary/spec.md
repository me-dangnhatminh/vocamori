---
id: FEAT-002
title: Multi-Engine Translation, Dictionary Lookup & Text Analysis
type: feature-spec
status: draft
owner: backend
version: 1.0.1
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - ADR-004
  - ADR-007
related_docs:
  - DOC-CONTRACT-001
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
---

# FEAT-002: Multi-Engine Translation, Dictionary Lookup & Text Analysis

Google and MyMemory request shaping and response parsing are shared. MyMemory chunks preserve Unicode code points and obey the provider byte limit. Web retains its total request budget, chunk cap, server credentials and fallback order. The Extension retains direct fallback and its caption cache. Dictionary payload and pronunciation rules are shared. Web retains the audio proxy, and each runtime owns requests and playback.

## 1. Metadata

- **Feature ID**: `FEAT-002`
- **Status**: `draft` (retrospective specification of verified implementation)
- **Implementation State**: `existing`
- **Evidence Level**: `observed`
- **Owner**: `backend` / `shared-domain` / `extension`

## 2. Feature Overview

Provides multi-provider neural and LLM text translation (`POST /api/translate`), English dictionary lookup with morphological stem fallback and proxied pronunciation audio (`POST /api/dictionary`, `GET /api/dictionary/audio`), deterministic CEFR & morphological text analysis (`analyzeSourceText`), and browser-direct fallback in the Chrome Extension when the Next.js server is unreachable.

## 3. Goal

Ensure fast, resilient translation and word lookup without requiring end users to configure paid API keys. The interface focuses on English and Vietnamese. The translation service accepts the [supported language catalog](../../product/requirements.md#product-constraints) and supports context-aware LLM translation (`siliconflow`) when authenticated.

## 4. Actors and Permissions

- **Anonymous Caller**: Can call `POST /api/translate` (120 req/min/IP), `POST /api/dictionary` (120 req/min/IP), and `GET /api/dictionary/audio` using free providers (`google`, `mymemory`, `libretranslate`, `microsoft`), or supplying their own `apiKey` for `siliconflow`. Cannot use the server's `process.env.SILICONFLOW_API_KEY` (`BR-AUTH-002`).
- **Authenticated Caller**: Same capabilities as Anonymous, plus automatic access to the server's `process.env.SILICONFLOW_API_KEY` when `engine === "siliconflow"` or `compare === true`.

## 5. Scope

- Translation engine catalog and normalization (`packages/shared/src/constants/index.ts`).
- English lemmatization (`deriveLemmaCandidates`, `lemmatizeEnglishWord`), CJK segmentation (`segmentCaptionTokens`), and source text analysis (`analyzeSourceText`) in `packages/shared/src/linguistics/index.ts`.
- Next.js translation handler (`apps/web/src/features/translation/server.ts`) and dictionary/audio handlers (`apps/web/src/features/dictionary/server.ts`).
- Extension translation and dictionary background services (`apps/ext/src/features/translation/background.ts`, `apps/ext/src/features/dictionary/background.ts`).

## 6. Out of Scope

- Non-English monolingual dictionary definitions (`fetchDictionaryEntry` is invoked only when `singleWord && sourceLanguage === "en"` in `apps/ext/src/features/translation/background.ts:249`).
- Writing fetched Free Dictionary API entries into the PostgreSQL `senses` / `sense_glosses` / `pronunciations` tables (see [`CONFLICT-005`](../../governance/conflicts.md#conflict-005-ontolex-lemon-sense--pronunciation-tables-provisioned-in-sql-but-unused-by-dictionary-api)).

## 7. Preconditions

- Outbound HTTPS connectivity from the Next.js server (or user's browser for direct fallback) to translation and dictionary providers.

## 8. Functional Requirements

- **`REQ-004`** uses the [supported languages and engines](../../product/requirements.md#product-constraints). The translation request selects an engine for fallback or enables `compare: true` for comparison.
- **`REQ-005`**: Fall back to direct provider requests in the Extension (`directFallbackTranslate`, `fetchDirectDictionaryApi`) when a network failure or confirmed Vercel authentication wall prevents reaching the Next.js API.
- **`REQ-006`**: Look up single English words (`POST /api/dictionary`) across candidate lemmas (`deriveLemmaCandidates`) and proxy pronunciation audio (`GET /api/dictionary/audio`).
- **`REQ-007`**: Attach `analyzeSourceText(text)` summary (`wordCount`, `sentenceCount`, `estimatedLevel`, `keyTerms`, `grammarPatterns`) to translation responses.

## 9. Business Rules

- **`BR-AUTH-002`**: Server `SILICONFLOW_API_KEY` is used only when `request.headers.has("authorization")` and `await userClient(request)` succeeds (`apps/web/src/features/translation/server.ts:276`).
- **`BR-DICT-001`**: `/api/dictionary/audio` only proxies credential-free, default-port `https:` URLs on `api.dictionaryapi.dev` or `ssl.gstatic.com`; at most one redirect is followed after the same validation. Audio must have an audio MIME type and fit within 5 MiB. Responses carry attachment and nosniff headers.
- **Text Length & Pattern Constraints**:
  - `POST /api/translate`: `text` must be `1..2000` NFC-trimmed chars (`translation/server.ts:5`).
  - SiliconFlow caption translation may include adjacent text around a timed cue, capped at 400 characters. The cache distinguishes contexts. Other engines receive only the cue.
  - Extension `translate-caption`: `source` must be `1..2000` chars (`translation/background.ts:323`); cached in memory for 5 minutes (max 300 entries).
  - Extension `translate-selection`: `text` must be `1..2000` chars (`translation/background.ts:281`; see [`CONFLICT-002`](../../governance/conflicts.md#conflict-002-translation-character-limit-mismatch-1000-in-extension-selection-vs-2000-in-api--shared-catalog)).
  - `POST /api/dictionary`: `word` must match `/^\p{L}[\p{L}\p{M}'’\-]*$/u` and be `1..100` chars (`dictionary/server.ts:3, 18`).

## 10. Main Flows

1. **Translation Request Flow (`POST /api/translate`)**:
   - Validates `text` (`1..2000` chars), `sourceLanguage`, and `targetLanguage`.
   - Computes `analysis = analyzeSourceText(text)`.
   - If `sourceLanguage === targetLanguage`, returns immediately with `{ translation: text, engine: "identity", fallback: false, analysis }`.
   - If `compare === true`, runs `["google", "mymemory", "libretranslate", ...(apiKey ? ["siliconflow"] : [])]` in parallel via `Promise.allSettled` and returns `comparisons` with per-engine latency.
   - Otherwise iterates through `buildProviderOrder(engine)` (`[preferredEngine, ...["google", "mymemory", "libretranslate", "microsoft"]]`), returning the first successful translation with `fallback: provider !== engine`.
2. **Dictionary Lookup Flow (`POST /api/dictionary`)**:
   - Generates candidate base forms via `deriveLemmaCandidates(word)` (e.g., `"stories"` → `["stories", "story"]`).
   - Queries `https://api.dictionaryapi.dev/api/v2/entries/en/{candidate}` sequentially until an entry is found.
   - On provider failure, try Google English definitions for the original word only. Confirmed misses do not trigger secondary lookup. Both the worker and server use [shared parsing](../../../packages/shared/src/linguistics/dictionary.ts).
   - Rewrites each `phonetics[].audio` URL to `/api/dictionary/audio?url=<encoded>` and returns `{ entry: { ...value, surfaceWord: word, lemma } }`.

## 11. Alternative Flows

- **MyMemory Byte-Limit Chunking (`translation/server.ts:72-122`)**: When text exceeds 460 UTF-8 bytes, `splitTextByByteLimit` splits by sentence boundaries (or word boundaries for long sentences) into up to 5 chunks and translates each chunk via `api.mymemory.translated.net/get`.
- **Extension Direct Browser Fallback (`translation/background.ts`)**: When `apiRequest("/api/translate")` throws a network `TypeError` or the Preview returns a verified Vercel authentication challenge, the extension attempts `directFallbackTranslate` directly against Google GTX, MyMemory, or Lingva before surfacing a connection error. When Microsoft is selected and the Web API is unreachable, direct fallback reports the actual engine that responds. Direct MyMemory requests split the complete text into chunks of at most 460 UTF-8 bytes, including long unspaced text, instead of silently dropping the remainder.

## 12. Edge Cases

- **Dictionary Unavailable During Word Lookup (`translation/background.ts:248-265`)**: `lookupWord` and `translateSelection` run translation and dictionary lookup via `Promise.allSettled`. If the dictionary fails but translation succeeds, the response still succeeds with `dictionaryUnavailable: true`.
- **Audio Host Validation in Extension (`dictionary/background.ts:119`)**: `safePronunciationAudio` accepts `https:` URLs from `new URL(API_BASE_URL).hostname`, `api.dictionaryapi.dev`, and `ssl.gstatic.com`, upgrading protocol-relative `//` URLs to `https:`.
- Server dictionary requests share a six-second budget. Primary lookups use at most 3.8 seconds, leaving time for fallback. The worker uses eight seconds including transport. Audio lookup is also limited to 120 requests per minute per client.

## 13. Error Handling

- `400 Bad Request`: `"Invalid JSON"`, `"Invalid request"`, `"Invalid text or language"`, `"Invalid word"`, `"Invalid audio URL"`.
- `429 Too Many Requests`: Rate limit exceeded (`120 req/min` per IP on translation, dictionary lookup and dictionary audio); `Retry-After` gives the wait in seconds. Limits are per instance when Redis is not configured.
- `502 Bad Gateway`: audio provider returned a non-audio or oversized body, or a redirect without a location.
- `503 Service Unavailable`: `"Translation unavailable"`, `"Dictionary unavailable"`, `"Audio unavailable"`, or `"Rate limit service unavailable"` when a configured Redis store is unavailable in production.

## 14. Acceptance Criteria

- **`AC-002-01` (`observed`)**: **Given** an unauthenticated request to `POST /api/translate` with `engine: "siliconflow"` and no client `apiKey`, **When** `handleTranslationRequest` runs on a server with `SILICONFLOW_API_KEY` set, **Then** it refuses to attach the server key and falls back to the first working free provider (`fallback: true`).
- **`AC-002-02` (`observed`)**: **Given** an authenticated request (valid Bearer token) to `POST /api/translate` with `engine: "siliconflow"`, **When** `userClient(request)` verifies the user, **Then** `handleTranslationRequest` uses `process.env.SILICONFLOW_API_KEY` and returns `engine: "siliconflow", fallback: false`.
- **`AC-002-03` (`observed`)**: **Given** an inflected English word such as `"running"` or `"stories"`, **When** `POST /api/dictionary` is called, **Then** `deriveLemmaCandidates` generates base stems (`"run"`, `"story"`), fetches the matching entry, and rewrites audio URLs to `/api/dictionary/audio?url=...`.
- **`AC-002-04` (`observed`)**: **Given** a request to `GET /api/dictionary/audio?url=https://evil.example/audio.mp3`, **When** `handleDictionaryAudioRequest` checks `ALLOWED_AUDIO_HOSTS`, **Then** it rejects the request with HTTP `400` `{ error: "Invalid audio URL" }`.

- **`AC-002-05` (`observed`)**: **Given** a translated sentence in the Extension selection card, **When** the learner copies it, **Then** a persistent status region reports success or clipboard failure, including when the clipboard API is unavailable.
- **`AC-002-06` (`observed`)**: **Given** an Extension selection translation, **When** normalized text contains 2,000 characters, **Then** background validation accepts it; text containing 2,001 characters is rejected.
- **`AC-002-07` (`observed`)**: **Given** dictionary audio, **When** a redirect targets a non-allowlisted URL or the body is non-audio or exceeds 5 MiB, **Then** the proxy rejects it without returning the content.
- **`AC-002-08` (`observed`)**: **Given** Redis is unconfigured and one IP makes 120 audio requests in an instance's 60-second window, **When** it receives another, **Then** the route returns HTTP `429` with `Retry-After` without contacting the audio provider.

- **`AC-002-09` (`observed`)** Web translation provider requests share a 12-second budget that covers response-body reads. A disconnected caller stops the fallback chain. After a failed comparison, only untried providers are considered for fallback.
- **`AC-002-10` (`observed`)** Dictionary lookup returns an empty entry after confirmed upstream misses. If an upstream failure prevented a definitive result, it returns HTTP 503.
- **`AC-002-11` (`observed`)** Popup navigation controls meet the WCAG AA 4.5:1 text contrast threshold in both themes. The dictionary attribution link is underlined.
- **`AC-002-12`** Given the Popup language controls or the landing caption example, when the learner opens a language list, the selectable options are English and Vietnamese. A saved Popup language outside this pair remains the current value until the learner chooses a replacement.
- **`AC-002-13`** Given a Popup lookup, the learner can listen and choose a save destination above the definitions. English playback prefers the configured accent when dictionary audio is available. Saved rows use the browser voice for the saved source language without making another lookup.

- **`AC-002-14`** Repeated selections share identical in-flight results. Successful, complete results without explicit keys or comparison remain eligible for reuse in worker memory for five minutes (100 entries), scoped by tab, hostname, account, text, context, language pair, engine and model. A newer selection supersedes older work, independently of hover. Site and owner changes invalidate work. Canceled calls must not start network fallbacks.
- **`AC-002-15`** A supported context-aware request can include up to 400 nearby characters for SiliconFlow or explicit comparison with credentials. Other provider requests send the selection alone. Missing context is preferable to unrelated text.
- **`AC-002-16`** For covered expressions such as “run a company”, distinguish the local sense, explanation and provider translation. A chosen meaning is used for a new Deck save. Quoted phrases and Japanese sentences retain the appropriate reading mode. Language detection is optional and never rewrites the configured pair.
- **`AC-002-17`** English single-word lookups with a translation and missing IPA, including local saved words, can display exact-spelling US readings from the [packaged lexicon](../../../apps/ext/public/dictionary/NOTICE.txt). On the first eligible miss, the worker reads the packaged UTF-8 text locally and shares the result across lookups. A failed read allows a later retry. The upstream checksum and license notice travel with the text. Keep provider results, definition errors and audio controls independent.

- **`AC-002-18`** Given a protected Preview, when Vercel challenges a lookup, use direct providers for translation and dictionary only. Retain the local account. Application denials and rate limits must not trigger this path.
- **`AC-002-19`** Given a failed primary dictionary, when a secondary source provides valid English definitions within the same budget, return them with the lemma. Confirmed primary misses stay empty and an unresolved outage stays unavailable.

## 15. Related API/Data Contracts

- OpenAPI: `POST /api/translate`, `POST /api/dictionary`, `GET /api/dictionary/audio` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- Extension Messages: `translate-selection`, `translate-caption`, `lookup-word` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@vocamori/shared` (`constants`, `linguistics`)
- `apps/web/src/lib/rate-limit.ts`

## 17. Implementation References

- `apps/ext/src/ui/popup/PopupLookupResult.tsx`
- `apps/ext/src/ui/popup/controller.ts`

- `packages/shared/src/constants/index.ts`
- `packages/shared/src/linguistics/index.ts`
- `apps/web/src/app/api/translate/route.ts`
- `apps/web/src/app/api/dictionary/route.ts`
- `apps/web/src/app/api/dictionary/audio/route.ts`
- `apps/web/src/features/translation/server.ts`
- `apps/web/src/features/dictionary/server.ts`
- `apps/ext/src/content/web/index.ts`
- `apps/ext/src/features/translation/background.ts`
- `apps/ext/src/features/dictionary/background.ts`

## 18. Test References

- `apps/ext/tests/popup-accessibility.test.ts`
- `apps/ext/tests/popup-saved-pronunciation.test.ts`

- [Chromium layout check](../../../scripts/testing/browser/test-audit-layout-browser.ts) verifies Popup navigation contrast and dictionary attribution underline.
- `packages/shared/tests/shared.test.ts` (Tests 2 & 5)
- `apps/ext/tests/learning-center-api.test.ts` (`"anonymous translation cannot consume the server SiliconFlow key"`, `"authenticated translation can use the server SiliconFlow key"`)
- `apps/ext/tests/learning-center-api.test.ts` (audio route's 120/121 request boundary and a simulated stalled upstream aborted after six seconds)
- `apps/ext/tests/extension.test.ts` (`"free translation engines can be configured separately for web text and captions"`, `"web lookup keeps available US and UK pronunciation variants"`, `"background falls back when the primary provider rate limits"`, `"background tries the selected free engine first"`)
- `apps/ext/tests/extension.test.ts` (`"manual selection mode shows a VocaMori button before opening the lookup card"`: clipboard success and failure)
- `apps/ext/tests/shared-linguistics.test.ts`

## 19. Known Gaps

Google definitions depend on provider availability and response format. The packaged IPA covers General American entries only. Multiple readings can occur for one spelling. No contextual pronunciation is inferred.

- [Translation](../../../apps/web/src/features/translation/server.ts) and [dictionary lookup](../../../apps/web/src/features/dictionary/server.ts) depend on upstream availability, throttling and response quality. See [rate limiting](../../standards/security.md) and the [production outage policy](../../governance/conflicts.md#conflict-018-rate-limit-store-outage-policy).

- `CONFLICT-005`: OntoLex-Lemon sense/pronunciation tables exist in Postgres but are not populated by `dictionary/server.ts`.

## 20. Open Questions

- Should `/api/dictionary` cache fetched English senses/pronunciations into `public.senses`, `public.sense_glosses`, and `public.pronunciations` in a future iteration?

## Extension workflow update

Quick Lookup keeps language swap, pronunciation, attribution, Deck selection and saving. Search and settings buttons open the corresponding workspace destination.

Quick Lookup previews the example saved with the word. The learner can correct both fields before saving. The draft survives Deck changes and failed saves and resets on a new lookup. Provider translations are suggestions and may differ from the example sense.

Quick Lookup reflows its form, language selectors and swap action within a zoomed Extension document. The toolbar Popup follows the browser’s own scaling.
