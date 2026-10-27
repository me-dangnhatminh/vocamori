# 17 — Hướng dẫn dùng bộ specs với AI Coding Agent

## Mục tiêu

Triển khai **sản phẩm học ngoại ngữ độc lập, tương tự về năng lực** theo các specs trong thư mục này. Không sao chép tên thương mại, giao diện đồ họa độc quyền, tài sản, mã nguồn, khóa hoặc endpoint riêng của sản phẩm tham khảo; không vượt DRM/giới hạn nền tảng.

## Prompt khởi động (copy vào coding agent)

> Bạn là technical lead kiêm senior full-stack engineer. Hãy đọc theo thứ tự `00-README.md`, `01-PRD-AND-SCOPE.md`, `10-SYSTEM-ARCHITECTURE.md`, `11-DATA-MODEL.md`, `12-API-CONTRACTS.md`, `14-NONFUNCTIONAL-SECURITY.md`, rồi module specs của sprint hiện tại. Đừng giả định đây là công nghệ thật của sản phẩm tham khảo; các điểm `[DESIGN]` là lựa chọn đề xuất. Trước khi code, xuất: (1) scope sprint, (2) file tree, (3) database migrations, (4) API contracts, (5) states/happy & failure flows, (6) test plan liên kết requirement IDs. Sau đó triển khai vertical slice end-to-end có dữ liệu giả/test fixture, không chỉ UI tĩnh. Đảm bảo quyền riêng tư, legal video access, i18n, accessibility, idempotency, error recovery. Không hardcode tier price/quota; dùng server entitlements. Kết thúc bằng test evidence, các TODO chưa chứng thực và chỉ rõ những gì chưa làm.

## Vertical slices khuyến nghị

### Slice 1 — Core
1. `users/preferences/entitlements` API & database.
2. `vocab_items + occurrences`, saved sentences.
3. Web Learning Center words table + simple flashcard.
4. Automated E2E: save→sync→review.

### Slice 2 — YouTube extension
1. MV3 shell + content script mount/unmount.
2. Allowed captions adapter + fixture provider.
3. Overlay source/translated line and seek synchronization.
4. Context lookup card + Save action.
5. Network failure/same language/input-focus tests.

### Slice 3 — Mobile
1. Discover YouTube/podcast metadata with approved APIs.
2. Bilingual player + word sheet + Watch Later.
3. Shadowing mic permission + stub assessment.
4. Synced library + offline review.

### Slice 4 — AI upgrade
1. Provider abstraction with mock engine; add configured commercial engines afterward.
2. Async caption transcription with rights check and quota ledger.
3. Summary/grammar/word explain.
4. Evaluations + failure instrumentation.

## PR merge checklist

- [ ] Requirement ID in PR description and linked acceptance test.
- [ ] Happy path and at least 2 negative cases.
- [ ] Server authorization/entitlement validated.
- [ ] No secrets/raw audio/page text in logs.
- [ ] All external text HTML escaped/sanitized.
- [ ] Accessibility labels and keyboard/touch controls.
- [ ] State for loading/empty/partial/error/retry.
- [ ] English/Vietnamese and one CJK fixture tested.
- [ ] App works without paid AI provider via mocks/fallback.
- [ ] Feature flag and safe rollback path.

## Minimum definition of a working MVP

A user can (1) create account, (2) activate **allowed** subtitles for a YouTube test video, (3) see a synchronized bilingual segment, (4) look up + save a word with sentence context, (5) open Learning Center on another device and (6) review that exact word. A functional vertical slice is more valuable than 20 nonfunctional screenshots.
