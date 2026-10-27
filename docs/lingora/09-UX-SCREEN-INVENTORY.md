# 09 — UX Information Architecture, Screens & States

**Mục đích:** Screen-level specs cho thiết kế Figma/implementation. Không yêu cầu sao chép pixel-perfect sản phẩm tham khảo hay asset có bản quyền.

## 1. Global design tokens `[DESIGN]`

- Base spacing: 4px; grid increments 8px; border radius 8/12/16; minimum touch target 44×44pt (mobile), 36×36px mouse (desktop).
- Layout adaptive: extension panel width 340–480px, learning-center content max 1200px, mobile breakpoints ≤600px; all numeric specs configurable.
- Color roles: `background`, `surface`, `elevated`, `primary`, `secondary`, `highlight-word`, `error`, `success`, `warning`; at least light/dark.
- Type: system sans or licensed font; original/translation readable at scaling 100–200%; target-language script fallback.
- Common elements: translation card, subtitle line, word chip, sentence card, provider selector, audio play, save/bookmark, quota badge (only when meaningful), job progress, empty state, privacy notice, retry.

## 2. Extension screens / overlays

| Screen ID | Name | Regions | Primary events | Main states |
|---|---|---|---|---|
| EXT-01 | Toolbar / activation | floating icon, on/off, mode, settings | activate, setMode | site supported/unsupported |
| EXT-02 | Dual subtitles | source/target lines, controls | lookup, seek, loop, save | loading, partial, ready |
| EXT-03 | Theater | backdrop, player, bilingual captions | switch, close | player missing, ready |
| EXT-04 | Read | mini player, scroll transcript, actions | select sentence, scroll, save | empty, synced, manual scroll |
| EXT-05 | Practice | current cue, exercise, feedback, progress | record/type, next | mic blocked, evaluating |
| EXT-06 | Word detail | lemma/POS/meaning/context/audio | save, copy, external dictionary | partial/error |
| EXT-07 | Grammar analysis | token highlights, grammar blocks | inspect clause, copy | parsing, parsed |
| EXT-08 | Export panel | PDF/CSV, options, export | download | working/error |
| EXT-09 | Page translate toolbar | mode, language, engine, progress | start, revert | scanning, translating, done |
| EXT-10 | Settings | languages, shortcuts, engine, domain exclusions | save | synced/pending |
| EXT-11 | Feedback | topic, text, optional screenshot | submit | draft/submitted/failed |

## 3. Learning Center screens

| Screen ID | Name | Main blocks |
|---|---|---|
| WEB-01 | Home | resume card, due count, discovery rows, subscriptions |
| WEB-02 | Discover | filter/search, video/podcast result grid |
| WEB-03 | Player | video, transcript, word detail, practice, notes |
| WEB-04 | Watch Later | cards with duration/date/action |
| WEB-05 | Vocabulary | filters to learn/known, bulk actions, import, review |
| WEB-06 | Sentence library | bilingual rows, source link, audio, practice |
| WEB-07 | Flashcard session | prompt, reveal, grade buttons, progress |
| WEB-08 | AI Talk catalog | templates, my scenes, create scenario |
| WEB-09 | AI Talk session | voice wave, chat, hint, speaking feedback |
| WEB-10 | Learning report | exercises, confidence-aware suggestions |
| WEB-11 | Settings | languages, themes, plan, devices, export/delete |
| WEB-12 | PDF/Reader list | uploads/processing/doc grid |
| WEB-13 | PDF/Reader | dual pane, navigation, context popup, AI Q&A |

## 4. Mobile screens

| Screen ID | Name | Hierarchy |
|---|---|---|
| MOB-01 | Onboard languages | native, target, skip |
| MOB-02 | Discover | topic chips + YouTube/podcast/collections |
| MOB-03 | Search | input, suggestion, categorized results |
| MOB-04 | Channel detail | follow, video/podcast list |
| MOB-05 | Bilingual Player | media upper; captions lower; bottom controls |
| MOB-06 | Caption settings | show translation, hide video, highlight, font, engine |
| MOB-07 | Word sheet | surface, lemma, pronunciation, translation, save |
| MOB-08 | Practice | cue, mic, record, scores, retry |
| MOB-09 | Summary | overview, timestamp-linked points |
| MOB-10 | Library/Watch later | saved media, words, sentences |
| MOB-11 | Review | flashcards/due stats |
| MOB-12 | Profile/plan | preferences, entitlement, privacy |

## 5. Desktop Air screens

- AIR-UI-01 Floating compact translation: draggable/anchored, shortcut hint, source/destination.
- AIR-UI-02 Word definition expanded: IPA, POS, context, save.
- AIR-UI-03 Multi-engine compare: tabs/columns 2–5 providers, select.
- AIR-UI-04 Compose: dual text editor + grammar/retranslate.
- AIR-UI-05 OCR crop overlay: drag selection and confirm.
- AIR-UI-06 Dictation toolbar: record/stop, transcript preview, insert/discard.
- AIR-UI-07 Settings: OS permissions, shortcuts, engines, history, sync.

## 6. Interaction contracts

**Word popup:** `anchor selection` → lightweight card visible ≤150ms from local cached data `[DESIGN]` → async meaning → click Save (optimistic) → toast Undo; Esc closes and focus returns logically.

**Sentence row:** timestamp + original + translation + toolbar `play/repeat/explain/save`; click row only seeks if not within action button; context menu keyboard accessible.

**AI task:** no fake fixed percentage; use stages `queued/extracting/transcribing/translating/ready`; partial results viewable when possible; cancel semantics clearly described.

**Quota gate:** show exact missing capability/quota, plan information, non-destructive CTA and close/back action.

**Empty states:** clear next action (`Start by saving a word while watching a video`), never show unexplained blank pages.

## 7. UX validation checklist

- Keyboard-only complete basic flow (activate → lookup → save → close) in extension.
- VoiceOver/TalkBack labels meaningful for all media controls; captions accessible as text.
- Contrast 4.5:1 body text where applicable; zoom 200%; reduced motion.
- Languages with RTL, CJK, long German compound nouns do not overflow.
- Loading/error/disabled/success states present for every async CTA.
- All potentially destructive actions provide undo or confirmation.

**Nguồn tham khảo trải nghiệm:** official mobile screenshots, manual, changelog. Numeric layout and navigation choices are `[DESIGN]` not exact UI audit.
