# 13 — Gherkin-Style Acceptance & Regression Test Plan

**Định nghĩa:** Đây là hành vi kỳ vọng của sản phẩm cần phát triển `[DESIGN]`. `OBS` cho biết tính năng là công khai nhưng **không** bảo đảm chi tiết UX giống sản phẩm gốc.

## 1. Environments / fixtures

- Browsers Chrome/Edge/Firefox/Safari version được hỗ trợ. Extension có manifest/profile sạch và tài khoản free/premium.
- Test video có phụ đề thủ công EN, auto-captions EN, video không captions, caption JA/KO, same-language, có timestamps known.
- Test content YouTube legally embeddable/accessible; other sites chỉ dùng nguồn kiểm thử hợp lệ và cấu hình được hỗ trợ.
- Sample website: bài tiếng Anh nhiều heading, bài EN/VI, infinite-scroll SPA, editor contenteditable, RTL, multi-column article.
- Podcast feed public test; sample PDF digital/scanned/table/math/password-protected; fake BYOK key.
- AI stub reproducible; network throttling, airplane mode, 429, timeout, 502, malformed model JSON.

## 2. Video tests

```gherkin
Feature: Bilingual captions
  Scenario: Show translated captions while preserving timing
    Given a supported video with an allowed English subtitle track
    And the user's target language is Vietnamese
    When the user enables bilingual captions
    Then the active original segment appears with its translated counterpart
    And seeking to time T displays the segment whose interval contains T
    And playback speed changes do not alter the subtitle timeline

  Scenario: Change translation language during an inflight request
    Given translation to Vietnamese is loading
    When the user changes target language to Japanese
    Then Vietnamese-only responses must not overwrite the Japanese view
    And the original captions remain available during loading

  Scenario: No accessible subtitles
    Given captions are unavailable under the provider's permitted interface
    When the user activates captions
    Then an actionable no-captions state is shown
    And the application must not circumvent video access restrictions
```

```gherkin
Feature: Video study
  Scenario: Read mode keeps playback position
    Given the user is at 00:02:10 in bilingual mode
    When they switch to Read mode
    Then the transcript panel shows the matching active sentence
    And the playback position remains within the defined tolerance

  Scenario: Repeat sentence
    Given a selected sentence from 12.1 to 15.2 seconds
    When repeat is enabled
    Then playback loops only the sentence with a configurable short padding
    And disabling repeat restores normal playback

  Scenario: Keyboard does not hijack a text input
    Given focus is in a page's editable text field
    When the user types A S D Q R
    Then the page receives those characters
    And video sentence controls do not activate
```

## 3. Selection / full-page translation

```gherkin
Feature: Immersive translation
  Scenario: Paragraph translation preserves page behavior
    Given a page with normal paragraphs and a rich-text editor
    When the user starts bilingual full-page translation
    Then original paragraphs remain intact
    And translated paragraphs appear adjacent to matching source blocks
    And input editors remain unmodified
    And choosing Revert removes the inserted translations

  Scenario: Mixed-language page
    Given an article with English and Vietnamese paragraphs
    When target language is Vietnamese
    Then already-Vietnamese paragraphs are left unchanged
    And eligible English paragraphs translate

  Scenario: SPA DOM changed before response
    Given a paragraph translation is pending
    When the SPA rerenders that paragraph with new text
    Then an out-of-date translation must not replace the new text
```

## 4. Wordbook & sync

```gherkin
Feature: Save and review
  Scenario: Save from video with source context
    Given an English sentence is active at 00:01:28
    When the user saves a word
    Then a canonical vocabulary item exists in the user's library
    And an occurrence records original sentence and 00:01:28
    And another signed-in device can retrieve that item

  Scenario: Idempotent double save
    Given the user taps Save twice due to delayed connectivity
    When the pending mutations reach the backend
    Then only one canonical save action is created
    And duplicate network requests do not consume an extra quota unit

  Scenario: Free-tier cap
    Given the user's vocabulary quota has been reached
    When they try to save another word
    Then the app explains the current limit
    And previously saved words remain accessible
```

