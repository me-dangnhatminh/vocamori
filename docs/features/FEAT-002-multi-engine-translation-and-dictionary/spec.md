---
id: FEAT-002
title: Multi-Engine Translation, Dictionary Lookup & Text Analysis
type: feature-spec
status: draft
owner: backend
version: 1.0.17
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - ADR-004
  - ADR-007
related_docs:
  - PLAN-002
  - PLAN-002-V2
  - PLAN-002-V3
  - PLAN-002-CLAUSE
  - PLAN-002-CLAUSE-COMPETITION
  - PLAN-002-SELECTIVE-COMPETITION
  - ADR-011
  - DOC-CONTRACT-001
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
---

# FEAT-002: Multi-Engine Translation, Dictionary Lookup & Text Analysis

Google and MyMemory request shaping and response parsing are shared. MyMemory chunks preserve Unicode code points and obey the provider byte limit. Web retains its total request budget, chunk cap, server credentials and fallback order. The Extension retains direct fallback and its caption cache. Dictionary payload and pronunciation rules are shared. Web retains the audio proxy, and each runtime owns requests and playback.

## 1. Metadata

- **Feature ID**: `FEAT-002`
- **Status**: `draft` (retrospective specification of verified implementation)
- **Implementation State**: `partial` — translation, legacy English lookup, default bilingual lookup and Schema 4 GitHub Release `dictionary-v2.0.0` (pinned with `productionEnabled: false`) exist. Production rollout remains pending.
- **Evidence Level**: `observed`
- **Owner**: `backend` / `shared-domain` / `extension`

## 2. Feature Overview

Provides multi-provider neural and LLM text translation (`POST /api/translate`), VocaMori Dictionary lookup for English ↔ Vietnamese words and short phrases, with legacy English lookup and proxied pronunciation audio (`POST /api/dictionary`, `GET /api/dictionary/audio`), deterministic CEFR & morphological text analysis (`analyzeSourceText`), and browser-direct fallback in the Chrome Extension when the Next.js server is unreachable.

## 3. Goal

