---
id: FEAT-005
title: YouTube Learning Studio, Curated/Imported Captions & Extension HUD
type: feature-spec
status: draft
owner: product
version: 1.0.1
last_reviewed: 2026-12-13
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - ADR-005
related_docs:
  - FEAT-002
  - FEAT-003
  - DOC-TRACE-001
---

# FEAT-005: YouTube Learning Studio, Curated/Imported Captions & Extension HUD

The Studio route delegates to `features/learning-center/YouTubeStudio.tsx`. The Extension isolates main-player lifecycle, overlay rendering and drawer interactions under `content/youtube/`. The handoff validates the same caption-transfer bounds on both sides and remains partial, owner-scoped, tab-bound and expiring.

## 1. Metadata

- **Feature ID**: `FEAT-005`
- **Status**: `draft` (retrospective specification of verified implementation)
- **Implementation State**: `existing`
- **Evidence Level**: `observed`
- **Owner**: `product` / `extension`

## 2. Feature Overview

Provides interactive video-based language learning across two complementary surfaces:

1. **Web YouTube Studio (`/learning/youtube` & `/learning/youtube/[id]`)**: Embeds the YouTube IFrame Player alongside a synchronized transcript sidebar, bundled NASA WebVTT tracks, a client-side SRT/VTT/timestamped transcript importer (`localStorage`), clickable word lookup/save, sentence saving, and **Watch**, **Shadowing** (with microphone recording and Web Speech API transcription), and **Dictation** practice modes.
2. **Chrome Extension YouTube Overlay (`apps/ext/src/content/youtube/index.ts`)**: Activates only on a valid `/watch?v={id}` page after locating the main `ytd-watch-flexy #movie_player`. It reads that player's live `.ytp-caption-segment` nodes and attaches the existing Shadow DOM bilingual/multilingual subtitle box, a playback and practice toolbar, keyboard shortcuts (`A`, `S`, `D`, `Q`, `R`, `B`), and an interactive Drawer (`Shadowing`, `Dictation`, `30-cue History`) inside the player. Preview cards, adjacent players, miniplayer, and Picture-in-Picture are excluded.

## 3. Goal

Enable learners to study real YouTube videos with synchronized bilingual/multilingual subtitles, interactive word/sentence capture, and active listening/speaking exercises without scraping private YouTube APIs from the server.

## 4. Actors and Permissions

- **Anonymous Extension User**: Can use all Extension YouTube HUD, caption translation, word lookup, sentence saving (queued locally), Shadowing, and Dictation features on valid YouTube `/watch?v={id}` pages with a detected main player.
- **Authenticated User (`authenticated`)**: Can access `/learning/youtube` and `/learning/youtube/[id]` on the Web app, save custom transcripts in `localStorage` isolated by `user.id`, and save words into the selected Deck and timestamped sentences to Supabase.

## 5. Scope

- Web YouTube Catalog (`/learning/youtube/page.tsx`, `youtube-recommendations.ts`) and Studio (`/learning/youtube/[id]/page.ts`, `YouTubePlayer.tsx`, `youtube.ts`).
- Caption parsing, validation, binary-search cue selection (`captions.ts`), and per-user `localStorage` persistence (`transcript-storage.ts`).
- Web Shadowing audio/speech capture hook (`use-shadowing-recorder.ts`) and token alignment/scoring (`packages/shared/src/practice/index.ts`).
- Extension YouTube content script (`apps/ext/src/content/youtube/index.ts`).

## 6. Out of Scope

- Automatic server-side or client-side fetching of YouTube captions for arbitrary video URLs in the Web Studio (`BR-YT-001`, `ADR-005`).
- Acoustic phoneme/pronunciation scoring in Shadowing mode (only text transcript similarity is evaluated).
- Syncing user-imported `.srt`/`.vtt` files to Supabase PostgreSQL (stored in browser `localStorage`, max 8 tracks per user).

## 7. Preconditions

