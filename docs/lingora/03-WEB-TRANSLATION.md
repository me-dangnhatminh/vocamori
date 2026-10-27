# 03 — Browser Webpage Translation & Word Lookup

**Tính năng quan sát:** dịch lựa chọn từ/câu, AI word definitions + part-of-speech/grammar, full-page bilingual side-by-side, dịch hover theo đoạn, highlight unfamiliar/saved words, custom translation engine. **DOM pipeline dưới đây `[DESIGN]`.**

## 1. Triggers và UX

- **WEB-001** User bôi đen text → floating icon xuất hiện gần selection, không che text, có actions `Translate`, `Explain`, `Save`.
- **WEB-002** Phân loại word vs phrase vs sentence theo whitespace/Unicode segmentation + user override.
- **WEB-003** Hover + modifier (configurable): highlight paragraph rồi hiện bản dịch, không can thiệp click/copy/typing. Changelog 7.9.5 nhấn mạnh không làm phiền editor.
- **WEB-004** Shortcut/context-menu `Translate Page`: có ít nhất 3 mode `[DESIGN]`: bilingual below paragraph, replace text, focus selected paragraph; có one-click revert.
- **WEB-005** `Pause on site`/allowlist/blocklist. Với trang nhạy cảm (banking, email, private app) chỉ xử lý khi user rõ ràng kích hoạt; mặc định không tự thu thập nội dung.

## 2. Lookup card

- **WEB-010** Header: lemma, word class, pronunciation/IPA nếu có, play TTS, chính nghĩa trong current context, alternative meanings, example from source.
- **WEB-011** Có AI explain + grammar breakdown + external dictionary link; định nghĩa không chắc chắn ghi nhãn nguồn AI.
- **WEB-012** Languages morphologically rich (Korean/Japanese/...): canonical lemma và inflected form riêng biệt; hiển thị lemma, lưu context surface form `[OBS Korean lemma v7.9.5]`.
- **WEB-013** Save idempotent `(user, lemma, lang)` có thể giữ nhiều context occurrences; undo sau save.
- **WEB-014** Keyboard accessible: Esc đóng, Tab qua controls, Enter save, copy có feedback.

## 3. Full-page translation engine `[DESIGN]`

**Input:** `DocumentSnapshot` từ DOM text nodes visible, host+path, user settings. **Không** gửi raw HTML cả trang chứa token/script/hidden fields tới provider AI.

1. Walk DOM bằng TreeWalker/adapter; skip `<script>`, `<style>`, `<code>` (optional), inputs, buttons, nav, hidden, contenteditable, no-translate, text thuộc language đích.
2. Gom node theo khối ngữ nghĩa (`p`, `li`, `blockquote`, `heading`, table cells có thể đọc), có giới hạn token.
3. Gắn stable anchor cho mỗi block và `sourceHash` để chống tráo nội dung khi SPA rerender.
4. Batch translation + cache theo `(hash, from, to, engine, version)`; stream/apply các block completed không đợi toàn page.
5. Bilingual mode: thêm shadow/root wrapper an toàn dưới paragraph, không phá semantics/selection/link target.
6. Replacement mode: giữ original in memory, cung cấp revert; nếu DOM mutate sau đó, bỏ block cũ, không replace sai element.
7. Quản lý mutation observer có debounce; không đụng iframe cross-origin hoặc shadow DOM bị đóng.

## 4. Rules / special content

- **WEB-020** Auto language detection theo khối; không dịch đoạn đã bằng ngôn ngữ user `[OBS 7.9.5]`.
- **WEB-021** Tuy nhiên không kết luận toàn bài đã là target language chỉ vì vài tên riêng/ngôn ngữ khác xuất hiện.
- **WEB-022** Twitter/X, news, tech forums có site-specific cleanup strategy; feature fallbacks khi app rerender; không giả định selector bất biến.
- **WEB-023** Rất dài → chunking, rate limiting; textarea form/sensitive fields excluded; edit mode không bị dịch hai lần.
- **WEB-024** Chế độ dịch từ: highlight learned words trong nội dung mà không phá link hoặc copy.

## 5. Settings

`nativeLanguage`, `learningLanguage`, `sourceLanguageAutoDetect`, `engineByFeature`, `hoverShortcut`, `selectionPopupEnabled`, `translationMode`, `highlightSavedWords`, `excludedDomains`, `includeCodeBlocks` (off default), `theme`, `fontScale`, `externalDictionaryUrl`.

## 6. Error/UI cases

- `NO_TEXT_SELECTED`, `SELECTION_TOO_LONG`, `UNSUPPORTED_ELEMENT`, `CONTENT_CHANGED`, `LANGUAGE_UNCERTAIN`, `RATE_LIMIT`, `AUTH_REQUIRED`, `PROVIDER_TIMEOUT`, `CAPABILITY_UNAVAILABLE`.
- Popup không thể mở trên browser internal pages/restricted sites: giải thích lý do và không retry vô hạn `[OBS]`.
- Giải quyết direction RTL, CJK segmentation, ligatures, non-breaking space, emoji/surrogate pairs, screen readers.

## 7. Privacy & security

- Translation request chỉ gửi text user đã chủ động chọn hoặc page blocks khi user bật full-page.
- Redact secrets dạng token/key/email nếu user bật privacy filter; dùng local rules trước AI. `[DESIGN]`
- BYOK dùng secret store riêng, không inject key vào content page/world; extension messaging validated origin/sender.
- Render provider text dưới dạng textContent/sanitized markdown, không allow raw script/HTML.

## 8. Acceptance

- Dịch bài gồm EN + đoạn VI: EN translated, VI giữ nguyên.
- Trang có editor rich text: hover không giành focus/nhân đôi văn bản.
- Bật/tắt translation 20 lần không có node leak/double translation.
- Popup hiển thị lemma Korean từ surface form, lưu correct canonical form.
- Widget không tràn viewport ở mobile browser / 200% zoom.

**Nguồn:** official website, Chrome extension listing, changelog 7.9.5, custom engine manual (`16`).