Ensure fast, resilient translation and word lookup without requiring end users to configure paid API keys. The interface focuses on English and Vietnamese. The translation service accepts the [supported language catalog](../../product/requirements.md#product-constraints) and supports context-aware LLM translation (`siliconflow`) when authenticated.

## 4. Actors and Permissions

- **Anonymous Caller**: Can call `POST /api/translate` (120 req/min/IP), `POST /api/dictionary` (120 req/min/IP), and `GET /api/dictionary/audio` using free providers (`google`, `mymemory`, `libretranslate`, `microsoft`), or supplying their own `apiKey` for `siliconflow`. Cannot use the server's `process.env.SILICONFLOW_API_KEY` (`BR-AUTH-002`).
- **Authenticated Caller**: Same capabilities as Anonymous, plus automatic access to the server's `process.env.SILICONFLOW_API_KEY` when `engine === "siliconflow"` or `compare === true`.

## 5. Scope

- Translation engine catalog and normalization (`packages/shared/src/constants/index.ts`).
- Shared lemmatization, CJK segmentation and baseline analysis. The [dictionary package](../../../packages/dictionary/src/index.ts) adds server lemma fallback hints, source text analysis, SQLite snapshot reading and US IPA fallback.
- Next.js translation handler (`apps/web/src/features/translation/server.ts`) and dictionary/audio handlers (`apps/web/src/features/dictionary/server.ts`).
- Extension translation and dictionary background services (`apps/ext/src/features/translation/background.ts`, `apps/ext/src/features/dictionary/background.ts`).

## 6. Out of Scope

- Non-English monolingual definitions. Vietnamese → English bilingual meanings are in scope.
- Writing fetched Free Dictionary API entries into the PostgreSQL `senses` / `sense_glosses` / `pronunciations` tables (see [`CONFLICT-005`](../../governance/conflicts.md#conflict-005-ontolex-lemon-sense--pronunciation-tables-provisioned-in-sql-but-unused-by-dictionary-api)).

## 7. Preconditions

- Outbound HTTPS connectivity from the Next.js server (or user's browser for direct fallback) to translation and dictionary providers.

## 8. Functional Requirements

- **`REQ-004`** uses the [supported languages and engines](../../product/requirements.md#product-constraints). The translation request selects an engine for fallback or enables `compare: true` for comparison.
- **`REQ-005`**: Fall back to direct provider requests in the Extension (`directFallbackTranslate`, `fetchDirectDictionaryApi`) when a network failure or confirmed Vercel authentication wall prevents reaching the Next.js API.
- **`REQ-006`**: Look up eligible English ↔ Vietnamese words and short phrases. Retain word-only English lookup across candidate lemmas and proxy available pronunciation audio.
- **`REQ-007`**: Attach `analyzeSourceText(text)` summary (`wordCount`, `sentenceCount`, `estimatedLevel`, `keyTerms`, `grammarPatterns`) to translation responses.

## 9. Business Rules

- **`BR-AUTH-002`**: Server `SILICONFLOW_API_KEY` is used only when `request.headers.has("authorization")` and `await userClient(request)` succeeds (`apps/web/src/features/translation/server.ts:276`).
- **`BR-DICT-001`**: `/api/dictionary/audio` only proxies credential-free, default-port `https:` URLs on `api.dictionaryapi.dev` or `ssl.gstatic.com`; at most one redirect is followed after the same validation. Audio must have an audio MIME type and fit within 5 MiB. Responses carry attachment and nosniff headers.
- **Text Length & Pattern Constraints**:
  - `POST /api/translate`: `text` must be `1..2000` NFC-trimmed chars (`translation/server.ts:5`).
  - SiliconFlow caption translation may include adjacent text around a timed cue, capped at 400 characters. The cache distinguishes contexts. Other engines receive only the cue.
  - Extension `translate-caption`: `source` must be `1..2000` chars (`translation/background.ts:323`); cached in memory for 5 minutes (max 300 entries).
  - Extension `translate-selection`: `text` must be `1..2000` chars (`translation/background.ts:281`; see [`CONFLICT-002`](../../governance/conflicts.md#conflict-002-translation-character-limit-mismatch-1000-in-extension-selection-vs-2000-in-api--shared-catalog)).
  - Legacy `POST /api/dictionary`: `word` must match `/^\p{L}[\p{L}\p{M}'’\-]*$/u` and be `1..100` characters. Bilingual queries use the [shared selection filter](../../../packages/shared/src/linguistics/bilingual.ts) and the same length limit after NFC normalization.

## 10. Main Flows

1. **Translation Request Flow (`POST /api/translate`)**:
   - Validates `text` (`1..2000` chars), `sourceLanguage`, and `targetLanguage`.
   - Computes `analysis = analyzeSourceText(text)`.
   - If `sourceLanguage === targetLanguage`, returns immediately with `{ translation: text, engine: "identity", fallback: false, analysis }`.
   - If `compare === true`, runs `["google", "mymemory", "libretranslate", ...(apiKey ? ["siliconflow"] : [])]` in parallel via `Promise.allSettled` and returns `comparisons` with per-engine latency.
   - Otherwise iterates through `buildProviderOrder(engine)` (`[preferredEngine, ...["google", "mymemory", "libretranslate", "microsoft"]]`), returning the first successful translation with `fallback: provider !== engine`.
2. **Legacy English Lookup Flow (`POST /api/dictionary`)**:
   - Generates candidate base forms via `deriveLemmaCandidates(word)` (e.g., `"stories"` → `["stories", "story"]`).
   - Queries `https://api.dictionaryapi.dev/api/v2/entries/en/{candidate}` sequentially until an entry is found.
   - On provider failure, try Google English definitions for the original word only. Confirmed misses do not trigger secondary lookup. Both the worker and server use [shared parsing](../../../packages/shared/src/linguistics/dictionary.ts).
   - Rewrites each `phonetics[].audio` URL to `/api/dictionary/audio?url=<encoded>` and returns `{ entry: { ...value, surfaceWord: word, lemma } }`.

3. **Bilingual Lookup Flow (`POST /api/dictionary`)**
   - Resolves eligible words or phrases using a gated SQLite snapshot when enabled, or delegates directly to translation providers with US IPA fallback when unpinned. Returns ordered senses and the dataset version (`null` when unpinned).
   - Uses translation providers for misses, data failures or an explicit request for another translation. Merges provider results with any local senses and reports incomplete results when appropriate.

## 11. Alternative Flows

- **MyMemory Byte-Limit Chunking (`translation/server.ts:72-122`)**: When text exceeds 460 UTF-8 bytes, `splitTextByByteLimit` splits by sentence boundaries (or word boundaries for long sentences) into up to 5 chunks and translates each chunk via `api.mymemory.translated.net/get`.
- **Extension Direct Browser Fallback (`translation/background.ts`)**: When `apiRequest("/api/translate")` throws a network `TypeError` or the Preview returns a verified Vercel authentication challenge, the extension attempts `directFallbackTranslate` directly against Google GTX, MyMemory, or Lingva before surfacing a connection error. When Microsoft is selected and the Web API is unreachable, direct fallback reports the actual engine that responds. Direct MyMemory requests split the complete text into chunks of at most 460 UTF-8 bytes, including long unspaced text, instead of silently dropping the remainder.

## 12. Edge Cases

- **Dictionary Unavailable During Legacy Word Lookup**: `lookupWord` and `translateSelection` run translation and dictionary lookup via `Promise.allSettled`. If the dictionary fails but translation succeeds, the response still succeeds with `dictionaryUnavailable: true`.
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
- **`AC-002-13`** Popup and Web Studio render the same [Word Card](../../../packages/learning-ui/src/lookup/WordCard.tsx) with Translation and Definitions tabs. The Popup Notes tab edits the meaning and example used for the next save. Given a Popup lookup, the learner can listen and choose a save destination above the definitions. English playback prefers the configured accent when dictionary audio is available. Saved rows use the browser voice for the saved source language without making another lookup.

- **`AC-002-14`** Repeated selections share identical in-flight results. Successful, complete results without explicit keys or comparison remain eligible for reuse in worker memory for five minutes (100 entries), scoped by tab, hostname, account, text, context, language pair, engine and model. A newer selection supersedes older work, independently of hover. Site and owner changes invalidate work. Canceled calls must not start network fallbacks.
- **`AC-002-15`** A supported context-aware request can include up to 400 nearby characters for SiliconFlow or explicit comparison with credentials. Other provider requests send the selection alone. Missing context is preferable to unrelated text.
- **`AC-002-16`** For bilingual lookups, display grouped senses and allow the learner to choose which meaning is used for a new Deck save without losing existing context. Quoted phrases and Japanese sentences retain the appropriate reading mode. Language detection is optional and never rewrites the configured pair.
- **`AC-002-17`** English lookups can display supplied IPA or exact-spelling US readings from the [server lexicon](../../../packages/dictionary/data/ipa/NOTICE.txt). Offline saved-word and cached lookups can reuse available pronunciation. On an offline miss, show the missing transcription state and keep text-to-speech independent. The Extension ZIP must exclude server dictionary data.

- **`AC-002-18`** Given a protected Preview, when Vercel challenges a lookup, use direct providers for translation and dictionary only. Retain the local account. Application denials and rate limits must not trigger this path.
- **`AC-002-19`** Given a failed primary dictionary, when a secondary source provides valid English definitions within the same budget, return them with the lemma. Confirmed primary misses stay empty and an unresolved outage stays unavailable.

### Bilingual dictionary proposal

Web and the Extension request `format: "vocamori"` for eligible English ↔ Vietnamese vocabulary. The [HTTP contract](../../contracts/openapi.yaml) retains the legacy single-word request and the separately gated probe. The bilingual path preserves `BR-AUTH-002`, `BR-DICT-001` and the existing rate limit. Sentence translation, comparison, direct fallback eligibility and analysis follow `REQ-004`, `REQ-005` and `REQ-007`.

- **`AC-002-20` (observed with a local snapshot)** Given an empty client cache and a local noun sense for `light`, when a learner looks up English → Vietnamese, then one dictionary request returns `n. ánh sáng` from SQLite with the dataset version and `partial: false`, with zero translation engine calls. Repeating the same eligible lookup in the same tab and account while cached makes zero network calls. **Xem bản dịch** may request an additional translation once if missing, preserving the selected sense.
- **`AC-002-21` (observed with a local snapshot)** Given the Vietnamese → English fixture and an empty cache, when a learner looks up `phát triển` (including decomposed Unicode), then one dictionary request returns the NFC phrase with `v. develop` from SQLite, the dataset version and `partial: false`, with zero translation engine calls.
- **`AC-002-22` (legacy compatibility)** Given an existing client, when it posts only `{"word":"light"}`, then a hit still returns the English `entry` with proxied audio when present. A confirmed miss returns `200` with `entry: null` and an unresolved outage returns `503` as in `AC-002-10`. A phrase without a language pair remains invalid.
- **`AC-002-23` (observed in local tests)** Given a provider-disabled probe with one fixture per direction, when either database is missing, corrupted or fails its checksum, then prebuild validation fails. If the same fault occurs after packaging, the affected direction returns `503` without internal paths and the other direction remains readable. When reverting the package and version together, the prior meaning returns.

- **`AC-002-24`** Given the same normalized input, when a snapshot is rebuilt, then both directions have reproducible bytes, exact-key block reads and validated forms. Reject cycles and corrupt files.
- **`AC-002-25`** Given an eligible bilingual lookup, when a source misses or fails or a translation is requested explicitly, then follow the [provider and partial-result rules](../../contracts/openapi.yaml) under a shared deadline. Preserve the caller’s authorization and cancellation boundaries.
- **`AC-002-26`** Given multiple senses of `running`, when the learner selects `run · v. chạy`, then save the surface form, lemma, verb and translation together. A result with only an unclassified translation remains selectable with unknown part of speech.
- **`AC-002-27`** Given concurrent matching requests, when cache eligibility and scope match, then share the result for up to five minutes in a 100-entry memory cache. Isolate account, tab, site, language, version, mode, engine and model. Personal context, explicit credentials, partial responses, misses and failed providers cannot populate this cache.
- **`AC-002-28` (proposed)** Given a selected release, when source rights, quality evidence, a required file, its SHA-256, the schema or the pinned data version cannot be verified, then stop staging or prebuild before deployment. Only the dictionary Function can include the two read-only databases, manifest and notice. Restoring the previous pin and snapshot must restore both directions without touching saved words or review schedules.

- **`AC-002-29` (observed in local tests)** With no snapshot configured, `format: "vocamori"` delegates to translation providers with `datasetVersion: null` and supplies exact-spelling US IPA fallback from the server lexicon when available. Both clients accept complete results with a null version, evict prior snapshot entries and skip caching these responses. Requesting another translation preserves existing senses and merges additional provider meanings.

### Offline grammar experiment

The [pattern comparison](grammar-poc-v2.md) compares the frozen offline detector with POS tagging and dependency parsing. The [automatic results](grammar-v2-evaluation.md) cover 480 new cases and 60 passages. The [local replay](../../../packages/grammar/experiments/pattern/evaluation/README.md) switches between recorded predictions for the same source.

The [contextual comparison](grammar-poc-v3.md) tests context-sensitive explanations with and without spaCy against two frozen baselines. The [local comparison](../../../packages/grammar/experiments/contextual/README.md) replays all four variants with optional decision traces. The [provisional evaluation](grammar-v3-evaluation.md) covers 240 pairs and 180 passages.

The [method catalog](../../../packages/grammar/README.md#phương-pháp-nhận-diện) maps the historical prediction keys to method names. The [clause experiment](grammar-poc-clause.md) separates clause roles from highlight boundaries and explanations for purpose and present perfect. The [local replay](../../../packages/grammar/experiments/clause/README.md) compares six methods. [Development results](grammar-clause-evaluation.md) use previously opened inputs. Independent annotation, semantic review and confirmation remain pending.

The [Clause competing readings experiment](../../superpowers/plans/2027-01-02-grammar-clause-competition.md) isolates sense selection from lexical coverage for the same 12 concepts. The [six-method local replay](../../../packages/grammar/experiments/clause-competition/README.md) and [development evaluation](grammar-clause-competition-evaluation.md) show fewer false positives in sentence pairs and lower recall on passages. The thresholds stand. The disputed contrast label, independent lexical annotations, semantic review and confirmation remain open.

The [offline package](../../../packages/grammar/README.md#tổ-chức-mã-nguồn) shares input preparation, scoring helpers and replay tooling across experiments. Its only package entry point remains [src/index.ts](../../../packages/grammar/src/index.ts).

The [four-method dictionary comparison](grammar-dictionary-evaluation.md) tested Pattern, Contextual, Clause and Clause Competition on the same 12 concepts with and without a shared index derived from dictionary v2.0.0. The [offline evaluation](../../../packages/grammar/experiments/dictionary/README.md) found two additional matching notes on 180 passages for Clause Competition. One depended on interpreting the article “a” as a verb. The experiment remains local pending independent review and confirmation.

The [Selective Competition plan](../../superpowers/plans/2027-01-02-grammar-selective-competition.md) proposes testing when to accept dictionary evidence, when to compare competing readings and when to keep a Clause note after an inconclusive comparison. This offline experiment is planned. The existing results and release criteria remain unchanged.

- **`AC-002-30` (local experiment, `REQ-007`, `REQ-020`)** Given an English passage, when the local preview analyzes its trimmed NFC form, each supported occurrence has a concept ID, pattern, Vietnamese explanation and one or more half-open UTF-16 spans. The card keeps the source on tab changes, highlights the selected occurrence by mouse or keyboard at 320 px and displays an empty state when no notes match. Evaluate precision, recall, meaning and cost separately under the [experiment plan](plan.md). Keep the released translation path unchanged.

## 15. Related API/Data Contracts

- OpenAPI: `POST /api/translate`, `POST /api/dictionary`, `GET /api/dictionary/audio` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- Extension Messages: `translate-selection`, `translate-caption`, `lookup-word` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@vocamori/shared` (`constants`, `linguistics`)
- `apps/web/src/lib/rate-limit.ts`

## 17. Implementation References

The [offline grammar package](../../../packages/grammar/README.md) builds the local Passage Card preview with real detections. Its [manifest](../../../packages/grammar/data/manifest.json), lexical data, trigger rules and Vietnamese notes are independent of the dictionary snapshot. The [released analyzer](../../../packages/dictionary/src/analysis.ts) remains the comparison baseline.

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

### SQLite probe

[ADR-011](../../architecture/decisions/ADR-011-read-only-bilingual-dictionary.md) proposes the storage model and release checks for a full dataset. The current probe uses one self-authored entry per direction.

The [opt-in gate](../../../apps/web/src/features/dictionary/probe-config.ts) permits local development and tests or a `develop` Preview. Only use a [protected Preview](../../operations/runbook.md#4-packaging--production-deployment-vercel--supabase). Set `VOCAMORI_DICTIONARY_PROBE` to `fixture-1` or `fixture-2` at build and runtime. Omit it for the regular service. The probe preserves its fixture response and can be called directly.

For a local run, start in `apps/web` with Node 24 and Bun. Use a clean `data/dictionary` location for each version. The [preparation script](../../../apps/web/scripts/prepare-dictionary-probe.ts) validates existing files and never replaces them. The [trace check](../../../apps/web/scripts/check-dictionary-trace.ts) runs after the Web build.

```sh
NODE_ENV=development VOCAMORI_DICTIONARY_PROBE=fixture-1 bun run prepare:dictionary
VOCAMORI_DICTIONARY_PROBE=fixture-1 bun run dev
```

Post the two [OpenAPI examples](../../contracts/openapi.yaml) directly to `/api/dictionary`. The [reader](../../../packages/dictionary/src/probe-storage.ts) verifies one gzip block per direction and keeps the validated sense in instance memory until restart. The [probe](../../../apps/web/src/features/dictionary/probe.ts) accepts only `lookup`. It returns an empty result on an exact miss. English word-only requests still use the original providers.

### Hybrid lookup

**Observed locally, schema 4.** The [importer](../../../packages/dictionary/scripts/raw-dictionary.ts), [Skypedia CC BY-SA 4.0 supplement](../../../packages/dictionary/scripts/skypedia-source.ts) and [reader](../../../packages/dictionary/src/snapshot.ts) store resolved form priorities and POS masks directly inside the three-table SQLite snapshot (`blocks`, `forms`, `meta`). Only an attested alias can supply related senses. Vietnamese tone and `i/y` variants are normalized algorithmically after an exact miss. The [self-authored sample](../../../packages/dictionary/scripts/dictionary-sample.ts) is isolated from raw import and evaluation. See the [data model](../../architecture/data-model.md#7-vocamori-dictionary-and-reading-data) and [local results](../../operations/traceability.md#hybrid-dictionary-verification).

The [build and runtime gate](../../../scripts/dictionary-mode.ts) selects a versioned snapshot in local development or a protected `develop` Preview with matching files. The production snapshot pin remains disabled (`productionEnabled: false`). Without a snapshot or probe, the [server package](../../../packages/dictionary/src/lookup.ts) delegates to configured translation providers and falls back to server US IPA when applicable. With a snapshot active, local hits use zero provider calls. On misses, data failures or explicit extra translation requests, available provider meanings are normalized into the same sense groups. See the [local run instructions](../../operations/runbook.md#local-bilingual-dictionary).

The [release path](../../../apps/web/scripts/dictionary-release.ts) pins `dictionary-v2.0.0` (Schema 4) with `productionEnabled: false`. It downloads only the source-pinned GitHub Release assets (resolving the repository from `DICTIONARY_RELEASE_REPO` or [project.json](../../../infra/vercel/project.json)) and verifies byte counts, SHA-256 digests and SQLite integrity. The [local gate](../../../packages/dictionary/scripts/dictionary-quality.ts) checks repeatability, rights, coverage, morphology, independent review and timing evidence before publication. See the [operator procedure](../../operations/runbook.md#prepare-a-candidate-locally). The legacy word-only and opt-in fixture request shapes remain supported.

The [builder](../../../packages/dictionary/scripts/build-dictionary.ts) writes sorted blocks and resolved aliases. The [reader](../../../packages/dictionary/src/snapshot.ts) verifies the manifest and digest before opening each direction read-only, with 16 decoded blocks per direction. The [handler](../../../apps/web/src/features/dictionary/hybrid.ts) shares six seconds across lookup, fallback and optional English details. A translation provider can supply an unclassified sense. A confirmed empty response supplies no senses. The [shared contract](../../../packages/shared/src/linguistics/bilingual.ts) groups by lemma and part of speech, hides duplicate unclassified display rows and maps the selected sense to save fields.

The [Web client](../../../apps/web/src/features/dictionary/client.ts) and [worker](../../../apps/ext/src/features/translation/background.ts) use an eight-second deadline, a bounded memory cache and separate request identities for explicit translation. The [picker](../../../packages/learning-ui/src/lookup/SensePicker.tsx) displays up to four choices per group. A legacy single-word response reuses the returned entry and requests translation separately. Access failures, rate limits and service errors never trigger that downgrade.

## 18. Test References

- [Grammar tests](../../../packages/grammar/tests/), [Chromium interaction checks](../../../packages/grammar/scripts/browser.ts) and the [independent evaluation](grammar-evaluation.md) cover the offline experiment.

- [Storage and API](../../../apps/web/scripts/hybrid-dictionary.test.ts), [Web cache](../../../apps/web/scripts/hybrid-client.test.ts), [worker](../../../apps/ext/tests/selection-translation.test.ts) and [browser checks](../../../scripts/testing/browser/test-phase-2a-browser.ts) cover snapshot lookup and client compatibility.

- `apps/ext/tests/popup-accessibility.test.ts`
- `apps/ext/tests/popup-saved-pronunciation.test.ts`

- [Chromium layout check](../../../scripts/testing/browser/test-audit-layout-browser.ts) verifies Popup navigation contrast and dictionary attribution underline.
- `packages/shared/tests/shared.test.ts` (Tests 2 & 5)
- `apps/ext/tests/learning-center-api.test.ts` (`"anonymous translation cannot consume the server SiliconFlow key"`, `"authenticated translation can use the server SiliconFlow key"`)
- `apps/ext/tests/learning-center-api.test.ts` (audio route's 120/121 request boundary and a simulated stalled upstream aborted after six seconds)
- `apps/ext/tests/extension.test.ts` (`"free translation engines can be configured separately for web text and captions"`, `"web lookup keeps available US and UK pronunciation variants"`, `"background falls back when the primary provider rate limits"`, `"background tries the selected free engine first"`)
- `apps/ext/tests/extension.test.ts` (`"manual selection mode shows a VocaMori button before opening the lookup card"`: clipboard success and failure)
- `apps/ext/tests/shared-linguistics.test.ts`

- [SQLite fixture tests](../../../apps/web/scripts/dictionary-fixtures.test.ts) and [legacy request tests](../../../apps/ext/tests/learning-center-api.test.ts) cover the probe and existing client. See [verification history](../../operations/traceability.md#verification-history) for scope.

- The [full snapshot test](../../../apps/web/scripts/hybrid-dictionary.test.ts) checks every key and form, including decomposed input, handler eligibility, sense order and the fields available for saving. See [observed counts](../../operations/traceability.md#hybrid-dictionary-verification).

## 19. Known Gaps

- All three pattern methods fall short of 95% precision on both new sets. Two independent readers still need to review the Vietnamese explanations and resolve disagreements before a final comparison.

- Both contextual methods fall short of 95% precision in the provisional comparison. Independent input annotation, source separation checks and semantic adjudication remain open. Retire the exposed examples from any future confirmation set.

- The production analyzer returns labels and explanations without source ranges. The offline detector uses a bounded vocabulary and context rules. It can miss a question after a line break without punctuation, for example a subtitle beginning with “Has she eaten yet?” after an unpunctuated line. See the [evaluation](grammar-evaluation.md) for limits on interpreting scores.

Google definitions depend on provider availability and response format. The server lexicon covers General American entries only. Multiple readings can occur for one spelling. No contextual pronunciation is inferred.

- [Translation](../../../apps/web/src/features/translation/server.ts) and [dictionary lookup](../../../apps/web/src/features/dictionary/server.ts) depend on upstream availability, throttling and response quality. See [rate limiting](../../standards/security.md) and the [production outage policy](../../governance/conflicts.md#conflict-018-rate-limit-store-outage-policy).

- `CONFLICT-005`: OntoLex-Lemon sense/pronunciation tables exist in Postgres but are not populated by `dictionary/server.ts`.

- **Release pending** — The self-authored sample exercises hybrid lookup, caching and translation on demand, and Schema 4 `dictionary-v2.0.0` (Wiktionary + Skypedia CC BY-SA 4.0) is published to GitHub Releases and pinned with `productionEnabled: false`. The [offline evaluator](../../../packages/dictionary/scripts/evaluate-dictionary.ts) distinguishes missing records from unusable glosses and reports POS matches against annotated tokens. The [pinned NASA captions](../../../packages/dictionary/scripts/dictionary-captions.ts) measure independent English token coverage. [Context worksheets](../../../packages/dictionary/scripts/dictionary-review.ts) and [lexical checks](../../../packages/dictionary/scripts/dictionary-scenarios.ts) separate human judgment from automatic matches. The [protected Preview tests](../../operations/traceability.md#dictionary-preview-verification) covered cold reads, isolation, faults and rollback with synthetic fixtures. Independent human review and production Preview performance still need verification before setting `productionEnabled: true`.

- Some headwords are inaccessible to bilingual lookup. The [selection classifier](../../../packages/shared/src/linguistics/phrases.ts) treats short expressions like `bạn bè` and `can opener` as sentences. The current translation path still handles sentences.

## 20. Open Questions

- When habit, familiarity, instrument, state, activity, route, manner, time or cause remain plausible, which readings warrant a note and when should the card stay silent? Agree on criteria and permitted overlaps before locking the independent evaluation.

- Does the provisional `t17-3` contrast label refer to the standalone “but” rather than the substring inside “Contributing”? Preserve the [original labels](../../../packages/grammar/experiments/contextual/corpus/passages.jsonl) and record any adjudication separately.

- For purpose clauses, which complements and modifiers belong in the teaching span? Do ambiguous purpose and instrument readings warrant a note? Resolve in the annotation guide before the next confirmation run.

- Which grammar explanations and ambiguous usages can an independent reader confirm before any expansion or integration?

- Which reviewed sources and attribution terms may be distributed in the release package? Who will verify the contextual senses, their order, POS and usable pronunciations on the release snapshot?

- Should `/api/dictionary` cache fetched English senses/pronunciations into `public.senses`, `public.sense_glosses`, and `public.pronunciations` in a future iteration?

## Extension workflow update

Quick Lookup keeps language swap, pronunciation, attribution, Deck selection and saving. Search and settings buttons open the corresponding workspace destination.

Quick Lookup previews the example saved with the word. The learner can correct both fields before saving. The draft survives Deck changes and failed saves and resets on a new lookup. Provider translations are suggestions and may differ from the example sense.

Quick Lookup reflows its form, language selectors and swap action within a zoomed Extension document. The toolbar Popup follows the browser’s own scaling.
