---
id: FEAT-005
title: YouTube Learning Studio, Curated/Imported Captions & Extension HUD
type: feature-spec
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - ADR-005
related_docs:
  - FEAT-002
  - FEAT-003
  - DOC-STATES-001
  - DOC-TRACE-001
---

# FEAT-005: YouTube Learning Studio, Curated/Imported Captions & Extension HUD

## 1. Metadata
- **Feature ID**: `FEAT-005`
- **Status**: `draft` (retrospective specification of verified implementation)
- **Implementation State**: `existing`
- **Evidence Level**: `observed`
- **Owner**: `product` / `extension`

## 2. Feature Overview
Provides interactive video-based language learning across two complementary surfaces:
1. **Web YouTube Studio (`/learning/youtube` & `/learning/youtube/[id]`)**: Embeds the YouTube IFrame Player alongside a synchronized transcript sidebar, bundled NASA WebVTT tracks, a client-side SRT/VTT/timestamped transcript importer (`localStorage`), clickable word lookup/save, sentence saving, and **Watch**, **Shadowing** (with microphone recording and Web Speech API transcription), and **Dictation** practice modes.
2. **Chrome Extension YouTube Overlay (`apps/extension/src/content/youtube.ts`)**: Scans live `.ytp-caption-segment` nodes on `https://www.youtube.com/*`, renders a Shadow DOM bilingual/multilingual subtitle box, an 11-button HUD, keyboard shortcuts (`A`, `S`, `D`, `Q`, `R`, `B`), and an interactive Drawer (`Shadowing`, `Dictation`, `30-cue History`).

## 3. Goal
Enable learners to study real YouTube videos with synchronized bilingual/multilingual subtitles, interactive word/sentence capture, and active listening/speaking exercises without scraping private YouTube APIs from the server.

## 4. Actors and Permissions
- **Anonymous Extension User**: Can use all Extension YouTube HUD, caption translation, word lookup, sentence saving (queued locally), Shadowing, and Dictation features on `https://www.youtube.com/*`.
- **Authenticated User (`authenticated`)**: Can access `/learning/youtube` and `/learning/youtube/[id]` on the Web app, save custom transcripts in `localStorage` isolated by `user.id`, and save words into the selected Deck and timestamped sentences to Supabase.

## 5. Scope
- Web YouTube Catalog (`/learning/youtube/page.tsx`, `youtube-recommendations.ts`) and Studio (`/learning/youtube/[id]/page.tsx`, `YouTubePlayer.tsx`, `youtube.ts`).
- Caption parsing, validation, binary-search cue selection (`captions.ts`), and per-user `localStorage` persistence (`transcript-storage.ts`).
- Web Shadowing audio/speech capture hook (`use-shadowing-recorder.ts`) and token alignment/scoring (`packages/shared/src/practice/index.ts`).
- Extension YouTube content script (`apps/extension/src/content/youtube.ts`).

## 6. Out of Scope
- Automatic server-side or client-side fetching of YouTube captions for arbitrary video URLs in the Web Studio (`BR-YT-001`, `ADR-005`).
- Acoustic phoneme/pronunciation scoring in Shadowing mode (only text transcript similarity is evaluated).
- Syncing user-imported `.srt`/`.vtt` files to Supabase PostgreSQL (stored in browser `localStorage`, max 8 tracks per user).

## 7. Preconditions
- On Web Studio: User is signed in; video has either a curated catalog VTT (`l_hKP_WhKi4`, `pcOxhdu5gh8`) or user-imported captions.
- On Extension (`www.youtube.com`): User has enabled YouTube's native CC button so `.ytp-caption-segment` DOM nodes are emitted by the player.