- On Web Studio: User is signed in; video has either a curated catalog VTT (`l_hKP_WhKi4`, `pcOxhdu5gh8`) or user-imported captions.
- On Extension (`www.youtube.com/watch?v={id}`): The video ID is valid, the main `ytd-watch-flexy #movie_player` and its `<video>` are present, and the overlay offers CC controls even before the first line. Caption exercises require that player to emit native `.ytp-caption-segment` nodes. Lingora remains inactive in preview cards, miniplayer, and Picture-in-Picture.

## 8. Functional Requirements

- **`REQ-016`**: Provide `/learning/youtube` catalog (5 videos, 2 NASA ready-to-practice VTTs), URL/ID validation (`youtubeWatchUrl`), and client-side SRT/VTT/timestamped transcript preview, editing, validation, and `localStorage` persistence (`MAX_SAVED_TRANSCRIPTS = 8`).
- **`REQ-017`** applies the [Studio playback and practice requirements](../../product/requirements.md#watching-and-practicing-with-captions). Use `cueIndexForStudyTime` to synchronize the selected cue and prepare nearby translations. The [practice evaluation](../../../packages/shared/src/practice/index.ts) aligns words and gives the attempt an accuracy score from 0 to 100. Similarities of at least 0.88 count as correct and those from 0.72 to below 0.88 as close. Shadowing suggests up to five words to practice.
- **`REQ-018`**: Render Shadow DOM captions, HUD, and Drawer only on a valid YouTube watch page with the detected main player, supporting CJK/Latin word segmentation (`segmentCaptionTokens`), keyboard shortcuts (`A`/`S`/`D`/`Q`/`R`/`B`), and `open-caption-word` lookup. All playback, caption, and capture operations use that same player.
- **`REQ-025`**: Transfer a partial, bounded snapshot of captions already observed in a YouTube tab to the assigned Web Studio tab on explicit user action. The source remains the rendered DOM; caption endpoints are never requested.

## 9. Business Rules

- **`BR-YT-001`** applies the [caption source and import limits](../../product/requirements.md#captions-and-site-access) to both import and draft validation. Check cue order and duration before applying the edited track.
- **Timestamped Text Inference (`captions.ts:60-87`)**: When pasting plain lines starting with timestamps (e.g., `0:04 A sentence`), `parseTimestampedText` infers `end` time as `min(startMs + 4000, nextStartMs)` (at least `startMs + 1`) and marks `inferredEnd: true` for user review before applying.
- **Browser transcript quota.** Apply the [browser track limit](../../product/requirements.md#captions-and-site-access) separately for each user. A replacement of the same track does not consume an additional slot.
- **Extension Shadow DOM Invariant (`youtube.ts`)**: In `#lingora-extension-root`, `box` (`.caption`) MUST remain `shadow.children[1]` with exactly two children (`.original`, `.translation`).
- **`BR-YT-002` — Main Watch Player Ownership**: The Extension may read `.ytp-caption-segment`, hide native CC, control playback, capture history, and transfer cues only from the valid watch page's main `ytd-watch-flexy #movie_player`. Preview/adjacent players, miniplayer, and Picture-in-Picture are never sources. Native CC is hidden only while the Lingora caption or deliberate dictation mask is visible, and is restored whenever Lingora is hidden, disabled, navigating, or cannot fit.
- **`BR-YT-003` — Player-Anchored Overlay & Video Isolation**: The existing Shadow DOM host is attached inside the main player and positioned within its video frame, above visible YouTube controls. Geometry is recalculated for resize, scroll, theater/fullscreen changes, and player replacement. A navigation/player/video change invalidates outstanding translation callbacks and resets per-video cue history/capture before accepting the next video's cues.

## 10. Main Flows

1. **Web Studio Watch & Lookup Flow (`/learning/youtube/[id]`)**:
   - Loads saved user transcript from `localStorage` if present; otherwise loads curated NASA VTT if `recommendation.transcriptPath` exists.
   - Every `500ms`, polls `player.getCurrentTime()`, handles cue boundary auto-pause / loop, and updates `activeIndex` via `cueIndexForStudyTime(cues, currentTimeMs)`.
   - Prefetches `/api/translate` for `cues.slice(max(0, activeIndex - 1), activeIndex + 2)` in `targetLanguage` (plus `secondaryLanguage` for `activeIndex` when `languageMode === "multilingual"`).
   - Saving a cue without an available translation requests one on demand. A failed translation is reported and the sentence is not saved; retry remains available.
   - Clicking a word token (`segmentCaptionTokens`) pauses playback, opens the portal popover (`lookupWord`), queries `/api/dictionary` + `/api/translate` in parallel, and allows saving the word to `/api/words` under the selected active Deck with `?t=<seconds>` in the URL.
   - The popover uses shared `Select` and `Button` controls. Studio owns the Deck preference update, lookup request, and save feedback.
2. **Web Studio Shadowing & Dictation Flow**:
   - In **Dictation** mode, `hideAnswer` masks the cue via `<DictationMask />` (`·` for unrevealed letters, showing typed letters as `is-typed` / `is-mismatch` and revealing whole words when the lightbulb hint button is clicked). Submitting calls `evaluateDictationAttempt(cue.sourceText, attempt)`.
   - In **Shadowing** mode, `useShadowingRecorder` pauses the video, captures microphone audio via `MediaRecorder` (`navigator.mediaDevices.getUserMedia`) and speech-to-text via `SpeechRecognition` / `webkitSpeechRecognition`, allows playing back the user's recorded voice (`playOwnRecording`), and evaluates the transcript via `evaluateShadowingAttempt(cue.sourceText, attempt)`.
3. **Extension YouTube Overlay Flow (`content/youtube/index.ts`)**:
   - `MutationObserver` calls `scanCaptions()` on `requestAnimationFrame`. The main video's `timeupdate` also checks for missed changes. During navigation the overlay prefers the visible watch tree matching the URL and the main video element.
   - CC status follows the native button and actual lines. After eight seconds of playback without a first line, or twenty seconds between lines, the learner can retry CC or open YouTube settings to choose the original language. These thresholds indicate a delay, which can include silence. Seeking resets the wait. Retry uses the current player's CC switch and only switches it back on after observing the off state. No automatic retries or track requests run in Lingora. The overlay gives way to the native settings menu.
   - Runs only for a valid `/watch?v={id}` page with a detected main `ytd-watch-flexy #movie_player`; preview and adjacent players are ignored. Reads `.ytp-caption-segment` only inside that player, hides only that player's `.ytp-caption-window-container` while Lingora captions/dictation masking are visible, segments words into buttons, requests `translate-caption` (and secondary translation if `multilingual`), and appends to the current video's `cueHistory` (up to 30 cues).
   - Attaches the existing Shadow DOM host inside the main player. The caption/HUD are constrained to the video frame (maximum caption width 980px and minimum 8px inset), the HUD remains a horizontally scrollable single row on narrow players, and the lesson panel fits beside the picture when space permits. Narrow players use a scrollable drawer above the caption. Resize, scroll, theater/fullscreen, and player replacement trigger layout recalculation; insufficient space hides Lingora and restores native CC.
   - The HUD and practice drawer use shared study tokens in the existing Shadow DOM stylesheet. The caption box stays at child index 1 with exactly two caption lines.
   - `yt-navigate-start`, `yt-navigate-finish`, and `popstate` suspend/rebind the overlay. Changing video/player invalidates late translation callbacks and resets history/captured cues so Studio receives only the current video's observed captions.
   - Learn opens the lesson on the current watch page. Watch mode keeps replay, save and settings beside Learn. The settings control exposes speed, subtitle mode, auto-pause, looping and the optional Studio transfer. On wide players, closing the panel removes the temporary video sizing overrides.
   - With no observed lines, the learner can turn on available CC or repeat a five- or ten-second passage. Seeking outside the range, receiving the first caption, closing the lesson or navigating away ends that loop. No audio is recorded. The overlay stays hidden during ads.
   - History lists observed cues with their playback times. Searching source text or its translation leaves the query intact when captions arrive or disappear. Select a row to replay, or choose Dictation or Shadowing on the row to pause and practice that cue.
   - The selected exercise keeps its own draft, replay time and save target until the learner switches cues or exits. Enter checks a typed attempt and a second Enter advances to the next eligible line in timestamp order, wrapping to earlier lines if needed. The final action resumes playback. Ctrl+Enter or Command+Enter replays the selected line, Shift+Enter inserts a line break and Escape returns to the list. A second Escape exits the lesson. Dictation displays the remaining masked text inside the typing field. Only the draft is editable, copied and graded. A hint shows the initial of the next unstarted word. Reveal gives no score. Extension Shadowing evaluates a typed transcript without recording audio. Review filters the retained lines to those with a latest score below 100%. Score and progress are local to these lines and reset when the corresponding history is cleared.
   - Clicking a caption word pauses the video before opening its lookup card.
   - Saving a caption retries a missing or failed translation before sending the captured text and timestamp; a failed retry reports the error without saving an empty translation.

## 11. Alternative Flows

- **Graceful Degradation When Microphone / Speech Recognition Is Unavailable (`use-shadowing-recorder.ts`, `page.tsx:504`)**: If `getUserMedia` or `SpeechRecognition` is unsupported or denied, Shadowing mode falls back to allowing the learner to type their spoken transcript into the input field to compare against the cue.

## 12. Edge Cases

- **Overlapping or Gapped Cue Timestamps (`captions.ts:132-160`)**: `cueIndexAtTime` uses binary search and picks the latest-starting active cue when timestamps overlap; `cueIndexForStudyTime` keeps the previous cue selected during silent gaps between captions (and selects cue `0` during the lead-in before the first caption).
- **Seeking via `?t=` Query Parameter (`page.tsx:207`)**: Opening `/learning/youtube/{id}?t=42` (e.g., from `SavedSentencesLibrary`) automatically seeks the embedded YouTube player to `42s` once ready.

## 13. Error Handling

- Invalid YouTube URL/ID: `"Enter a valid YouTube video URL or ID."`
- Invalid SRT/VTT/Timestamp input: `"Transcript is too large (200,000 characters maximum)."`, `"Transcript has more than 500 captions."`, `"Invalid caption near line X: timestamps must increase."`, `"No valid SRT or VTT captions found."`
- YouTube IFrame Player error: `"YouTube player did not load."` (15s timeout) or `"YouTube cannot play this video (code X)."`

## 14. Acceptance Criteria

- **`AC-005-01` (`observed`)**: **Given** an arbitrary input string to `youtubeWatchUrl(input)`, **When** the input is a valid 11-char ID or an allowlisted YouTube URL (`watch`, `shorts`, `live`, `embed`, `v`, or `youtu.be`), **Then** it returns `https://www.youtube.com/watch?v={id}`, and returns `null` for any other host or malformed ID.
- **`AC-005-02` (`observed`)**: **Given** a user saving a 9th transcript track in `saveTranscript(localStorage, userId, track)`, **When** the 8-slot quota (`MAX_SAVED_TRANSCRIPTS = 8`) is exceeded, **Then** the oldest track for that `userId` is evicted and `{ evictedCount: 1, totalSaved: 8 }` is returned without affecting any other user's saved transcripts.
- **`AC-005-03` (`observed`)**: **Given** a Japanese or Chinese caption without spaces on YouTube, **When** `segmentCaptionTokens(text, language)` runs, **Then** it uses `Intl.Segmenter` (`granularity: "word"`) to split word tokens into clickable lookup buttons while preserving non-word punctuation as text nodes.
- **`AC-005-04` (`observed`)**: **Given** a learner in Dictation mode (either in Web Studio or Extension YouTube Drawer), **When** Dictation mode is active and unsubmitted, **Then** both source and translated caption lines are hidden/masked until checked or exited.
- **`AC-005-05` (`observed`)**: **Given** a playing YouTube video, **When** a learner activates a caption word, **Then** playback pauses before the shared lookup card opens. A pending page selection check from the same gesture leaves the card open.
- **`AC-005-06` (`observed`)**: **Given** observed captions on a YouTube watch tab, **When** the learner opens Studio, **Then** the assigned tab receives a partial transcript at the current position, with estimated timings and without replacing an existing track automatically. The handoff is scoped to the tab and account and expires after 15 minutes.

- **`AC-005-07` (`observed`)**: **Given** the Web Studio mode picker at the checked viewport widths, **When** its menu opens, **Then** its three choices are stacked vertically in a readable menu. On narrow screens, the menu expands below the toolbar and leaves the playback controls and sidebar reachable. Escape dismisses it and returns focus to the trigger when focus is inside the menu.
- **`AC-005-08` (`observed`)**: **Given** the Web Studio subtitle settings at the checked desktop and mobile viewports, **When** the menu opens, **Then** it fits within the viewport without horizontal overflow.
- **`AC-005-09` (`observed`)**: **Given** the YouTube catalog, **When** a learner submits a valid YouTube URL or video ID, **Then** the Studio opens for that video; malformed input displays an error without navigation.

- **`AC-005-10` (`observed`)**: **Given** a learner typing into an editable control, including within a Shadow DOM, **When** a YouTube shortcut key is pressed, **Then** the Extension does not execute the shortcut.
- **`AC-005-11` (`observed`)**: **Given** a Japanese or Chinese cue without spaces, **When** a learner submits a shadowing or dictation attempt, **Then** scoring aligns segmented words; where word segmentation is unavailable, CJK characters are compared individually.
- **`AC-005-12` (`implemented`)**: **Given** a YouTube Home, Search, recommendation, or adjacent preview player with native CC enabled, **When** preview captions change, **Then** Lingora does not mount a HUD/subtitle, hide native CC, control playback, capture cues, or request translation.
- **`AC-005-13` (`implemented`)**: **Given** a valid `/watch?v={id}` page with a main `ytd-watch-flexy #movie_player` and another player elsewhere in the document, **When** the main player emits CC, **Then** Lingora reads only the main player's cue and all playback controls target that player's `<video>`; miniplayer and Picture-in-Picture remain inactive.
- **`AC-005-14` (`implemented`)**: **Given** a watch player in normal, theater, fullscreen, or narrow layout, **When** Lingora captions/HUD are visible, **Then** the host is inside the player, the caption and HUD remain within its video bounds with at least 8px side inset, the caption width is at most 980px, and the HUD is one horizontally scrollable row above visible YouTube controls. Long bilingual captions wrap and are height-limited; drawers scroll within remaining space.
- **`AC-005-15` (`implemented`)**: **Given** YouTube navigates from video A to video B in the same tab or replaces its player, **When** navigation begins and the new player becomes ready, **Then** Lingora is hidden during transition, stale A translation callbacks are ignored, and History/Studio transfer contain only B cues.
- **`AC-005-16` (`implemented`)**: **Given** Lingora is disabled, hidden for insufficient player space, navigating, in miniplayer/PiP, or has lost its main player, **When** Lingora stops displaying captions or a dictation mask, **Then** the main player's native CC is restored and no unrelated player's CC is changed.

- **`AC-005-17` (`observed`)** Studio identifies the scope of video-wide transcript removal and requires confirmation for account removal. A failed cloud deletion keeps the track available and allows retry. A saved-items failure can be retried from the lesson sidebar without leaving the player.

- **`AC-005-18` (`observed`)** The Extension History drawer exposes keyboard-operable caption rows. Escape closes a focused drawer and restores focus to its opener.

- **`AC-005-19` (`observed`)**: **Given** active Dictation or Shadowing in the Extension, **When** playback reaches a caption gap or another cue, **Then** the input, focus, selection and score stay with the original cue. Replay seeks to that cue's observed time, including timestamp zero. The learner can explicitly choose the current caption to start a fresh attempt. Closing, switching practice modes, or navigating away ends the active exercise.

- **`AC-005-20` (`observed`)** Studio assigns the localized player label to the YouTube iframe after initialization. The player’s mounting element has no accessible name. The Copy and Save button labels meet WCAG AA text contrast on the current transcript row.

- **`AC-005-21` (`observed`)** **Given** a focused seek slider, **When** End seeks to the video end and YouTube reports that playback ended, **Then** Studio shows the duration as the elapsed time, moves the slider to its maximum, and updates the active caption. Seeking away or replaying resumes tracking the player's time.

- **`AC-005-22`** Given the [English and Vietnamese language choice policy](../../product/requirements.md#product-constraints), when the learner configures caption or import languages, only those languages can be selected. With both in use there is no third distinct language for a new multilingual configuration. Existing transcript languages and saved multilingual configurations remain usable.
- **`AC-005-23`** Given observed captions, History shows up to 30 timestamped lines, newest first. Search covers source and translation and stays open during gaps. A late translation updates only its own retained row in the same player and language configuration. History offers replay and direct practice for each row.
- **`AC-005-24`** Given a selected line, Dictation hides the answer until the learner checks or reveals it. The learner types into the dots in one field. As the draft changes, the remaining dots follow the current word and reappear on deletion. Hints and punctuation shown by the guide stay out of the draft. Reveal gives no score and retry restores the full mask. Shadowing compares a typed transcript. Saving during practice uses the selected line and timestamp. Keyboard entry remains isolated from player shortcuts.
- **`AC-005-25`** Given observed cue times, A and D seek to the previous or next observed time with a four-second fallback outside the observed range. Replay and looping support timestamp zero. A blurred translation can be revealed by keyboard or click and resets on the next cue.
- **`AC-005-26`** Learn opens a lesson inside the watch player. A wide player makes room for a panel beside the video. Smaller players use the existing drawer. Closing the lesson or leaving the player restores the video geometry. Only an explicit Studio action opens another page.
- **`AC-005-27`** The current video’s retained lines show practice results and allow filtering to retry missed lines. Learners can continue to another observed cue after grading. Revealing alone earns no progress. Scores stay with their cue during replay and are dropped with the session.
- **`AC-005-28`** Growing caption fragments in a short time window keep one starting time in History. A changed cue cannot overwrite a pinned draft. Ads do not contribute lesson lines. With no captions, learners can request CC through the player when available or repeat a five- or ten-second segment without creating a transcript.

- **`AC-005-29`** Given a main watch player with CC off, the learner can enable it from the toolbar or lesson. With CC on and playback advancing without lines, the learner can retry or open YouTube settings. Disabled controls, ads and stale players cannot be toggled. A late rendered line resumes capture and translation with the current lesson intact. An enabled switch alone never creates a cue.

## 15. Related API/Data Contracts

- OpenAPI: `POST /api/translate`, `POST /api/dictionary`, `POST /api/words`, `POST /api/sentences` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- Extension Messages: `translate-caption`, `open-caption-word`, `save-caption-sentence` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@lingora/shared` (`linguistics`, `practice`, `constants`)
- YouTube IFrame Player API (`https://www.youtube.com/iframe_api`)

## 17. Implementation References

- `apps/web/src/app/learning/youtube/page.tsx`
- `apps/web/src/features/learning-center/YouTubeStudio.tsx`
- `apps/web/src/features/learning-center/YouTubePlayer.tsx`
- `apps/web/src/features/learning-center/youtube-learning.css`
- `apps/web/src/features/learning-center/youtube.ts`
- `apps/web/src/features/learning-center/youtube-recommendations.ts`
- `apps/web/src/features/learning-center/captions.ts`
- `apps/web/src/features/learning-center/transcript-storage.ts`
- `apps/web/src/features/learning-center/use-shadowing-recorder.ts`
- `apps/web/public/lessons/nasa-creating-a-black-hole.vtt`
- `apps/web/public/lessons/nasa-how-light-carries-information.vtt`
- `apps/ext/entrypoints/youtube.content.ts`
- `apps/ext/src/content/youtube/index.ts`
- `apps/ext/src/content/youtube/captions.ts`
- `apps/ext/src/content/youtube/drawers.ts`
- `apps/ext/src/content/youtube/lesson.ts`
- `apps/ext/src/content/youtube/player.ts`
- `apps/ext/src/content/youtube/overlay.css`
- `apps/ext/src/content/youtube/overlay-styles.ts`

## 18. Test References

- [YouTube player tests](../../../apps/web/src/features/learning-center/__tests__/YouTubePlayer.test.tsx) verify the localized iframe label and the unlabeled mounting element.
- [Studio component tests](../../../apps/web/src/features/learning-center/__tests__/YouTubeStudio.test.tsx) cover an ended player that reports its prior playback time, the exact duration seek, and seeking away from the end. The [live Chromium comparison](../../operations/product-engineering-audit.md#studio-seek-slider-end-key) covers native keyboard behavior.
- `scripts/testing/browser/test-audit-layout-browser.ts` (Chromium style fixture for menu layout at 320, 375, 390, 768, 1,024, and 1,440 px, including hit testing of mobile playback controls)
- `apps/ext/tests/learning-center.test.ts` (including YouTube shortcuts in editable Shadow DOM paths)
- `apps/ext/tests/cross-surface.test.ts` (handoff validation and isolation)
- [Shared word card regression](../../../apps/ext/tests/extension.test.ts) exercises a caption lookup with a queued page selection check.
- `apps/ext/tests/extension.test.ts` (`"caption translation, saving with context, and caption removal"`, `"YouTube preview cards are ignored and watch captions are scoped to the main player"`, `"late translations cannot cross YouTube video changes, Back navigation, or Studio transfers"`, `"Lingora restores native CC when the main player is too small, minimized, or in Picture-in-Picture"`, `"background translates only valid YouTube caption requests"`, `"caption word opens the shared web card only for a valid YouTube tab"`)
- `scripts/testing/browser/test-phase-2a-browser.ts` (shared Studio Deck controls and packaged Extension preview-card isolation, primary-player anchoring, scoped HUD styles, caption structure, responsive geometry, History filtering, Dictation focus and draft continuity, and video-change isolation)
- `packages/shared/tests/shared.test.ts` (Tests 5 & 6)
- `supabase/tests/cloud_transcripts_and_sentence_srs.sql` (eight-track quota, account isolation and sentence-review replay with disposable SQL fixtures)

## 19. Known Gaps

- A [December 16 CC recovery check](../../operations/traceability.md#verification-history) confirmed that the player can still return an empty response after a learner requests a retry. Lingora cannot supply original text when YouTube renders no lines. The reason for the empty response remains unknown.

- Studio still traverses account pages when loading saved items. Requests are isolated and cancellable. A video-scoped API read remains a performance follow-up.
- Live Studio playback and controls passed in Chromium with the bundled NASA caption track. Live Extension acceptance still requires two successive native captions and draft-continuity verification. On recheck, YouTube returned HTTP 429 for native caption requests in the Extension and a clean browser profile even with the English track selected. A later Chromium run also received HTTP 429 without a retry deadline. The [local retest and evidence](../../operations/product-engineering-audit.md#extension-live-caption-availability) include the separate passing Dictation and Shadowing fixture. Web microphone testing remains open. See the [live browser evidence](../../operations/product-engineering-audit.md#live-youtube-playback-and-captions).

- The catalog URL form and Studio speech fallback are exercised in `scripts/testing/browser/test-phase-2a-browser.ts` against a local Supabase stack; URL parsing also has Node coverage. The Extension player-scope and geometry checks use controlled Chromium fixtures. On 2026-12-16 Chromium attached the Extension to the main player on both NASA videos and played each for 23 seconds. CC was already enabled for the black hole video and was selected for the light video. Neither player exposed caption segments during those intervals. On a further black hole video check, the browser observed HTTP 200 for the player’s native CC request, CC remained enabled at 24 seconds and no caption segments appeared. Two BBC lessons and the TED talk in the catalog also played with CC enabled and no rendered segments in the observed window. The cause was unconfirmed. A controlled test synchronized the bundled NASA track to real YouTube playback with mocked translations, covering the pinned draft and review flow independently of native CC availability.
- Imported transcripts are stored in browser `localStorage` and synced through the authenticated transcript API when available. The API and browser each cap storage at eight tracks. See [CONFLICT-020](../../governance/conflicts.md#conflict-020-transcript-sync-specification-drift) for the lifecycle discrepancy.
- Importing more than 500 cues or duplicate start times remains subject to [`CONFLICT-011`](../../governance/conflicts.md#conflict-011-transcript-import-limits-in-remediation-plan).

## 20. Open Questions

- Should user-imported transcripts eventually be stored in a Supabase table or storage bucket so learners can access their custom video lessons across multiple browsers?
