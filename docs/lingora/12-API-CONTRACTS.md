# 12 — Proposed API Contracts v1

**API là mẫu implement `[DESIGN]`, không phải endpoints của sản phẩm tham khảo thật.** Base `/api/v1`; JSON; OAuth/OIDC signed access token; request header `X-Client-Version`; `Idempotency-Key` for mutations/jobs; RFC 3339 timestamps; API errors with stable `code`.

## 1. Common envelopes

```json
{"data": {"id":"..."}, "meta":{"requestId":"req_...", "cursor":null}}
```

```json
{"error":{"code":"ENTITLEMENT_EXCEEDED","message":"Monthly PDF limit reached","requestId":"req_...","retryable":false,"details":{"feature":"pdf_pages"}}}
```

Standard status: `200` read, `201` create, `202` async accepted, `204` delete, `400` invalid request, `401` login, `403` ownership or permission, `404` not found, `409` conflict, `422` validation, `429` rate/quota, `5xx` server/provider errors. Entitlement exhausted uses `403` or `429` according to published contract, not random.

## 2. Identity & config

| Method | Endpoint | Request/response |
|---|---|---|
| GET | `/me` | user, available languages, device info |
| GET/PATCH | `/me/preferences` | `uiLang/nativeLang/learningLang/theme/engines/version` |
| GET | `/me/entitlements` | capability flags + quota available/used/periodEnd |
| GET | `/me/devices` | active devices |
| POST | `/me/devices/{id}/revoke` | revokes device session |
| POST | `/me/data-export` | async personal data export job |
| DELETE | `/me` | account deletion with confirmation/re-auth flow |

## 3. Content & captions

- `GET /content/resolve?provider=youtube&externalId=...`: canonical content metadata + available caption statuses/capability matrix.
- `GET /contents/{id}/captions?lang=en`: list tracks with provenance and rights metadata.
- `GET /caption-tracks/{id}/segments?cursor=...`: ordered canonical cues in normalized milliseconds.
- `POST /captions/translate`: synchronous small batch or `202 job` large batch.

```json
{
  "trackId":"cap_track_1", "segmentIds":["seg_1","seg_2"],
  "targetLanguage":"vi", "engine":"auto", "contextWindow":1
}
```

```json
{
  "data":{"translations":[{"segmentId":"seg_1","text":"Xin chào."}],
  "pendingSegmentIds":["seg_2"], "engine":"machine"}
}
```

- `POST /transcription-jobs` with `contentId`, `sourceLanguage`, rights/consent evidence, `Idempotency-Key`. Returns `202 {jobId,status:'queued'}`.
- `GET /jobs/{jobId}` returns `feature, status, stage, progress, resultRef?, error?`; `DELETE /jobs/{jobId}` cancels if cancellable.
- `POST /contents/{id}/summaries` async job; `GET /contents/{id}/summaries?lang=vi` retrieves versioned result with evidence segment refs.

## 4. AI translation/definitions/grammar

```http
POST /translations
```
```json
{"texts":[{"id":"s1","text":"The plot thickens.","context":"We're watching a mystery"}],"sourceLanguage":"en","targetLanguage":"vi","engine":"auto","feature":"selection"}
```

```http
POST /lexicon/lookup
```
```json
{"surface":"looked","sentence":"I looked it up.","sourceLanguage":"en","targetLanguage":"vi","sourceKind":"video"}
```

Response with `lemma, pronunciations[], partOfSpeech, senses[], examples[], confidence?, providerMeta`. `POST /grammar/analyze` returns validated tokens and syntactic spans with start/end indexes.

## 5. Collections & sync

| Method | Endpoint | Behavior |
|---|---|---|
| GET/POST | `/vocabulary` | search/filter; save `(lemma, lang, occurrence)` idempotently |
| PATCH/DELETE | `/vocabulary/{id}` | known/archive/edit/remove |
| POST | `/vocabulary/import` | parse & preview -> commit separate step |
| GET/POST | `/sentences` | filtered list/save with source context |
| GET/POST/DELETE | `/watch-later` | bookmark content |
| GET | `/review/due?before=...` | due cards |
| POST | `/review/events` | append event once + next due |
| POST | `/sync/batch` | apply offline mutations, return canonical versions |
| GET | `/sync/changes?cursor=...` | change feed with tombstones |

Example offline batch:

```json
{"deviceId":"device_1","mutations":[{"clientMutationId":"m_1","entityType":"vocabulary","operation":"upsert","baseVersion":4,"payload":{"lemma":"sustain","language":"en","status":"learning"}}]}
```

Response includes per mutation `applied|conflict|rejected` with conflict resolution hints and current entity version.

## 6. Practice/AI Talk

- `POST /practice/sessions`: `mode, sourceRef, targetLang` returns session.
- `POST /practice/sessions/{id}/attempts`: async assessment with `audioUploadId` or typed response; validates mic consent.
- `POST /talk/scenarios`, `GET /talk/scenarios`.
- `POST /talk/sessions`, `POST /talk/sessions/{id}/turns` with `text` or signed `audioRef`, `inputMode`, `clientTurnId`.
- Talk return: `userTranscript`, `replyText`, optional TTS `audioRef`, pronunciation feedback + safe tips; end `POST /talk/sessions/{id}/end` → report summary.

## 7. Documents & Reader

- `POST /documents/upload-init`: `{name,mime,sizeBytes,sha256}` → `{uploadId,signedUrl,expiresAt}`.
- `POST /documents/{uploadId}/finalize`: check AV/security and queue parse.
- `GET /documents`, `GET /documents/{id}`, `DELETE /documents/{id}`.
- `GET /documents/{id}/blocks?page=...`, `POST /documents/{id}/translate` → job status.
- `POST /documents/{id}/qa`: `{question, selection:{pageNo,bbox?,blockIds?}}` → answer with verifiable page/block references or `unavailable`.

## 8. Observability / limits

- Header `Retry-After` for backoff; `Cache-Control` on public metadata, `no-store` on user private responses where necessary.
- Pagination default 30 items, hard cap 100; `ETag` on settings/preferences.
- Rate-limit per user+feature+provider; sanitize raw text from request logging.
- All async operations provide stable operation IDs; direct retry with idempotency key returns same result/job.
- Billing webhook endpoints private, signed, deduplicated; no client-authoritative subscription state.

## 9. Event taxonomy `[DESIGN]`

`subtitle_enabled`, `caption_switch`, `translation_requested`, `lookup_opened`, `vocab_saved`, `sentence_saved`, `practice_started`, `practice_completed`, `review_graded`, `ai_job_failed`, `subscription_followed`, `document_processed`, `paywall_shown`, `plan_changed`.

Only anonymized identifiers and counts; omit raw selected text, transcribed voice, URLs of private documents, and audio files from analytics.