## 8. Functional Requirements
- **`REQ-016`**: Provide `/learning/youtube` catalog (5 videos, 2 NASA ready-to-practice VTTs), URL/ID validation (`youtubeWatchUrl`), and client-side SRT/VTT/timestamped transcript preview, editing, validation, and `localStorage` persistence (`MAX_SAVED_TRANSCRIPTS = 8`).
- **`REQ-017`**: Synchronize active cues (`cueIndexForStudyTime`), prefetch nearby translations, support 5 subtitle display modes (`original`, `target`, `bilingual`, `multilingual`, `blur`), playback speed, auto-pause, loop, clickable word lookup/save into the selected Deck, sentence saving, and Watch/Shadowing/Dictation modes in Web Studio.
- **`REQ-018`**: Render Shadow DOM captions, HUD, and Drawer on `https://www.youtube.com/*` in the Extension, supporting CJK/Latin word segmentation (`segmentCaptionTokens`), keyboard shortcuts (`A`/`S`/`D`/`Q`/`R`/`B`), and `open-caption-word` lookup.
- **`REQ-025`**: Transfer a partial, bounded snapshot of captions already observed in a YouTube tab to the assigned Web Studio tab on explicit user action. The source remains the rendered DOM; caption endpoints are never requested.

## 9. Business Rules
- **`BR-YT-001`**: Web YouTube Studio never contacts YouTube caption endpoints. Imported transcripts must be `<= 200,000` chars, contain `1..500` cues with strictly increasing `startMs` (`endMs > startMs`), and `1..1,000` chars per cue (`captions.ts:41-54`).
- **Timestamped Text Inference (`captions.ts:60-87`)**: When pasting plain lines starting with timestamps (e.g., `0:04 A sentence`), `parseTimestampedText` infers `end` time as `min(startMs + 4000, nextStartMs)` (at least `startMs + 1`) and marks `inferredEnd: true` for user review before applying.
- **Browser Transcript Quota (`transcript-storage.ts:13`)**: `saveTranscript` stores up to `MAX_SAVED_TRANSCRIPTS = 8` tracks under `lingora-youtube-transcripts-v1:{userId}`, evicting the oldest track when a 9th distinct track is saved.
- **Extension Shadow DOM Invariant (`youtube.ts:48`)**: In `#lingora-extension-root`, `box` (`.caption`) MUST remain `shadow.children[1]` with two children (`.original`, `.translation`).

## 10. Main Flows
1. **Web Studio Watch & Lookup Flow (`/learning/youtube/[id]`)**:
   - Loads saved user transcript from `localStorage` if present; otherwise loads curated NASA VTT if `recommendation.transcriptPath` exists.
   - Every `500ms`, polls `player.getCurrentTime()`, handles cue boundary auto-pause / loop, and updates `activeIndex` via `cueIndexForStudyTime(cues, currentTimeMs)`.
   - Prefetches `/api/translate` for `cues.slice(max(0, activeIndex - 1), activeIndex + 2)` in `targetLanguage` (plus `secondaryLanguage` for `activeIndex` when `languageMode === "multilingual"`).
   - Saving a cue without an available translation requests one on demand. A failed translation is reported and the sentence is not saved; retry remains available.
   - Clicking a word token (`segmentCaptionTokens`) pauses playback, opens the portal popover (`lookupWord`), queries `/api/dictionary` + `/api/translate` in parallel, and allows saving the word to `/api/words` under the selected active Deck with `?t=<seconds>` in the URL.
2. **Web Studio Shadowing & Dictation Flow**:
   - In **Dictation** mode, `hideAnswer` masks the cue via `<DictationMask />` (`·` for unrevealed letters, showing typed letters as `is-typed` / `is-mismatch` and revealing whole words when the lightbulb hint button is clicked). Submitting calls `evaluateDictationAttempt(cue.sourceText, attempt)`.
   - In **Shadowing** mode, `useShadowingRecorder` pauses the video, captures microphone audio via `MediaRecorder` (`navigator.mediaDevices.getUserMedia`) and speech-to-text via `SpeechRecognition` / `webkitSpeechRecognition`, allows playing back the user's recorded voice (`playOwnRecording`), and evaluates the transcript via `evaluateShadowingAttempt(cue.sourceText, attempt)`.
3. **Extension YouTube Overlay Flow (`youtube.ts`)**:
   - `MutationObserver` calls `scanCaptions()` on `requestAnimationFrame`.
   - Reads `.ytp-caption-segment`, hides `.ytp-caption-window-container` via `html.lingora-captions-active`, segments words into buttons, requests `translate-caption` (and secondary translation if `multilingual`), and appends to `cueHistory` (up to 30 cues).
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
- **`AC-005-05` (`observed`)**: **Given** a playing YouTube video, **When** a caption word is clicked, **Then** the video is paused before the lookup message is sent.
- **`AC-005-06` (`observed`)**: **Given** observed captions on a YouTube watch tab, **When** the learner opens Studio, **Then** the assigned tab receives a partial transcript at the current position, with estimated timings and without replacing an existing track automatically. The handoff is scoped to the tab and account and expires after 15 minutes.

