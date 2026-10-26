# YouTube study workspace — refinement from supplied Trancy markup

## Evidence boundary

The user supplied a static HTML snapshot of Trancy's video practice screen. Observed in that snapshot: a compact video title/channel header, player and active caption at left, a cue control strip, transcript panel with four tabs, timestamped bilingual rows, per-row copy/save actions, a back-to-active control, and a dictation prompt that masks answer letters. The snapshot does not establish the underlying event handlers, data sources, responsive behavior, or whether every visible tab is available to this account.

The existing Lingora route and APIs remain the implementation source. Trancy markup, class names, icon assets, and transcript text are not copied into Lingora.

## Intended Lingora behavior

- `/learning/youtube` prioritizes the video and transcript on entry. Keep navigation back to Learning and a way to enter another YouTube URL without pushing the player below a large setup form.
- The player area includes a compact cue toolbar: previous/replay/next, loop, auto-pause, speed and subtitle display. Actions have visible labels or accessible names and disable when no cue is available.
- The transcript panel has tabs for Subtitles, Words and Sentences. Subtitles remain the primary view. Words links to the saved vocabulary collection and Sentences links to saved sentences rather than implying an unbuilt video-specific dataset. A Summary tab is omitted until there is a real summary source.
- Each transcript row can seek, copy the original sentence, or save the sentence. Actions must not accidentally seek; save uses the existing authenticated API. The active row stays visible until the user scrolls manually, and a button returns to it.
- Dictation presents a masked word pattern and a clear input area before grading. It must not reveal the original answer in the transcript or player before submission. Shadowing and watch modes keep their existing behavior.
- Caption import remains explicit and permission-aware; the supplied snapshot is not treated as a reusable subtitle source. Existing YouTube suggestions and user-entered URLs remain available.

## Acceptance

1. Cue controls work only with a loaded transcript and use the current iframe player instance. Boundary actions do not select invalid cues.
2. Copy/save actions on a transcript row do not seek that row. Save keeps the selected row's text, source URL and timestamp.
3. Dictation masks source words until evaluation. Keyboard users can reach controls and return to the active row.
4. Typecheck, relevant tests and web build pass. Any browser testing gap is recorded in the matching report.
