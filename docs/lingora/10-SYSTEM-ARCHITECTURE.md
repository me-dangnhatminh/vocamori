# 10 — Suggested System Architecture

**Lưu ý:** Đây là kiến trúc tái dựng đề xuất, KHÔNG phải mô tả backend hoặc mã nguồn thật của sản phẩm tham khảo.

## 1. C4 level 1 — Context

```mermaid
flowchart TD
  U[User] --> X[Browser Extension]
  U --> M[Mobile App]
  U --> W[Learning Center Web]
  U --> D[Desktop App]
  X --> API[Public API Gateway]
  M --> API
  W --> API
  D --> API
  API --> AUTH[Identity & Entitlements]
  API --> CORE[Learning + Translation Services]
  CORE --> DB[(PostgreSQL)]
  CORE --> CACHE[(Redis)]
  CORE --> Q[Job Queue]
  Q --> WORK[ASR / OCR / AI Workers]
  WORK --> OBJ[(Private Object Storage)]
  WORK --> AIP[Provider APIs]
  CORE --> AIP
  X --> VID[Lawful Platform Interfaces]
  M --> VID
```

## 2. Suggested stack `[DESIGN]`

- Browser extension: TypeScript + React, Manifest V3 where available, WebExtensions compatibility layer, site adapters.
- Learning Center: React/Next.js (or equivalent) SSR for public routes; client app for player/study flows.
- Mobile: Flutter/React Native/native (select per media/accessibility expertise); native bridge for audio playback/mic permissions.
- Desktop Air: Tauri or native Swift/WinUI; OS integrations isolated; avoid fragile invasive input hooks.
- Backend: TypeScript/NestJS/Fastify or Kotlin/Go; PostgreSQL + Redis + S3-compatible storage.
- Async: queue with retry/dead-letter, job workers, event stream/poll for client job statuses.
- AI Gateway: provider adapters, quotas, privacy, cache, structured output validation.

## 3. Bounded contexts

1. **Identity** — users, sessions, devices, consent, language preferences.
2. **Entitlements/Billing** — plans, feature toggles, credits/quota ledger, webhook verified.
3. **Content Catalog** — video/podcast/book/docs identity and metadata, subscriptions.
4. **Captions/Translation** — tracks, segments, translations, provider versions, timing.
5. **Collection** — words, contexts, sentences, watch later, tags.
6. **Practice** — cards, SRS events, shadowing, AI Talk sessions.
7. **Documents** — upload, extraction, OCR, aligned blocks, retention.
8. **Feedback/Support** — user-triggered feedback and attachments with retention.

## 4. Primary data flows

### A. Browser video

```mermaid
sequenceDiagram
  participant E as Extension
  participant B as Backend
  participant Q as Queue
  participant P as AI Provider
  E->>E: Detect supported player/captions
  E->>B: POST segments translation batch
  B->>B: Auth/quota/cache lookup
  B->>P: Translate uncached safe segments
  P-->>B: Structured response
  B-->>E: SegmentId -> target text
  E->>E: Render aligned bilingual overlay
```

### B. Async transcription

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant Q as Worker
  participant S as Private Storage
  C->>A: POST permitted media transcription request
  A->>A: Entitlement, consent, idempotency
  A-->>C: 202 jobId / queued
  A->>Q: Enqueue job
  Q->>S: Read authorized source
  Q->>Q: ASR + alignment + segmentation
  Q->>A: Save caption track/version
  C->>A: GET /jobs/{id}
  A-->>C: completed + trackId
```

### C. Sync

Client local DB stores pending mutations → API validates origin/entitlement → SQL transaction (`entity`, `audit event`) → returns canonical version and server time. Second device subscribes to changes or polls `sinceCursor`.

## 5. Consistency & caching

- Strong consistency: quota deduction, purchase entitlements, card review append, deleting sensitive document.
- Eventual consistency: catalog metadata, other-device collection updates, channel feed refresh.
- Caption caches keyed by `contentId`, `sourceTrackVersion`, segmentationVersion, languages, engine/model prompt version.
- Browser render cache local TTL and bounded LRU; never store raw third-party private captions indefinitely without permission.

## 6. Performance budgets `[DESIGN]`

| Operation | Target |
|---|---|
| Extension overlay present after user toggles with cached captions | p95 ≤400ms |
| Cached word lookup card | p95 ≤250ms |
| Cloud definition result | p95 ≤4s under healthy provider |
| Cloud translate batch (≤10 short segments) | p95 ≤5s, partial fallback |
| Local capture to dictation indicator | p95 ≤200ms |
| Cross-device collection sync | typical ≤10s online |
| Document extraction | async with per-page status, no arbitrary completion promise |

Targets must be tested by geography/provider and revised; they are **not** benchmarks claimed by sản phẩm tham khảo.

## 7. Extension-specific considerations

- Content script in isolated world; communicate via validated runtime messages; site adapter permission per host.
- Restrict `web_accessible_resources`; CSP compliant; avoid dynamic eval/unsafe-injection.
- DOM observer cleanup on SPA navigation; isolated UI root to reduce CSS collisions; web page must not read API tokens.
- Manifest MV3 service worker ephemeral: persist job state in extension storage and recover on wake; background work belongs server-side when needed.

## 8. Platform adapters & compliance

- Each supported video provider `capabilityMatrix = { captions, seek, speed, overlay, practice, export }`.
- Adapter tests run against legal test content with explicit rights. Provider terms vary; do not use authentication cookies to access data beyond user permissions or break media security.
- Feature flags disable broken adapters quickly without releasing a full extension update.

## 9. Reliability

- Job queue retries bounded, dead-letter introspection, idempotency keys; timeout/cancel policies.
- Provider circuit breaker prevents cascading failures; translation fallback user-visible.
- Outbox pattern for sync events after DB transactions; audit changes without raw private content.
- Backups, point-in-time restore, encrypted object storage, signed URLs with short TTL.

## 10. Deployment split

`web + API + workers + database + object storage + CDN` stages: dev/staging/prod; separate secrets; strict IAM; launch with one region and transparent cross-border processing notice if AI providers outside region.

**Nguồn công khai chỉ chứng minh chức năng, không chứng minh stack.**