- **`AC-005-07` (`observed`)**: **Given** the Web Studio mode picker at the checked viewport widths, **When** its menu opens, **Then** its three choices are stacked vertically in a readable menu within the viewport.
- **`AC-005-08` (`observed`)**: **Given** the Web Studio subtitle settings at the checked desktop and mobile viewports, **When** the menu opens, **Then** it fits within the viewport without horizontal overflow.
- **`AC-005-09` (`observed`)**: **Given** the YouTube catalog, **When** a learner submits a valid YouTube URL or video ID, **Then** the Studio opens for that video; malformed input displays an error without navigation.

- **`AC-005-10` (`observed`)**: **Given** a learner typing into an editable control, including within a Shadow DOM, **When** a YouTube shortcut key is pressed, **Then** the Extension does not execute the shortcut.
- **`AC-005-11` (`observed`)**: **Given** a Japanese or Chinese cue without spaces, **When** a learner submits a shadowing or dictation attempt, **Then** scoring aligns segmented words; where word segmentation is unavailable, CJK characters are compared individually.

## 15. Related API/Data Contracts
- OpenAPI: `POST /api/translate`, `POST /api/dictionary`, `POST /api/words`, `POST /api/sentences` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- Extension Messages: `translate-caption`, `open-caption-word`, `save-caption-sentence` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies
- `@lingora/shared` (`linguistics`, `practice`, `constants`)
- YouTube IFrame Player API (`https://www.youtube.com/iframe_api`)

## 17. Implementation References
- `apps/web/src/app/learning/youtube/page.tsx`
- `apps/web/src/app/learning/youtube/[id]/page.tsx`
- `apps/web/src/features/learning-center/YouTubePlayer.tsx`
- `apps/web/src/features/learning-center/youtube-learning.css`
- `apps/web/src/features/learning-center/youtube.ts`
- `apps/web/src/features/learning-center/youtube-recommendations.ts`
- `apps/web/src/features/learning-center/captions.ts`
- `apps/web/src/features/learning-center/transcript-storage.ts`
- `apps/web/src/features/learning-center/use-shadowing-recorder.ts`
- `apps/web/public/lessons/nasa-creating-a-black-hole.vtt`
- `apps/web/public/lessons/nasa-how-light-carries-information.vtt`
- `apps/extension/entrypoints/youtube.content.ts`
- `apps/extension/src/content/youtube.ts`

## 18. Test References
- `scripts/test-audit-layout-browser.cjs` (Chromium mode-menu layout at 320, 768, and 1,280 px; style fixture)
- `apps/extension/tests/learning-center.test.cjs` (including YouTube shortcuts in editable Shadow DOM paths)
- `apps/extension/tests/cross-surface.test.cjs` (handoff validation and isolation)
- `apps/extension/tests/extension.test.cjs` (`"caption translation, saving with context, and caption removal"`, `"background translates only valid YouTube caption requests"`, `"caption word opens the shared web card only for a valid YouTube tab"`)
- `packages/shared/tests/shared.test.cjs` (Tests 5 & 6)
- `supabase/tests/cloud_transcripts_and_sentence_srs.sql` (eight-track quota, account isolation and sentence-review replay with disposable SQL fixtures)

## 19. Known Gaps
- The catalog URL form and Studio speech fallback are exercised in `scripts/test-phase-2a-browser.cjs` against a local Supabase stack; URL parsing also has Node coverage.
- Saved custom transcripts in Web Studio are stored in browser `localStorage` (`MAX_SAVED_TRANSCRIPTS = 8`) and do not sync across devices.
- Importing more than 500 cues or duplicate start times remains subject to [`CONFLICT-011`](../../operations/conflicts.md#conflict-011-transcript-import-limits-in-remediation-plan).

## 20. Open Questions
- Should user-imported transcripts eventually be stored in a Supabase table or storage bucket so learners can access their custom video lessons across multiple browsers?
