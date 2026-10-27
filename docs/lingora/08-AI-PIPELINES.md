# 08 — AI, Transcription, Translation, Alignment & Speaking Pipelines

**Đây là technical design `[DESIGN]`; providers có thể thay đổi.** `[OBS]` Public site nêu nhiều engine, Whisper-based asynchronous captioning, word explanation/grammar, summaries, speech evaluation và TTS. Không suy ra chính xác prompt/model/threshold nội bộ sản phẩm tham khảo.

## 1. Central AI gateway

`Client → Auth/Entitlement → Feature Router → Prompt/Config Registry → Provider Adapter → Structured Validator → Cache & Usage Ledger → Client`.

### Core contracts

```ts
type AIRequestContext = {
  userId: string; operationId: string; feature: 'translate'|'define'|'grammar'|'summary'|'asr'|'tts'|'speech_score'|'dialogue'|'ocr';
  sourceLanguage: string; targetLanguage?: string;
  sourceKind: 'video'|'web'|'podcast'|'pdf'|'book'|'desktop';
  sourceHash?: string; privacyMode: 'standard'|'redacted';
  providerPreference?: string; deadlineMs?: number;
};
type AIResponseMeta = {
  provider: string; model?: string; latencyMs: number; inputTokens?: number;
  outputTokens?: number; costUnits?: number; cacheHit: boolean;
  confidence?: number; promptVersion: string;
};
```

- **AI-001** Engine registry gồm `capabilities` (text, ASR, speech score, TTS, vision), languages, quotas, region, max input/output, unit billing.
- **AI-002** `engineByFeature` fallback được user kiểm soát; nếu AI paid hết quota có thể downgrade sang free translation engine và hiển thị khác biệt.
- **AI-003** Per-feature prompt versioning, staging/evals/canary rollback; secret, userId, URLs nhạy cảm không nằm trong prompt logs.
- **AI-004** Strict JSON schema + structured error when malformed, max 1 bounded repair attempt; render user text as untrusted.
- **AI-005** Caching exact source hash/target/engine/version with TTL; không cache private content dùng chung giữa user nếu chưa có quyền hợp lệ.

## 2. Translation & context

### Input

```json
{
  "segments": [{"id":"seg_1", "text":"I have been looking forward to this.", "preceding":"...", "following":"..."}],
  "sourceLanguage":"en", "targetLanguage":"vi", "domain":"conversation",
  "style":"natural", "engine":"auto"
}
```

### Output

```json
{
  "translations":[{"id":"seg_1", "text":"Tôi đã mong chờ điều này từ lâu."}],
  "meta":{"detectedSourceLanguage":"en", "engine":"provider/model", "warnings":[]}
}
```

- **AI-010** Mapping `segmentId` stable, no insertion/deletion/reordering.
- **AI-011** Translation uses context ±neighboring segments to resolve pronouns/idioms; do not leak surrounding confidential page sections beyond feature consent.
- **AI-012** Markup tokens, placeholders/URLs/code/math locked before translation and restored after validation.
- **AI-013** If source===target, return original with warning, not pseudo translation.
- **AI-014** Terminology overrides/user glossary applied consistently for known vocabulary (optional P2).
- **AI-015** Detect hallucinated/empty/truncated translation with basic checks (length ratio, placeholders, language ID, no missing segment IDs).

## 3. Caption acquisition + ASR

### State

`UNAVAILABLE → QUEUED → FETCH_AUTHORIZED_SOURCE → TRANSCRIBING → ALIGNING → SEGMENTING → TRANSLATING → READY | FAILED`.

- **AI-020** Use platform captions where officially accessible; AI ASR only on lawfully processed audio. Avoid extracting protected streams.
- **AI-021** Worker handles long files via time windows with overlap + timestamp offset; deduplicate overlap without dropping words.
- **AI-022** Language detect and speaker turns optional; punctuation restoration + sentence segmentation separate stages.
- **AI-023** Token align output `startMs/endMs/text/confidence` and, where supported, word timing; validate monotonically non-decreasing start time and start<end.
- **AI-024** Weak/uncertain segments are marked `lowConfidence`; user can switch captions/original and flag correction.
- **AI-025** Completed job immutable by revision; corrections create new version. Output cache by authorized media/processing signature.

