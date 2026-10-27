# 05 — Mobile App (iOS/Android)

**Mục tiêu:** chi tiết đủ để tái dựng trải nghiệm học ngoại ngữ bằng YouTube và podcast trên điện thoại, tương đồng chức năng với ứng dụng di động tham khảo mà không sao chép thương hiệu. `[OBS]` App Store 2026 mô tả YouTube & podcast, AI captions/summaries, shadowing, pronunciation assessment; Google Play có thể có mô tả cũ nói podcast 'coming soon'. Ưu tiên ngày cập nhật/sản phẩm thật khi verify.

## 1. Navigation & screen tree `[DESIGN]`

- Bottom tabs: `Discover`, `Library`, `Review`, `Profile` (4 items). `Player` là push/fullscreen view từ Discover/Library.
- Discover: `For You`, `Subscriptions`, `YouTube`, `Podcasts`; global search.
- Library: `Watch Later`, `History`, `Words`, `Sentences`, `Downloads` (downloads chỉ media hợp lệ, không tải video bên thứ ba trái phép).
- Review: due count, flashcards, saved-sentence drills, shadowing history.
- Profile: languages, engine, caption style, plan usage, voice, privacy, about.

## 2. Onboarding & account

- **MOB-001** 3 bước: chọn `nativeLanguage`, `learningLanguage`, mục tiêu nhẹ (listen/speak/read). Có skip; thay đổi sau onboarding.
- **MOB-002** Sign-in có thể sau khi trải nghiệm discover; trước cloud save yêu cầu login. Use system auth providers phù hợp app policies.
- **MOB-003** Ask mic permission đúng lúc bắt đầu speaking, không hỏi từ splash. YouTube channel subscription sync yêu cầu OAuth scope tối thiểu và lời giải thích; có thể dùng đăng ký riêng của sản phẩm tham khảo riêng không kết nối account YouTube.
- **MOB-004** Notification opt-in riêng (new subscriptions/due reminders), mặc định off.

## 3. Discover & content

- **MOB-010** Video tiles: thumbnail, title, channel, length, language, subtitle availability (available/AI processing/none), `save`.
- **MOB-011** Search với debounce, pagination, tabs video/channel/podcast; empty + no network states.
- **MOB-012** Kết nối/sync channel subscriptions sau user grant; revoke removes future sync, không tự xóa words saved.
- **MOB-013** Podcast episode details: artwork, show notes, source, duration, play with available captions/AI transcript where lawful.

## 4. Bilingual learning player

- **MOB-020** Player controls play/pause/seek/speed, list original+translated captions, active cue highlight + progress.
- **MOB-021** View switches `[DESIGN]`: `Video + subtitles`, `Reading only`, `Practice`. `[OBS]` reading mode and hide video options được giới thiệu trên website.
- **MOB-022** Tap word: bottom sheet definition/IPA/TTS/translation/context/save; long-press sentence: translate/grammar/save/repeat.
- **MOB-023** Caption settings bottom sheet: show translation toggle, hide video toggle, word highlight toggle, font size, engine, source/target language.
- **MOB-024** AI summary: short overview + bullet points + jump timestamps (if possible), network/AI label + regenerate only on request.
- **MOB-025** When user drags scrubber, active cue seeks immediately using binary search over sorted cues; stale requests cancel.
- **MOB-026** Background audio only where platform/rights allow; on system interruption pause/resume gracefully; no bypass YouTube service rules.

## 5. Shadowing + speaking

- **MOB-030** Choose cue or sequence; loop/slow down; show source, optional translation, countdown optional.
- **MOB-031** Tap mic → permission → record only while active; distinct audio capture indicator and stop control.
- **MOB-032** POST limited recording to assessment with opt-in, or on-device ASR when available; explicit erase/retention.
- **MOB-033** Feedback: overall score (if engine supports), word/phoneme signals, example native audio, constructive suggestions, repeat.
- **MOB-034** Handle headsets, Bluetooth latency, route switches, mic interruption, zero audio, noisy background without punishing user.

## 6. Library & review

- **MOB-040** Watch Later, words, sentences share same cloud objects as extension/Learning Center.
- **MOB-041** Wordbook filter `to learn/known/due`, tap card opens detail + origin, horizontal gestures optional, never destructive swipe without undo.
- **MOB-042** Offline cache text, saved cards, due queue; online-only features clearly labeled. No implied offline streaming video.
- **MOB-043** Deep links `app://video/{id}?t=...`, `app://word/{id}`, and universal HTTPS fallback.

## 7. Monetization and UX constraints

- **MOB-050** In-app purchase links/purchase restoration conform to App Store/Play rules. Paywall accessible from gated feature, without blocking Back.
- **MOB-051** Display current quota and processing status; no falsified time remaining/AI results.
- **MOB-052** Light/dark, Dynamic Type, TalkBack/VoiceOver, captions minimum readable contrast, large touch targets.

## 8. Screen states

- Discover: loading, feed empty, no connection, age-appropriate provider rejection, search no results.
- Player: loading media, captions waiting, captions mismatch, AI job queued, partial translations, no audio, content no longer available.
- Speaking: permission denied, no mic, silence, ASR uncertain, assessment throttled, backgrounded.
- Sync: local pending, sync error, merge success, signed out.

## 9. Flows & success criteria

**A. Learn from YouTube:** open app → choose video → bilingual captions loaded → tap `sustainable` → word card → save → repeat current sentence → open Library Words. Target: ≤4 taps from active captions to saved word.

**B. Podcast shadowing:** choose episode → select sentence → playback → microphone capture → feedback → retry. User can exit without losing previously saved word cards.

**C. Subscription:** search channel → subscribe → new item appears in subscriptions → watch later.

**Acceptance:** API and UI maintain same words/contexts across app and extension; captions remain aligned across playback speed; no listening when mic permission denied; no subscription-based feed access without consent.

**Nguồn:** mobile landing, Apple App Store, Google Play, 2026 changelog.
