---
id: FEAT-005
title: YouTube Learning Studio, Curated/Imported Captions & Extension HUD
type: feature-spec
status: draft
owner: product
version: 1.0.1
last_reviewed: 2026-12-20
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
- On Extension (`www.youtube.com/watch?v={id}`): The video ID is valid, the main `ytd-watch-flexy #movie_player` and its `<video>` are present, and the overlay offers CC controls even before the first line. Caption exercises use the player’s native `.ytp-caption-segment` nodes or the matching watch page’s visible transcript. VocaMori remains inactive in preview cards, miniplayer, and Picture-in-Picture.

## 8. Functional Requirements

- **`REQ-016`**: Provide `/learning/youtube` catalog (5 videos, 2 NASA ready-to-practice VTTs), URL/ID validation (`youtubeWatchUrl`), and client-side SRT/VTT/timestamped transcript preview, editing, validation, and `localStorage` persistence (`MAX_SAVED_TRANSCRIPTS = 8`).
- **`REQ-017`** applies the [Studio playback and practice requirements](../../product/requirements.md#watching-and-practicing-with-captions). Use `cueIndexForStudyTime` to synchronize the selected cue and prepare nearby translations. The [practice evaluation](../../../packages/shared/src/practice/index.ts) aligns words and gives the attempt an accuracy score from 0 to 100. Similarities of at least 0.88 count as correct and those from 0.72 to below 0.88 as close. Shadowing suggests up to five words to practice.
- **`REQ-018`**: Render Shadow DOM captions, HUD, and Drawer only on a valid YouTube watch page with the detected main player, supporting CJK/Latin word segmentation (`segmentCaptionTokens`), keyboard shortcuts (`A`/`S`/`D`/`Q`/`R`/`B`), and `open-caption-word` lookup. All playback, caption, and capture operations use that same player.
- **`REQ-025`**: Transfer a partial, bounded snapshot of captions already observed in a YouTube tab to the assigned Web Studio tab on explicit user action. The source remains the rendered DOM; caption endpoints are never requested.

## 9. Business Rules

- **`BR-YT-001`** applies the [caption source and import limits](../../product/requirements.md#captions-and-site-access) to both import and draft validation. Check cue order and duration before applying the edited track.
- **Timestamped Text Inference (`captions.ts:60-87`)**: When pasting plain lines starting with timestamps (e.g., `0:04 A sentence`), `parseTimestampedText` infers `end` time as `min(startMs + 4000, nextStartMs)` (at least `startMs + 1`) and marks `inferredEnd: true` for user review before applying.
- **Browser transcript quota.** Apply the [browser track limit](../../product/requirements.md#captions-and-site-access) separately for each user. A replacement of the same track does not consume an additional slot.
- **Extension Shadow DOM Invariant (`youtube.ts`)**: In `#vocamori-extension-root`, `box` (`.caption`) MUST remain `shadow.children[1]` with exactly two children (`.original`, `.translation`).
- **`BR-YT-002` — Main Watch Player Ownership**: The Extension scopes live `.ytp-caption-segment`, native CC visibility and playback to the main `ytd-watch-flexy #movie_player`. While enabled, it can automatically use the visible official transcript panel in the same watch tree for that video. History and transfers include only lines encountered at the main player’s media time. Preview/adjacent players, miniplayer, and Picture-in-Picture are never sources. Native CC is hidden only while the VocaMori caption or deliberate dictation mask is visible, and is restored whenever VocaMori is hidden, disabled, navigating, or cannot fit.
- **`BR-YT-003` — Player-Anchored Overlay & Video Isolation**: The existing Shadow DOM host is attached inside the main player and positioned within its video frame, above visible YouTube controls. Geometry is recalculated for resize, scroll, theater/fullscreen changes, and player replacement. A navigation/player/video change invalidates outstanding translation callbacks and resets per-video cue history/capture before accepting the next video's cues.

## 10. Main Flows

1. **Web Studio Watch & Lookup Flow (`/learning/youtube/[id]`)**:
   - Loads saved user transcript from `localStorage` if present; otherwise loads curated NASA VTT if `recommendation.transcriptPath` exists.
   - Every `500ms`, polls `player.getCurrentTime()`, handles cue boundary auto-pause / loop, and updates `activeIndex` via `cueIndexForStudyTime(cues, currentTimeMs)`.
   - Prefetches `/api/translate` for `cues.slice(max(0, activeIndex - 1), activeIndex + 2)` in `targetLanguage` (plus `secondaryLanguage` for `activeIndex` when `languageMode === "multilingual"`).
   - Saving a cue without an available translation requests one on demand. A failed translation is reported and the sentence is not saved; retry remains available.
   - Clicking a word token (`segmentCaptionTokens`) pauses playback, opens the portal popover (`lookupWord`), queries `/api/dictionary` + `/api/translate` in parallel, and allows saving the word to `/api/words` under the selected active Deck with `?t=<seconds>` in the URL.
   - The popover uses the shared [Word Card](../../../packages/learning-ui/src/lookup/WordCard.tsx) with Translation and Definitions tabs. Studio has no local reading notes editor. The Extension caption preview and web page highlights share the [compact word view](../../../apps/ext/src/content/web/word-card.ts). Studio owns the Deck preference update, lookup request, and save feedback. After 15 seconds without confirmation, the popover releases the Save button and asks the learner to check the Deck before retrying. A delayed response cannot finish a subsequent attempt. Only a [confirmed word count](../FEAT-003-vocabulary-decks-and-sync/spec.md#14-acceptance-criteria) marks the lookup saved.
2. **Web Studio Shadowing & Dictation Flow**:
   - In **Dictation** mode, `hideAnswer` masks the cue via `<DictationMask />` (`·` for unrevealed letters, showing typed letters as `is-typed` / `is-mismatch` and revealing whole words when the lightbulb hint button is clicked). Submitting calls `evaluateDictationAttempt(cue.sourceText, attempt)`.
   - In **Shadowing** mode, `useShadowingRecorder` pauses the video, captures microphone audio via `MediaRecorder` (`navigator.mediaDevices.getUserMedia`) and speech-to-text via `SpeechRecognition` / `webkitSpeechRecognition`, allows playing back the user's recorded voice (`playOwnRecording`), and evaluates the transcript via `evaluateShadowingAttempt(cue.sourceText, attempt)`.
3. **Extension YouTube Overlay Flow (`content/youtube/index.ts`)**:
   - `MutationObserver` calls `scanCaptions()` on `requestAnimationFrame`. The main video's `timeupdate` also checks for missed changes. During navigation the overlay prefers the visible watch tree matching the URL and the main video element.
   - CC status follows the native button and actual lines. After eight seconds of playback without a first line, or twenty seconds between lines, the learner can retry CC or open YouTube settings to choose the original language. These thresholds indicate a delay, which can include silence. Seeking resets the wait. Explicit CC actions use the current player's English or Vietnamese settings menu to prefer a matching direct track. A retry can select a matching auto-generated track. Translated pairs are excluded. When the requested track is already active and no alternative exists, retry switches CC back on only after observing the off state. The initial automatic pass waits for a matching video ID and loaded metadata in a visible tab. It tries a matching direct track and then a matching generated track if available. Manual CC and source controls take precedence for the session. The Extension does not change the interface language. It never repeatedly toggles CC. The overlay gives way to the native settings menu.
   - If CC does not supply lines, the enabled Extension tries the visible transcript automatically. With translation ahead enabled, Auto can also try that panel once while native CC remains live. Background preparation switches only when a valid timed segment covers the current position. Opening Subtitles can load the visible track even when preparation is off or playback is paused. The learner can also select it manually. Both paths use the video description or an already open panel. The watch tree must match the current URL and main player. Reject filtered panels, out-of-order times and strongly detected language mismatches. Keep at most 10,000 segments and one million characters in memory. Use binary search on the main video time. The next start bounds the segment, capped at 30 seconds. Estimate the last end from its text length and video duration. Only encountered lines enter practice history and the optional Studio handoff. The selected translator can receive upcoming lines within the bounded window below. The learner can switch back to live CC. During native CC replay a previously observed interval can bridge missing text after a seek until live text returns or CC turns off.
   - Runs only for a valid `/watch?v={id}` page with a detected main `ytd-watch-flexy #movie_player`; preview and adjacent players are ignored. Reads `.ytp-caption-segment` only inside that player, hides only that player's `.ytp-caption-window-container` while VocaMori captions/dictation masking are visible, segments words into buttons, requests `translate-caption` (and secondary translation if `multilingual`), and appends to the current video's `cueHistory` (up to 30 cues).
   - Attaches the existing Shadow DOM host inside the main player. The caption/HUD are constrained to the video frame (maximum caption width 980px and minimum 8px inset), the HUD remains a horizontally scrollable single row on narrow players, and the lesson panel fits beside the picture when space permits. A second shadow host places the same lesson in the watch page’s right column or below the video when available. Side Panel keeps captions in the player and offers focused practice from Subtitles, leaving metadata and recommendations in normal flow. Focus Mode expands the same lesson to the viewport and can place the reading area or timed Dictation below the picture. In fullscreen or without a suitable slot the player makes room beside the picture or uses a scrollable drawer above the caption. Resize, scroll, theater/fullscreen, and player replacement trigger layout recalculation; insufficient space hides VocaMori and restores native CC.
   - The HUD and practice drawer use shared study tokens in the existing Shadow DOM stylesheet. The caption box stays at child index 1 with exactly two caption lines.
   - `yt-navigate-start`, `yt-navigate-finish`, and `popstate` suspend/rebind the overlay. Changing video/player invalidates late translation callbacks and resets history/captured cues so Studio receives only the current video's observed captions.
   - On players at least 600 × 230 CSS pixels with a compatible control bar, a VocaMori button appears immediately before CC or Settings. The watch toolbar yields to the button during watching and learning. Language, source, speed, auto-pause and More tools are grouped under Language and playback. With a docked lesson and no integrated button, the lesson header provides access to tools. Its menu keeps the current caption readable and offers Learn, replay, save, language pair, caption source, display, speed and auto-pause. More tools opens the existing toolbar for looping, caption position and Studio transfer. Narrow players and unrecognized bars retain the watch toolbar, which fades when idle.
   - Turning VocaMori off in this menu restores native captions. The button can reopen it. Visibility, source and language overrides last for the current player session. Changing the source language starts a new caption history. Language changes are locked during exercises and while unfinished drafts remain. Speed, subtitle mode and auto-pause use existing preferences. Learn opens on the current watch page. Closing the lesson removes temporary video sizing overrides.
   - With no observed lines, the learner can turn on available CC or repeat a five- or ten-second passage. Seeking outside the range, receiving the first caption, closing the lesson or navigating away ends that loop. The passage loop uses playback only. The overlay stays hidden during ads.
   - History lists observed cues with their playback times. Search exposes the recent, saved and review filters. Down from the search field focuses the first match. Up and Down navigate visible rows. Hovering or focusing a row exposes its practice actions. The bookmark saves that row without changing playback. Searching source text or its translation leaves the query intact when captions arrive or disappear. Select a row to replay, or choose Dictation or Shadowing on the row to pause and practice that cue.
   - The mode selector offers Subtitles, Dictation and Shadowing. During practice, Back returns to the list and Subtitles resumes playback. Learners can start on a retained line or wait for the first visible line with CC enabled. Unfiltered practice advances chronologically. When no later line is known, the player listens for up to eight seconds of video for the next caption. The learner may stop this search, retry, or return to Watch. Automatically discovered lines can grow before the learner starts a draft. A selected history entry remains pinned.
   - Both exercises use the media clock in [practice-playback.ts](../../../apps/ext/src/content/youtube/practice-playback.ts). They pause at an observed end, a gap or a change of line independently of the watch auto-pause setting. Without a known end the safety limit is six to twelve seconds of video, scaled by word count. Listen more plays up to five more seconds. Pauses and buffering consume no media time. There is no default deadline for the response.
   - Shadowing supports keyboard practice without a microphone using the arrow keys. Optional hands-free mode waits three to fifteen seconds after a detected boundary according to the length of the sample or a learner-selected interval. A safety stop waits for manual input. Text comparison, microphone use, hiding the tab or leaving practice cancels hands-free progression. Original then mine plays the selected sample followed by the local recording.
   - Selecting an exercise replays its line and pauses at the observed boundary. Slow playback lasts for one replay. The exercise keeps its own replay time and save target. Unchecked, unrevealed drafts are retained by line and mode in session history. Enter checks a typed attempt and a second Enter advances. Skip keeps an unfinished draft without scoring. Filtered exercises use retained lines and can return to earlier ungraded or missed lines. At video end Finish returns to the list. Ctrl+Enter or Command+Enter replays the selected line. Adding Shift slows this replay. Shift+Enter inserts a line break and Escape returns to the list. Escape dismisses an open search before closing the lesson. Dictation displays the remaining masked text inside the typing field. Only the draft is editable, copied and graded. A hint shows the initial of the next unstarted word. Reveal gives no score. Extension Shadowing offers recording and playback for self-comparison. Only the optional typed transcript receives a score. A trusted record click requests microphone access for the YouTube origin. Cancel discards the current recording or ignores a pending grant and releases any late stream. Capture stops after 30 seconds, when the tab is hidden, when playback starts or when leaving the exercise. The clip stays in memory. Replacing the recording or leaving the line releases its playback URL. Review filters the retained lines to those with a latest score below 100%. Score and progress are local to these lines and reset when the corresponding history is cleared.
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
- **`AC-005-04` (`observed`)**: **Given** a learner in Dictation mode (either in Web Studio or Extension YouTube Drawer), **When** Dictation mode is active and unsubmitted, **Then** the source is masked and translation is hidden by default until checked, revealed or exited. Extension learners may explicitly enable the translation hint.
- **`AC-005-05` (`observed`)**: **Given** a playing YouTube video, **When** a learner activates a caption word, **Then** playback pauses before the shared lookup card opens. A pending page selection check from the same gesture leaves the card open.
- **`AC-005-06` (`observed`)**: **Given** observed captions on a YouTube watch tab, **When** the learner opens Studio, **Then** the assigned tab receives a partial transcript at the current position, with estimated timings and without replacing an existing track automatically. The handoff is scoped to the tab and account and expires after 15 minutes.

- **`AC-005-07` (`observed`)**: **Given** the Web Studio mode picker at the checked viewport widths, **When** its menu opens, **Then** its three choices are stacked vertically in a readable menu. On narrow screens, the menu expands below the toolbar and leaves the playback controls and sidebar reachable. Escape dismisses it and returns focus to the trigger when focus is inside the menu.
- **`AC-005-08` (`observed`)**: **Given** the Web Studio subtitle settings at the checked desktop and mobile viewports, **When** the menu opens, **Then** it fits within the viewport without horizontal overflow.
- **`AC-005-09` (`observed`)**: **Given** the YouTube catalog, **When** a learner submits a valid YouTube URL or video ID, **Then** the Studio opens for that video; malformed input displays an error without navigation.

- **`AC-005-10` (`observed`)**: **Given** a learner typing into an editable control, including within a Shadow DOM, **When** a YouTube shortcut key is pressed, **Then** the Extension does not execute the shortcut.
- **`AC-005-11` (`observed`)**: **Given** a Japanese or Chinese cue without spaces, **When** a learner submits a shadowing or dictation attempt, **Then** scoring aligns segmented words; where word segmentation is unavailable, CJK characters are compared individually.
- **`AC-005-12` (`implemented`)**: **Given** a YouTube Home, Search, recommendation, or adjacent preview player with native CC enabled, **When** preview captions change, **Then** VocaMori does not mount a HUD/subtitle, hide native CC, control playback, capture cues, or request translation.
- **`AC-005-13` (`implemented`)**: **Given** a valid `/watch?v={id}` page with a main `ytd-watch-flexy #movie_player` and another player elsewhere in the document, **When** the main player emits CC, **Then** VocaMori reads only the main player's cue and all playback controls target that player's `<video>`; miniplayer and Picture-in-Picture remain inactive.
- **`AC-005-14` (`implemented`)**: **Given** a watch player in normal, theater, fullscreen, or narrow layout, **When** VocaMori captions/HUD are visible, **Then** the host is inside the player, the caption and HUD remain within its video bounds with at least 8px side inset, the caption width is at most 980px, and the HUD is one horizontally scrollable row above visible YouTube controls. Long bilingual captions wrap and are height-limited; drawers scroll within remaining space.
- **`AC-005-15` (`implemented`)**: **Given** YouTube navigates from video A to video B in the same tab or replaces its player, **When** navigation begins and the new player becomes ready, **Then** VocaMori is hidden during transition, stale A translation callbacks are ignored, and History/Studio transfer contain only B cues.
- **`AC-005-16` (`implemented`)**: **Given** VocaMori is disabled, hidden for insufficient player space, navigating, in miniplayer/PiP, or has lost its main player, **When** VocaMori stops displaying captions or a dictation mask, **Then** the main player's native CC is restored and no unrelated player's CC is changed.

- **`AC-005-17` (`observed`)** Studio identifies the scope of video-wide transcript removal and requires confirmation for account removal. A failed cloud deletion keeps the track available and allows retry. A saved-items failure can be retried from the lesson sidebar without leaving the player.

- **`AC-005-18` (`observed`)** The Extension History drawer exposes keyboard-operable caption rows. Escape closes a focused drawer and restores focus to its opener.

- **`AC-005-19` (`observed`)**: **Given** active Dictation or Shadowing in the Extension, **When** playback reaches a caption gap or another cue, **Then** the input, focus, selection and score stay with the original cue. Replay seeks to that cue's observed time, including timestamp zero. The learner can explicitly switch to the current caption. Closing, switching practice modes, or navigating away ends the active exercise.

- **`AC-005-20` (`observed`)** Studio assigns the localized player label to the YouTube iframe after initialization. The player’s mounting element has no accessible name. The Copy and Save button labels meet WCAG AA text contrast on the current transcript row.

- **`AC-005-21` (`observed`)** **Given** a focused seek slider, **When** End seeks to the video end and YouTube reports that playback ended, **Then** Studio shows the duration as the elapsed time, moves the slider to its maximum, and updates the active caption. Seeking away or replaying resumes tracking the player's time.

- **`AC-005-22`** Given the [English and Vietnamese language choice policy](../../product/requirements.md#product-constraints), when the learner configures caption or import languages, only those languages can be selected. With both in use there is no third distinct language for a new multilingual configuration. Existing transcript languages and saved multilingual configurations remain usable.
- **`AC-005-23`** Given live CC alone, Subtitles shows up to 30 timestamped lines, newest first. Search covers source and translation and stays open during gaps. A late translation updates only its own retained row in the same player and language configuration. History offers replay and direct practice for each row.
- **`AC-005-24`** Given a selected line, Dictation hides the answer until the learner checks or reveals it. By default the learner types into the dots in one field. As the draft changes, the remaining dots follow the current word and reappear on deletion. Hints and punctuation shown by the guide stay out of the draft. Reveal gives no score and retry restores the full mask. Shadowing compares a typed transcript. Saving during practice uses the selected line and timestamp. Keyboard entry remains isolated from player shortcuts.
- **`AC-005-25`** Given observed cue times, A and D seek to the previous or next observed time with a four-second fallback outside the observed range. Replay and looping support timestamp zero. Seeking away in Watch ends the active loop. Auto-pause waits for the next natural caption boundary, including after seeking into a gap. A blurred translation can be revealed by keyboard or click and resets on the next cue.
- **`AC-005-26`** Learn opens the lesson on the current watch page. The lesson prefers the right column, then space below the video, with an in-player layout for fullscreen or limited space. Closing the lesson or leaving the player restores the video geometry. Only an explicit Studio action opens another page.
- **`AC-005-27`** The current video’s retained lines show practice results and allow filtering to retry missed lines. Learners can continue to another observed cue after grading. Revealing alone earns no progress. Scores stay with their cue during replay and are dropped with the session.
- **`AC-005-28`** Growing caption fragments in a short time window keep one starting time in History. A changed cue cannot overwrite a pinned draft. Ads do not contribute lesson lines. With no captions, learners can request CC through the player when available or repeat a five- or ten-second segment without creating a transcript.

- **`AC-005-29`** Given a main watch player with CC off, the learner can enable it from the toolbar or lesson. With CC on and playback advancing without lines, the learner can retry or open YouTube settings. Disabled controls, ads and stale players cannot be toggled. A late rendered line resumes capture and translation with the current lesson intact. An enabled switch alone never creates a cue. When manual CC is delayed, offer the official transcript on the video even with the integrated toolbar hidden. Only a trusted action may switch sources. Hide the offer on speech, a seek that resets the wait, or entry into practice. If the transcript is unavailable, route the learner to the lesson’s caption options.

- **`AC-005-30`** When the right column disappears, the same lesson moves with the draft, focus and selection intact. Minimize restores native CC and suspends learning shortcuts. Reopening restores the watch controls.
- **`AC-005-31`** Learners can filter recently saved lines and return to unfinished attempts by line and mode within the last 30 retained cues. Slow replay restores the configured speed. Returning to Watch after reviewing past lines restores the original watch time when it lies ahead. Forward practice keeps the later position.
- **`AC-005-32`** Shadowing requests the microphone only on an explicit record action. Denial leaves text comparison usable. A late grant after exit releases its tracks. The learner can play back a local clip of up to 30 seconds before leaving the line. Audio alone receives no score.

- **`AC-005-33`** Given either exercise with watch auto-pause off, playback stops at an observed end, a new line or a gap. Growing fragments stay together. Missing or stalled captions trigger a bounded pause in media time. Replay, slow replay and an explicit extension of the listening window keep the draft.
- **`AC-005-34`** Given unfiltered practice, advancing or skipping moves forward in the same mode, including past the last retained line. The learner can stop the search for the next line. Missing captions and video end leave a visible recovery action. Enter checks and advances Dictation. Control or Command with Enter replays and adding Shift slows the replay.
- **`AC-005-35`** Given Shadowing, the learner can practice without a microphone, advance with Right Arrow or activate the focused Next button with Enter, or explicitly enable a timed speaking interval. Recording and text comparison suspend automatic progression. A recorded clip can follow the original for comparison. Exiting releases timers and audio.

- **`AC-005-36`** Given an explicit CC action, select an available direct track for the configured learning language in the current player's English or Vietnamese settings menu. Exclude automatic translations. A retry may use a matching auto-generated track. Do not click stale controls after navigation or during ads.
- **`AC-005-37`** Given a learner request and a matching main watch tree, use the visible timestamped transcript for that video even when CC produces no lines. Seeking updates the current line. Previous and Next follow adjacent timestamps even across unseen segments. No bulk translation or automatic persistence occurs. Switching back to CC, changing video or disabling the Extension releases the timeline.

- **`AC-005-38`** Given VocaMori enabled and a loaded main video with a matching watch ID, automatically prefer matching direct CC, then matching auto-generated CC, then the visible official transcript. Do not change the YouTube display language, select translated pairs, override a learner’s manual CC choice, or retry indefinitely. Cancel stale work on navigation, ads, disable or source changes. Expose recovery when all available sources fail.

- **`AC-005-39`** Given a main watch player with room in its control bar, show a single VocaMori button beside CC or Settings and hide the separate watch toolbar. The keyboard-accessible menu opens Side panel or Focus mode directly and provides replay, save, visibility, language, source and playback controls. Escape returns focus, outside interaction dismisses the menu and control replacement restores a single entry. In narrow or unsupported layouts the existing toolbar remains available. Ads, disabled state, player removal and navigation must not leave a stale control.

- **`AC-005-40`** Given a working caption source and a docked or integrated lesson, available lines appear below a single mode row. Filters appear with search. The separate toolbar stays hidden until tools are requested. Saving an earlier line uses its own timestamp without seeking or duplicating a pending or completed save.
- **`AC-005-41`** Given a multiline draft, the mask shares the native field's bounds and scroll position. Checking a short line keeps the primary action in place. Incorrect words are marked in context. Escape returns focus to the retained line, then dismisses any active search. Follow the remaining exit order in AC-005-48.
- **`AC-005-42`** Given practice in progress, scrubbing outside the sample or search window pauses playback and keeps the draft. Seeking during a speaking turn cancels automatic advancement. Canceling a recording or a pending microphone request releases tracks, including any late grant. Closing practice preserves forward progress.

- **`AC-005-43`** On a playing timed track, prepare up to ten upcoming primary translations. Start with 15 seconds at normal speed, adapt to latency and playback rate within 5–45 seconds, allow two simultaneous requests and cache up to 1,000 successes per player. Drop queued work on seek, suspend preparation during practice, ads, pause, hidden states or original-only viewing, and back off for 15 seconds on failure. A late result cannot replace a different cue. With only live CC, combine rolling additions for 180 ms with a 700 ms ceiling.
- **`AC-005-44`** Watch shows complete available lines, marks saved words and offers saved-only hover lookup. Study enables pause after 300 ms and lookup for all words after 400 ms. Leaving the word and quick card for 200 ms resumes only playback paused by that hover. Clicking pins the shared card and keeps the player paused. Listen conceals both rows until reveal. The advanced controls persist independently.
- **`AC-005-45`** Use the longest contiguous saved phrase and optional stored forms for the selected language pair. Refresh on vocabulary and account changes. Retrieve definitions only on interaction. Given a timed line, default Karaoke keeps all words visible and interactive while color advances through each word with media time, including after seeking. Offer mint, sky and rose with separate light and dark inks. Preserve translation color, saved underlines and hover focus. When gradual display is selected, estimate word progress within a timed segment. For live captions show the available text and accent actual additions.
- **`AC-005-46`** Subtitles can search, replay, save and start practice from the entire eligible timed track. Mount only visible and nearby rows plus a focused row. Indicate the active segment without taking keyboard focus. Keep one previous line in view when both rows fit, respect reduced motion and jump directly after distant seeks. Wheel, touch, scrollbar or keyboard exploration suspends follow until explicitly resumed. Search results remain stationary during playback. Keep header controls outside the list and the settings menu above centered captions.
- **`AC-005-47`** Given bilingual captions, when a learner opens a word, keep the card interactive in the active fullscreen layer and prefer space above both lines. Resize long cards and restore the page layer on exit. Escape closes the open word card and leaves the lesson in place.

- **`AC-005-48`** Selecting Focus mode or explicitly starting practice activates [focused layout](../../../apps/ext/src/content/youtube/focus.css). Keep the native video container sized to the player even if its absolute video child contributes no height. Keep the same player and hide surrounding content without removing the official transcript. Show native playback errors and keep practice paused when a visible error prevents a sample. On narrow screens stack the panel below the video. Back to panel and the return arrow leave Focus Mode without closing the lesson. Close ends the lesson. Escape dismisses nested controls first, exits practice to focused Subtitles, returns to Side Panel, then closes the lesson. Back to panel and the return arrow also leave an active exercise, retaining the selected line, drafts and scores. Release the layout on navigation, disable and fullscreen transitions. Fullscreen uses the existing in-player controls. In wide Focus Mode or a wide split player, show a stable reading area below the picture for full bilingual, original or multilingual captions. Keep YouTube's seek bar and use the existing player, replay, lookup, speed and save actions. When the reading area wraps, adjacent punctuation stays with its word and outside the lookup button. The estimated reading guide uses the fraction of media time elapsed in the segment and relative word lengths. Progress, current word and whole-line modes are independent of saved-term underlines. Live CC without segment timing has no estimated word progression. Dragging across words in either direction in the reading area opens the existing word card for a valid phrase within one line. Reject selections across punctuation.
- **`AC-005-49`** On a timed transcript select two lines in either order to repeat the inclusive range. Cancel on explicit stop, outside seek, lesson exit or source change. Vocabulary indexes available lines on demand, counts each term once per cue, and shows timestamps to replay without adding unseen cues to transfer history. The list renders batches of 40 terms and 20 timestamps per expanded term.
- **`AC-005-50`** Dictation supports a continuous field and word boxes. Keep unchecked drafts on the selected cue across switches. Space advances, strict checking can block an incorrect word, Tab remains available and IME confirmation never submits. The first hint provides an initial, the next reveals that word. Report assisted correct words separately without changing the existing alignment score. On wide timed lessons mask the selected transcript row as well. Optional local keystroke sounds use Web Audio. See [practice preferences](../FEAT-007-user-preferences-and-learning-overview/spec.md).

- **`AC-005-51`** The reading area groups playback, time and A–B controls separately from speed, translation, saving and Dictation. Keep the native seek bar. Offer adjustable follow position, reading highlights, font size, theme and optional duplicate captions in Watch. In timed Dictation the learner can repeat a range starting at the selected line. Hide digits as well as letters and preserve the draft when switching styles.
- **`AC-005-52`** Keep the selected Shadowing cue and its transcript row in sync. Let learners hide the original and toggle translation separately. While the practice area has keyboard focus, Space controls the sample, arrows step through cues and Enter toggles a supported microphone. Respect focused controls and text entry. Keep takes local and disposable, with playback, deletion, optional waveform and sequential sample comparison. Only a submitted text attempt generates [text alignment feedback](../../../apps/ext/src/content/youtube/spoken-feedback.ts). Show changes for the same cue and offer estimated phrase replay or full sentence replay for live captions.
- **`AC-005-53`** Given a watch page with a usable right column, when Learn opens, then Side Panel precedes recommendations without resizing the video or hiding the surrounding page. Use the space below the video for single-column and theater layouts. Switching layouts while watching preserves the player, clock, play state, caption source, selection and search. Returning to Side Panel from practice pauses the sample and retains drafts and scores. Restore the native video bounds even if the viewport changed during practice. Resizing only changes placement. The default entry opens Side Panel. Use one header row with a Subtitles title, timed line count, search, layout switch, more options and close. Icon actions have accessible names. Vocabulary opens from more options with a direct return to Subtitles. Place A–B with playback controls and show selection instructions only when needed. Hide the count before crowding controls at very small widths. The menu also opens Focus mode directly. Given Subtitles in either layout, selecting a Dictation or Shadowing shortcut opens the exercise in Focus Mode on the selected line. Reuse the existing Dictation editor. Only Shadowing opens a bottom sheet with a separate close button. Exit or closing the sheet returns to focused Subtitles. Native fullscreen retains its own in-player layout. If the watch window is too small to start focus, explain how to enlarge it.

## 15. Related API/Data Contracts

The overlay requests `get-caption-terms` and uses the [runtime catalog](../../contracts/README.md) for quick lookup, word cards, caption translation and settings.

- OpenAPI: `POST /api/translate`, `POST /api/dictionary`, `POST /api/words`, `POST /api/sentences` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- Extension Messages: `translate-caption`, `open-caption-word`, `save-caption-sentence` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@vocamori/shared` (`linguistics`, `practice`, `constants`)
- YouTube IFrame Player API (`https://www.youtube.com/iframe_api`)

## 17. Implementation References

**[Opt-in bilingual lookup](../FEAT-002-multi-engine-translation-and-dictionary/spec.md#hybrid-lookup).** For `REQ-017` and `REQ-018`, Studio keeps the selected lemma, part of speech and translation with the original cue, timestamp and Deck. The hover preview lists groups outside the caption node. Caption sources, overlay structure and transfer rules stay unchanged.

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
- `apps/ext/src/content/youtube/automatic-captions.ts`
- `apps/ext/src/content/youtube/caption-tracks.ts`
- `apps/ext/src/content/youtube/watch-transcript.ts`
- `apps/ext/src/content/youtube/drawers.ts`
- `apps/ext/src/content/youtube/practice-view.ts`
- `apps/ext/src/content/youtube/lesson.css`
- `apps/ext/src/content/youtube/practice.css`
- `apps/ext/src/content/youtube/lesson.ts`
- `apps/ext/src/content/youtube/player.ts`
- `apps/ext/src/content/youtube/player-controls.ts`
- `apps/ext/src/content/youtube/study-panel.ts`
- `apps/ext/src/content/youtube/recorder.ts`
- `apps/ext/src/content/youtube/practice-playback.ts`
- `apps/ext/src/content/youtube/overlay.css`
- `apps/ext/src/content/youtube/overlay-styles.ts`

## 18. Test References

- [Caption playback and vocabulary tests](../../../apps/ext/tests/youtube-captions.test.ts) cover the queue, hover and matching. [Vocabulary sync tests](../../../apps/ext/tests/vocabulary-sync.test.ts) exercise the worker snapshot.

- [YouTube player tests](../../../apps/web/src/features/learning-center/__tests__/YouTubePlayer.test.tsx) verify the localized iframe label and the unlabeled mounting element.
- [Studio component tests](../../../apps/web/src/features/learning-center/__tests__/YouTubeStudio.test.tsx) cover an ended player that reports its prior playback time, the exact duration seek, and seeking away from the end. The [live Chromium comparison](../../operations/product-engineering-audit.md#studio-seek-slider-end-key) covers native keyboard behavior.
- `scripts/testing/browser/test-audit-layout-browser.ts` (Chromium style fixture for menu layout at 320, 375, 390, 768, 1,024, and 1,440 px, including hit testing of mobile playback controls)
- `apps/ext/tests/learning-center.test.ts` covers YouTube shortcuts in editable Shadow DOM paths, clearing the previous caption and translation on navigation, repeated looping, native player seeks and auto-pause after a seek.
- `apps/ext/tests/cross-surface.test.ts` (handoff validation and isolation)
- [Shared word card regression](../../../apps/ext/tests/extension.test.ts) exercises a caption lookup with a queued page selection check.
- `apps/ext/tests/extension.test.ts` (`"caption translation, saving with context, and caption removal"`, `"YouTube preview cards are ignored and watch captions are scoped to the main player"`, `"late translations cannot cross YouTube video changes, Back navigation, or Studio transfers"`, `"VocaMori restores native CC when the main player is too small, minimized, or in Picture-in-Picture"`, `"background translates only valid YouTube caption requests"`, `"caption word opens the shared web card only for a valid YouTube tab"`)
- `scripts/testing/browser/test-phase-2a-browser.ts` (shared Studio Deck controls and packaged Extension preview-card isolation, primary-player anchoring, player menu keyboard and focus behavior, control bar replacement and narrow fallback, scoped HUD styles, caption structure, responsive geometry, History filtering, Dictation focus and draft continuity, and video-change isolation)
- `packages/shared/tests/shared.test.ts` (Tests 5 & 6)
- `supabase/tests/cloud_transcripts_and_sentence_srs.sql` (eight-track quota, account isolation and sentence-review replay with disposable SQL fixtures)

The Extension [reading area](../../../apps/ext/src/content/youtube/study-deck.ts), [guide](../../../apps/ext/src/content/youtube/study-guide.ts), [lesson tools](../../../apps/ext/src/content/youtube/study-tools.ts) and [dictation editor](../../../apps/ext/src/content/youtube/dictation.ts) reuse the main watch session. [Lesson tests](../../../apps/ext/tests/learning-center.test.ts) and [caption tests](../../../apps/ext/tests/youtube-captions.test.ts) cover the interactions and model.

## 19. Known Gaps

- Shadowing does not transcribe recordings or rate pronunciation, fluency or intonation. Audio decoding may be unavailable. Phrase replay estimates boundaries from word lengths and includes adjacent context. Sign-in checks can prevent live YouTube playback even when transcripts load.

- The YouTube transcript supplies segment times. Reading progress is approximate. Videos with only live CC use the existing in-panel exercise. The redesigned lesson targets the Extension. Web Studio retains its existing importer and practice UI.

Subtitles can only browse segments exposed by the visible official transcript. Without an eligible track, retain recent live captions and offer recovery. Only known translations are searchable. The active segment stays marked. Any word progression within it is an estimate.

- Transcript rows have segment boundaries. Exact spoken-word timing and advance translation of unseen live CC remain unavailable. Preparing a translation can use provider quota for a line the learner later skips.

- On December 17, Chrome for Testing 157 played NASA and TED videos and recovered English text from the visible YouTube transcript. The [watch page checks](../../operations/traceability.md#verification-history) cover replay, auto-pause, Dictation drafts, Shadowing playback, seeking and guest word capture. Native CC was enabled but no consecutive native lines were observed. Earlier sessions stopped at a sign-in prompt.

- YouTube controls vary across layouts. Integration depends on a measurable CC or Settings button in the main control bar. The overlay toolbar remains the fallback.

- Observed boundaries are estimates. A delayed caption transition can let a fragment of the next utterance play. A stalled or unusually long caption may require Listen more. Live CC alone provides no timeline of future captions.

- Extension microphone playback was exercised with a simulated Chromium microphone. Physical microphone quality remains unverified. The [watch page check](../../operations/traceability.md#verification-history) used controlled caption lines for practice. Saved and draft filters are scoped to retained lines in this video.

- A [December 16 CC recovery check](../../operations/traceability.md#verification-history) confirmed that the player can still return an empty response after a learner requests a retry. The cause of the empty CC response remains unknown. The [transcript fallback](../../operations/traceability.md#verification-history) requires YouTube to display timestamped rows. They may group multiple sentences and use whole-second starts. A localized transcript can differ from the chosen CC track. Detection uses a short sample on the device and can miss short or mixed-language text. The Extension leaves the display language unchanged. When YouTube exposes only a translation and no working source CC, the original is unavailable. The native settings menu and description can appear briefly while YouTube loads these options. If both sources are unavailable, audio-only practice remains available.

- Studio still traverses account pages when loading saved items. Requests are isolated and cancellable. A video-scoped API read remains a performance follow-up.
- Live Studio playback and controls passed in Chromium with the bundled NASA caption track. Live transcript-based practice passed separately. Two successive native player CC lines and draft continuity on that specific source remain unverified. On recheck, YouTube returned HTTP 429 for native caption requests in the Extension and a clean browser profile even with the English track selected. A later Chromium run also received HTTP 429 without a retry deadline. The [local retest and evidence](../../operations/product-engineering-audit.md#extension-live-caption-availability) include the separate passing Dictation and Shadowing fixture. Web microphone testing remains open. See the [live browser evidence](../../operations/product-engineering-audit.md#live-youtube-playback-and-captions).

- The catalog URL form and Studio speech fallback are exercised in `scripts/testing/browser/test-phase-2a-browser.ts` against a local Supabase stack; URL parsing also has Node coverage. The Extension player-scope and geometry checks use controlled Chromium fixtures. On 2026-12-16 Chromium attached the Extension to the main player on both NASA videos and played each for 23 seconds. CC was already enabled for the black hole video and was selected for the light video. Neither player exposed caption segments during those intervals. On a further black hole video check, the browser observed HTTP 200 for the player’s native CC request, CC remained enabled at 24 seconds and no caption segments appeared. Two BBC lessons and the TED talk in the catalog also played with CC enabled and no rendered segments in the observed window. The cause was unconfirmed. A controlled test synchronized the bundled NASA track to real YouTube playback with mocked translations, covering the pinned draft and review flow independently of native CC availability.
- Imported transcripts are stored in browser `localStorage` and synced through the authenticated transcript API when available. The API and browser each cap storage at eight tracks. See [CONFLICT-020](../../governance/conflicts.md#conflict-020-transcript-sync-specification-drift) for the lifecycle discrepancy.
- Importing more than 500 cues or duplicate start times remains subject to [`CONFLICT-011`](../../governance/conflicts.md#conflict-011-transcript-import-limits-in-remediation-plan).

## 20. Open Questions

- Should user-imported transcripts eventually be stored in a Supabase table or storage bucket so learners can access their custom video lessons across multiple browsers?

## Extension workflow update

The player menu separates per-video controls from saved preferences. Advanced views return to quick controls on Escape. Keep replay, sentence capture, Dictation and Shadowing available through the player and lesson. A change to default languages during an exercise takes effect on a subsequent video.

Short players collapse display and speed behind a keyboard-accessible control. Opening appearance hides the previous level. In the overlay and Focus Mode, group opening and closing punctuation with adjacent words for line wrapping. Preserve the original sentence, lookup terms, phrase boundaries and word timing.

The nonmodal player menu floats above the video and captions. Outside pointer input dismisses it without consuming the click. Escape returns through subviews to the trigger. Compact rows show current playback and language values when space allows. On very short players prioritize immediate actions and keep advanced options scrollable above native controls, even when that temporarily covers a cue.