## 4. Word explanations / morphology / grammar

- **AI-030** Input: word, full sentence, local context, source language, target language, optional lemma from language tokenizer.
- **AI-031** Output: lemma, surface, IPA optional, POS, sense definitions, usage examples, morphology, context-sense, `uncertain` flag.
- **AI-032** Grammar output uses character offsets/spans over source text and plain-language explanations. Never inject arbitrary HTML from provider.
- **AI-033** Validate offsets against UTF-16/unicode grapheme boundaries; handle Korean inflection, Japanese tokenization, RTL.
- **AI-034** Fallback on dictionary or translation when grammar model timeout; don't block video.

## 5. Video and document summarization

- **AI-040** Inputs: verified transcript/document chunks with section/page/time markers.
- **AI-041** Chunk summaries → merged outline; each claim references originating `segmentId`/`blockId` (not fabricated timestamps).
- **AI-042** Output max-length tiers: short/standard/detailed; key ideas, vocabulary, optional comprehension questions.
- **AI-043** Display 'Generated by AI', source status, and `might be inaccurate`; never claim factual assertions absent from source.

## 6. Speech assessment / shadowing

- **AI-050** Assessment receives expected sentence, recording (short segment), locale, recording metadata. Audio uploaded via short-lived URL with consent.
- **AI-051** Result includes `recognizedText`, total/fluency/accuracy/pronunciation if provider supports, optional per-word timestamps and qualitative hints.
- **AI-052** Avoid single score claims of proficiency; low audio quality triggers retry not low grade.
- **AI-053** Audio deletion by default after processing within retention window; user may choose to retain only learning score/history without raw audio.

## 7. AI Talk orchestration

`Scenario → Prompt guardrails → User voice/text → ASR → Dialogue model → moderation → TTS → score/guidance → turn log`.

- **AI-060** Role/goals/level are structured, not trusted user prompt directly as system instruction. Prompt-injection isolation.
- **AI-061** Conversation state keeps last N turns, summarization memory bounded to session, explicit reset/delete.
- **AI-062** Support streaming partial transcript/reply but do not TTS unmoderated unsafe fragments.
- **AI-063** Roleplay remains educational: language practice dialogues, age-appropriate content, no manipulative or intimate character simulation.
- **AI-064** Audio interruptions/timeouts gracefully offer text response and retry.

## 8. Provider failure strategy

| Failure | Client behavior | Server behavior |
|---|---|---|
| 401/invalid BYOK | Show reconfigure key | Don't retry until change |
| 429 provider | Show pause/fallback | Bounded exponential backoff, circuit breaker |
| 5xx/timeout | Partial result + retry | Retry with idempotency and job checkpoint |
| Invalid language | Ask choose target | Reject `422` |
| Model returns bad JSON | Explanation of unavailable output | Schema repair once, log sanitized error |
| Quota exhausted | Explain current cap | Atomic rejection without charging |

## 9. Evals & test sets `[DESIGN]`

- Translation: EN↔VI, EN↔JA, KO↔VI, mixed-language, idioms, pronouns, tech writing; raters assess adequacy/fluency/context faithfulness (not automated BLEU alone).
- Caption segmentation: human sentence-boundary F1 + timing offset p95 + subtitle readability.
- Word lookup: context-sense accuracy, morphology mapping, examples from source.
- Speech: reliability by locale/noise, no unfair penalty for accents, engine calibration.
- PDF: layout reading order, table/formula preservation, OCR confidence calibration.
- Summary: citation correctness, unsupported-claim rate, factual consistency.

**Nguồn:** product pages & documentation described in `16`. All target thresholds here are proposed engineering choices.
