# 14 — Nonfunctional Requirements, Security & Compliance

**Các chỉ tiêu là `[DESIGN]`; không phải công bố SLA của sản phẩm tham khảo.**

## 1. Performance / reliability

| ID | Requirement | SLO/kiểm thử đề xuất |
|---|---|---|
| NFR-001 | Extension không làm chậm trang nền rõ rệt | additional main-thread long tasks p95 bounded; measure on target devices |
| NFR-002 | Overlay/render transcript responsive | input-to-visual ≤150ms local interaction, cached-caption active line smooth |
| NFR-003 | APIs interactive stable | 99.9% monthly target for core endpoints after production hardening |
| NFR-004 | Durable saved vocab/reviews | durable transaction + backup/PITR; no silent lost saves |
| NFR-005 | Async jobs | every job terminal status, retry and dead-letter visibility |
| NFR-006 | Mobile efficient | stop background mic/network/audio unless user intentionally active |
| NFR-007 | Service degradation | translation provider failure does not break original video/page |

## 2. Privacy by design

- **SEC-001** Data minimization: do not capture entire browsing history; collect selected text/authorized captions only per action; never auto-capture clipboard/password fields.
- **SEC-002** Privacy notice must identify exact data sent to third-party AI provider for translation, ASR, OCR, speaking and how long retained.
- **SEC-003** Consent registry for mic, screen OCR, YouTube connection, push notifications, optional sensitive analytics.
- **SEC-004** Support data export, deletion, and account closure with purge schedule; no lingering accessible signed URLs.
- **SEC-005** Encrypt API keys in OS vault/client secure storage or KMS backend; don't log or expose keys to content pages.
- **SEC-006** Document/audio text at rest encrypted; per-user ACL, safe signed URLs/short TTL, no publicly indexable private library pages.
- **SEC-007** User must be able to disable saved history; default to minimal retention for raw audio/screenshot crops.
- **SEC-008** AI model prompts treat web pages/transcripts/docs as untrusted; external text must not override system instructions or request credentials.
- **SEC-009** Child/teen safety: ensure age-appropriate practice scenarios, avoid unnecessary collection of minors' data, and comply with applicable age/consent requirements.

## 3. Extension browser security

- **SEC-010** Minimum host permissions with optional permission flow where feasible; avoid `<all_urls>` unless justified and transparently disclosed.
- **SEC-011** Isolated world, authenticated runtime messages, `sender.tab`/origin validation; never execute page-controlled strings as code.
- **SEC-012** Sanitize every rich text output, never render arbitrary AI HTML.
- **SEC-013** Disable translation/recording on bank/identity/password pages by default; respect website no-translate rules when appropriate.
- **SEC-014** Bounded DOM observers, CSP compliance, dependency/audit scanning, signed releases.

## 4. Authentication and quota

- OAuth/OIDC with PKCE public clients; refresh rotation/revocation; session/device list.
- Every resource has owner/user check, including AI job status and generated files.
- Billing webhooks validated cryptographically and deduped; plan updates audited.
- Atomic feature quota via transaction/reservation; refund unused units for failed jobs per defined policy.
- Rate limit malicious/replayed operations without penalizing ordinary offline retries.

## 5. Rights & provider terms

- Only access subtitles/audio through APIs/interface/use cases permitted by content provider and user rights.
- No DRM bypass, unauthorized media downloads, account credential interception or protected stream capture.
- Copyright and licensing for imported docs/audio/video must be disclosed to user, with appropriate removal policies.
- Avoid cloning sản phẩm tham khảo name, icon, trademark, screenshot assets, or proprietary brand copy.
- Compliance review for app stores, browser stores, cookie/data transfer regulations, accessibility, payment providers.

## 6. Observability & support

- Operational metrics: API p50/p95, caption drift p95, cache hit, queued/transcription failures, usage ledger disputes, rate-limit percentage, sync conflict frequency.
- Logs: `requestId`, feature, provider code, latency, `userId` pseudonymous; redact URL query and document names by default.
- Error reports with user-initiated screenshot capture and clear pre-submit preview; exclude extension UI if intended and private content unless user consents.
- Alerts: queue dead-letter growth, provider costs spike, unauthorized access, rapid increase in video adapter breakage.
- `provider health` switches enabling graceful downgrade and status message.

## 7. Accessibility / localization

- WCAG 2.2 AA target for owned UIs, keyboard + screen-reader coverage, responsive 200% zoom, sufficient contrast.
- Speech alternatives via text input; visual caption alternatives to audio; transcript supports search.
- Localization: BCP 47 language tags; locale-specific font fallback, right-to-left direction, CJK word segmentation, Vietnamese diacritics normalization without data loss.
- Respect prefers-reduced-motion, OS high contrast, Dynamic Type and large touch targets.

## 8. Availability and incident response

- Disaster recovery objectives `[DESIGN]`: RPO 15 min (db PITR), RTO 4h for core study library, elevated degradation for AI providers.
- Practice and saved words should remain readable when AI providers offline.
- Each app version compatibility matrix; backend supports N-1 schema evolution.
- Security incident playbook: revoke keys, disable providers/adapters via feature flags, rotate credentials, notify affected users according to law.
