# 16 — Public Sources, Evidence Ledger & Open Questions

**Research cutoff: 25/10/2026.** Sources below are official first-party pages, app stores and product changelog accessed at research time. Some pages were last updated years earlier than the October 2026 release. This is **public-surface behavior analysis**, NOT authorized decompilation or internal reverse engineering.

Source URLs have been removed during the project rename; the listed observations cannot be independently checked from this document alone. They refer to an external product, not Lingora.

## 1. Primary evidence

| Code | Source | Supports |
|---|---|---|
| S01 | External source (URL removed) | web selection/full-page translation, bilingual video, sentence segmentation, collections, listening/speaking |
| S02 | External source (URL removed) | 7.9.5 (17/10/2026) feedback, Korean lemma, full-page improvements; 7.9.4, 7.9.3, 7.8.9, 7.8.6 |
| S03 | External source (URL removed) | tiers, free/premium features, PDF/ASR quota claims, shared account |
| S04 | External source (URL removed) | mobile subscriptions, shadowing, bilingual captions, reading mode, AI summaries |
| S05 | External source (URL removed) | system-wide translation, compare up to 5 engines, dictation, OCR, pronunciation, history |
| S06 | External source (URL removed) | PDF OCR/extract to Markdown, aligned bilingual PDF, screenshot AI Q&A |
| S07 | External source (URL removed) | extension public feature overview, version 7.9.5 |
| S08 | External source (URL removed) | iOS/iPad YouTube/podcast, summary, shadowing, speech feedback |
| S09 | External source (URL removed) | Android listing: YouTube AI, channel sync, wordbook, speaking |
| S10 | External source (URL removed) | official docs index and current manual pages |

### Technical/user guide evidence

| Code | Source | Supports |
|---|---|---|
| S11 | External source (URL removed) | mode definition, subtitles/loop/lookup |
| S12 | External source (URL removed) | scroll transcript, seek on line, save words/sentences |
| S13 | External source (URL removed) | shadowing, filling, dictation, progress and ambiguity about labels |
| S14 | External source (URL removed) | PDF & CSV export, flags; SRT needs verification |
| S15 | External source (URL removed) | default and legacy shortcuts, explicit verify warnings |
| S16 | External source (URL removed) | engine categories & BYOK |
| S17 | External source (URL removed) | wordbook, free 100 words, flashcards, multiple contexts |
| S18 | External source (URL removed) | saved sentences, free 50 sentences, sync |
| S19 | External source (URL removed) | AI talk scenarios, text/voice, TTS, assessment |
| S20 | External source (URL removed) | saved video workflow |
| S21 | External source (URL removed) | asynchronous Whisper-based AI captions marketing description |
| S22 | External source (URL removed) | supported extension browser downloads |

## 2. Version-specific verified changes

- **2026-10-17 v7.9.5:** in-page feedback with screenshot, new-language requests, less intrusive hover, mixed-language page detection, Korean inflected form → lemma support.
- **2026-09-18 v7.9.4:** Vimeo, `A/S/D/Q/R` YouTube control, video word list, sense using neighboring captions, single line when same language.
- **2026-09-08 v7.9.3:** ứng dụng desktop tham khảo macOS/Windows, global translation/dictation/OCR/compare engines, learning sync; changelog claims FSRS.
- **2026-07-23 v7.9.0:** subtitle hover lookup + word-level highlighting.
- **2026-07-06 v7.8.9:** ứng dụng đọc tham khảo 1.0, books/contextual bilingual reading.
- **2026-05-29 v7.8.6:** Learning Center 2.0, YouTube/podcast player, three layouts, updated AI Talk, channel subscriptions.

## 3. Conflicts / unresolved (DO NOT state as exact parity)

| ID | Conflicting/unclear observations | Verification task |
|---|---|---|
| GAP-01 | Pricing webpage displays several plan price fields as `0`; likely dynamic rendering / unavailable price. | Inspect logged-out/logged-in price checkout by locale; do NOT hardcode any price. |
| GAP-02 | Pricing says premium ASR 40 videos/day, advanced 60; quotas may be changed without notice. | Check live plan entitlements and account quota meter. |
| GAP-03 | Older manual keyboard shows `J` for auto pause; current changelog uses `Q` and `A/S/D/R` mapping. | Open extension v7.9.5 shortcut settings; record actual default map & remap. |
| GAP-04 | Practice-mode manual has `EDITOR TODO`: method labels not verified. | Inspect current mode selector for exact set/labels. |
| GAP-05 | Export guide mentions PDF/CSV but older changelog may include SRT. | Inspect current export dialog and supported outputs. |
| GAP-06 | Play listing says podcasts coming soon; iOS listing and 2026 changelog say podcasts launched. | Test iOS & Android current build separately; verify available types/territories. |
| GAP-07 | 2023 manual says no mobile app; 2026 stores prove app exists. | Use newest source per subject and version. |
| GAP-08 | PDF marketing asserts formula/table extraction >95% without methodology. | Set independent test corpus and accuracy measure. |
| GAP-09 | Reader 1.0 refers to books but import types/EPUB DRM support not specified. | Check accepted file types, limits, book formats. |
| GAP-10 | AI subtitle page advertises 2–5 minute wait, but duration varies with queue/video length. | Measure actual async job lifecycle; don't promise ETA. |
| GAP-11 | Streaming video platform compatibility changes with host player updates. | Test each provider by version/region/rights; record capability matrix. |
| GAP-12 | Exact design system, navigation, microcopy, gestures, analytics and server tech are not publicly established. | Do live UI walkthrough; treat docs `09`–`12` as proposed implementation. |

## 4. Live audit template

```
Audit ID:
Platform/version/locale:
URL or screen:
Scenario:
Input/permission state:
Observed action sequence:
Observed response/loading/error:
Screenshot/video evidence (licensed/authorized):
Difference from proposed spec:
Severity/priority:
Proposed spec change:
Verifier/date:
```

## 5. Evidence vs implementation boundaries

- Official docs are **evidence of advertised behavior**, not proof of how provider systems are built.
- `[DESIGN]` code, schemas, thresholds, caching, privacy policies and model routing are engineering decisions suitable for an independent product.
- No source indicates access to sản phẩm tham khảo source repositories, private APIs, production credentials or confidential analytics.
- Before product launch check local data protection laws, platforms' ToS/licensing, intellectual property, and provider billing rules.
