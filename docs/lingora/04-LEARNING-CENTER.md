# 04 — Learning Center, Collections, Flashcards & AI Talk

**Quan sát `[OBS]`:** Learning Center 2.0 (05/2026), YouTube/podcast searchable subscriptions, bilingual player, wordbook/sentence book, watch later, practice/flashcards, AI Talk. Website manual: free lưu 100 từ / 50 câu; flashcards free, AI Talk Premium. Changelog Air nêu sync FSRS; không khẳng định FSRS dùng ở mọi module.

## 1. IA đề xuất `[DESIGN]`

`Home/Discover | Learning Player | Subscriptions | Watch Later | Vocabulary | Sentences | Review | AI Talk | Progress | Settings/Billing`.

- **LEARN-001** Homepage hiển thị Continue Learning, Daily Review, subscribed channel updates, shortcut word lookup.
- **LEARN-002** Discover: search YouTube video/channel, podcast feed; filter language/topic/length/source; preview availability and transcript status.
- **LEARN-003** Subscriptions: subscribe/unsubscribe, sort new episodes, unread badges; tránh tự động gửi push/email nếu chưa opt-in.
- **LEARN-004** Watch Later: thumbnail/title/duration/date/saved count, play/share/remove, sort by saved date; persisted cross-device.

## 2. Collections

### Vocabulary
- **LEARN-010** Danh sách `to learn`, `known`, optional `archived`; row word/lemma, IPA, POS, meaning, source example, audio, saved date.
- **LEARN-011** Save from video/web/PDF/mobile/Air; canonicalize `(lemma, language)` và lưu nhiều `occurrences` (mỗi ngữ cảnh trỏ nguồn riêng).
- **LEARN-012** Import CSV: preview columns, validate language/dedup, report conflicts and invalid rows; export CSV/JSON `[DESIGN]`.
- **LEARN-013** Batch mark known/delete/move/undo; không xóa occurrences khác khi 1 save duplicated.
- **LEARN-014** Flashcard front/back customizable (word→meaning, reverse, cloze context); keyboard shortcuts optional.

### Sentences
- **LEARN-020** Save original sentence + translated version, language pair, source URL/ts/paragraph anchor, tags and created time.
- **LEARN-021** View bilingual row, audio playback, review, practice, remove; link source if still available.
- **LEARN-022** Multiple translations per original preserve engine version; keep chosen preferred translation.

### Video/podcast player
- **LEARN-030** 3 viewing layouts `[OBS]` (exact names need verify), speed/loop/auto-pause, shadowing pronunciation evaluation, subtitle export.
- **LEARN-031** Resume position + current language/engine + practice state persist; re-check transcript permission/rights on resumed content.
- **LEARN-032** Podcast RSS metadata: `feedId`, GUID, episode audio canonical URL, publish time; do not scrape paywalled audio or bypass provider controls.

## 3. Spaced repetition `[DESIGN]`

- **LEARN-040** Each card maintains `state: new|learning|review|relearning`, `dueAt`, `stability`, `difficulty`, `reps`, `lapses`, `lastReviewedAt`.
- **LEARN-041** When user rates `Again/Hard/Good/Easy`, scheduler computes next due; use a documented FSRS implementation or simpler SM-2 for P0, do not claim same algorithm sản phẩm tham khảo uses.
- **LEARN-042** Review prompt hides meaning, accessible reveal, record latency optional; protect against accidental double submission.
- **LEARN-043** Offline reviews stored with UUID and client timestamp; merge into ordered review log on sync; don't silently override progress.
- **LEARN-044** Daily target/streak strictly optional; encourage flexible study habits, no shaming; speak/listen exercises remain accessible outside streak.

## 4. AI Talk

- **LEARN-050** Scenario templates (restaurant, travel, school, discussion, interview) + `My Scenarios`; roles, objectives, target language, difficulty (e.g. CEFR-inspired but non-diagnostic), phrase hints.
- **LEARN-051** Guided/follow-up mode vs free-dialogue mode `[OBS]`; users choose input voice or typing, AI speaks replies by TTS.
- **LEARN-052** Session state `setup → permission → turn taking → live feedback → report`; controls Pause/Mute/End/Restart.
- **LEARN-053** For every user turn: ASR transcript editable, AI reply, optional better phrasing, pronunciation/fluency signal when supported; expose uncertainty.
- **LEARN-054** AI guardrails: age-appropriate educational scenarios, no fabricated personal authority/relationships, safety moderation before TTS; user can report hallucination.
- **LEARN-055** Role switching, difficulty adjustment, shadowing/preview and session assessment report `[OBS changelog 7.8.6]`.
- **LEARN-056** Reports summarize practice attempts and illustrative language suggestions, not objective standardized exam scores.

## 5. User settings & billing

- **LEARN-060** Native/target/UI language, themes, voice, engine preferences, keyboard map, account, active devices, privacy/export/delete controls.
- **LEARN-061** Entitlements central: `canUseAITranscription`, `maxSavedWords`, `maxSavedSentences`, `monthlyPdfPages`, `dailySummaries`, `monthlyAITokens`, `canUseAITalk`.
- **LEARN-062** Server enforces quotas atomically, frontend shows remaining credits and purchase CTA where applicable; free data stays readable on plan expiration.

## 6. Synchronization

- **LEARN-070** Optimistic saves local first + queue; on failure retry with jitter, mark pending if offline.
- **LEARN-071** Every mutation includes `clientMutationId`, `entityVersion`; deletes soft-delete for at least recovery window `[DESIGN]`.
- **LEARN-072** Conflicts: independent tags union, scalar last-write with audit, review log append-only; user-edit text conflict needs explicit reconciliation.
- **LEARN-073** Real-time sync optional; eventual consistency target ≤10s when online, with pull-on-focus as fallback `[DESIGN]`.

## 7. Edge cases

- Saved source deleted/region unavailable → content snippet retained per user permission, source labeled unavailable.
- Same lemma with different meanings → one word card with multiple sense examples; user can split sense if needed.
- Changing learning language → filter decks instead of changing lang on existing items.
- Trial expired during practice → complete session gracefully (policy-defined), gate new sessions.
- Guest→account merge must avoid duplicate words/sentences.

## 8. Acceptance tests

1. Save word in extension; vocabulary shows same lemma, original sentence and seek timestamp.
2. Offline mark known then online sync; record not reverted.
3. Import file with duplicate lines produces dedup report.
4. Flashcard `Again` updates due date once (idempotency).
5. AI Talk microphone denied → text-mode remains available.
6. Free cap reached → clear upgrade information, existing words not deleted.

**Nguồn:** manual practice words/sentences/AI Talk/watch-later; changelog 7.8.6/7.9.3; pricing.
