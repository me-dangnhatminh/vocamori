# 06 — ứng dụng desktop tham khảo-inspired System-wide Desktop Translation (macOS/Windows)

**Quan sát `[OBS]`:** ứng dụng desktop tham khảo 1.0 công bố 09/2026 với selection lookup, translation in place, compose, compare up to 5 engines, OCR screenshot, dictation, pronunciation and sync collection. **Đặc tả này mô tả sản phẩm tương tự, không tuyên bố stack hoặc hotkey mặc định của app thật.**

## 1. Capability matrix

- **AIR-001** Global hotkey opens quick panel. Hotkeys riêng: lookup selection, translate selection, silent replace, compose, OCR crop, dictation (remappable).
- **AIR-002** Selection translation in floating panel: source/target, text, translation, engine, copy, save, TTS, breakdown.
- **AIR-003** Input replacement: capture **only focused editable selection/user-triggered current input**, translate, preview optional, replace at caret if focused target unchanged.
- **AIR-004** Compare 2–5 engines, columns with latency/errors/model names, manual select one; one provider failing does not hide other results.
- **AIR-005** Compose long text: input, language pair, engine, rewrite/grammar suggestions, preview and `Insert Back` when original field remains accessible.
- **AIR-006** OCR crop: system screenshot permission → user drags bounding box → local OCR first; optional cloud OCR after consent. Crop discarded after extraction unless user saves it.
- **AIR-007** Dictation: push-to-talk, live transcript, punctuation/filler clean-up preview, optional translate, insert into focused field only on explicit completion.
- **AIR-008** Pronunciation practice sentence from screen; record, score words, replay sample audio.
- **AIR-009** Saved words/sentences sync with Learning Center; show local pending indicator.
- **AIR-010** Translation history searchable, delete individual/all, retention settings.

## 2. UX: floating panel

Panel anchoring around caret/selection; fall back near screen center if OS denies caret geometry. Non-modal by default, avoid covering source sentence; keyboard-first controls. Windows/high-DPI/multi-monitor aware. Close on Esc and restore focus only when safe.

### State machine for Translate in Place

`IDLE → TARGET_CAPTURED → REQUESTED → PREVIEW_READY → VALIDATING_FOCUS → COMMITTED | CANCELLED | INSERT_FAILED`.

- On capture store `appId`, `focusedElementHandle` if allowed, selection offsets/hash and bounded text snippet; no passwords/secure inputs.
- Before write: compare current app/focus and content hash; if mismatch, show `Target changed — Copy instead`.
- `Undo` available using native editing transaction where feasible; clipboard fallback requires consent and is opt-in only.

## 3. Native integration proposals `[DESIGN]`

| Platform | Likely integration category | Caveats |
|---|---|---|
| macOS | Accessibility APIs; screen recording/OCR; microphone permission; input method handling | Scoped OS permissions, explicit permission education |
| Windows | UI Automation API, clipboard fallback with notice, global shortcuts, display capture permission | UAC/admin/secure desktop excluded |

No keystroke logger, hidden monitor, global continuous transcript capture, password-field access, or silent clipboard scraping. When access is blocked, panel gives manual paste option.

## 4. Engine selection

Per-feature config: `lookupEngine`, `selectionEngine`, `composeEngine`, `voiceASR`, `ocrEngine`, `ttsVoice`. BYOK keys kept OS credential vault; server token only for cloud services; no raw keys in app logs.

## 5. Voice processing

`MIC_INACTIVE → RECORDING (visible indicator) → PROCESSING → PREVIEW → INSERT | DISCARD`.

- Post-processing modes `verbatim`, `punctuation`, `clean fillers`, `translate to target`, each explicit.
- Offline/no-network: maintain local recorded data only until user cancels or processing is complete (configurable).
- Audio may contain private information; no automatic history recording without opt-in.

## 6. Edge cases

- Secure window/password/prompt: refuse access; guide paste manually if appropriate.
- UI target disappeared/reloaded while AI responds: copy result, do not write blind.
- Hotkey collision with another app: capture configurable replacement.
- Multi-monitor, Retina/DPI, left/right RTL text, composition IME, protected browser tabs.
- 5-engine comparison returns 429 for 2 engines: show 3 successful + retry 2 if requested, quota not overcounted.

## 7. Acceptance

1. User selects text in editor → hotkey → translator opens with correct current text.
2. Target changes before response → no unexpected overwrite.
3. Password field selected → no capture/request.
4. Mic stop/cancel leads to no insertion and cleans transient recording.
5. OCR screenshot permission denied → clear fallback.
6. Saved translation card appears on web Learning Center with source type `desktop` but not private app name unless user opted in.

**Nguồn:** ứng dụng desktop tham khảo landing and official v7.9.3 changelog; reference `16`.