## 5. AI, practice, subscription

```gherkin
Feature: Speaking practice
  Scenario: Microphone permission rejected
    Given the user has not granted microphone access
    When they start shadowing
    Then the app explains why microphone access is optional
    And shows a way to continue with listening or typing
    And records no microphone input

  Scenario: Low quality recording
    Given a recording has too little recognizable speech
    When the assessment provider responds with low confidence
    Then the app offers a retry instead of a misleading low proficiency score
```

```gherkin
Feature: AI transcription and billing
  Scenario: Asynchronous transcription
    Given a source the user is permitted to process
    When the user requests AI subtitles
    Then the backend returns a stable job identifier
    And the user can continue watching
    And when complete the new track is selectable

  Scenario: Retry does not charge twice
    Given a paid transcription job was accepted
    When the same Idempotency-Key is retried
    Then the same job is returned
    And usage ledger units are applied only once

  Scenario: Provider rate limiting
    Given the model provider returns 429
    When a translation is requested
    Then the user sees a retry or permitted fallback
    And the client does not retry in a tight loop
```

## 6. Mobile/podcast

- **QA-MOB-01** Global player open from subscribed channel → captions align after foreground/background transitions.
- **QA-MOB-02** Word sheet fits 320pt width and remains accessible at 200% text size.
- **QA-MOB-03** Signed-in saved vocabulary cross-sync from extension within eventual sync budget.
- **QA-MOB-04** OAuth access revoked → new subscription sync stops and UI explains reconnect.
- **QA-MOB-05** Offline Review queues ratings once; reconnect does not wipe local learning history.
- **QA-MOB-06** Microphone interruption by phone call/music route change stops capture safely.
- **QA-MOB-07** Podcast episode removed at origin → content unavailable, no phantom cached audio.

## 7. PDF/Reader

- **QA-DOC-01** Upload malformed/non-PDF → 422, no processing charge.
- **QA-DOC-02** Password-protected doc → owner password prompt or unsupported state, no guessing attempts.
- **QA-DOC-03** Multi-column/tables: page/order reference preserved or uncertainty marked.
- **QA-DOC-04** Answer from document Q&A cites valid page/block, otherwise states evidence missing.
- **QA-DOC-05** User deletes a doc and signed upload/read link stops resolving.

## 8. Desktop Air

- **QA-AIR-01** Cross-app selection captured only after user hotkey.
- **QA-AIR-02** Input target changed while request in progress → no write, Copy result offered.
- **QA-AIR-03** Secure/password input blocked.
- **QA-AIR-04** Screenshot OCR permission blocked → no blank/trapped overlay; fallback displayed.
- **QA-AIR-05** Multiple displays/high DPI and IME composition not corrupted.
- **QA-AIR-06** Dictation cancelled → no text inserted, transient audio purged per policy.

## 9. Security / accessibility / localization

- **QA-SEC-01** Cross-user IDs in API return 404/403 without leaking existence/details.
- **QA-SEC-02** Provider-produced HTML/script appears as safe text, no execution.
- **QA-SEC-03** Invalid/expired BYOK never shown or transmitted to webpage scripts.
- **QA-SEC-04** Quota concurrent duplicate requests are atomic.
- **QA-ACC-01** All actions work via keyboard, focus restored after popup closes.
- **QA-ACC-02** Screen reader announces captions/controls meaningfully without speech floods.
- **QA-I18N-01** RTL Arabic/Persian; KO/Japanese tokens; VI combining diacritics; changing UI language does not rewrite saved content.
- **QA-PERF-01** No growing observers/event listeners across 30 same-site navigations.
- **QA-PERF-02** Memory/battery bounded in background mode; transcription always async and cancellable as permitted.

## 10. Definition of done

A feature ships only with: product requirement ID, Figma state inventory, instrumented analytics without raw texts, API contract + permission checks, 2+ negative tests, i18n labels, accessibility acceptance, documented recovery path and feature flag rollback.
