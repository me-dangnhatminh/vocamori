# YouTube transcript readiness and import

## Evidence and scope

- The IFrame Player API does not expose transcript text. This change does not scrape YouTube or promise transcript access for arbitrary videos. See [`../research/youtube-transcript-options.md`](../research/youtube-transcript-options.md).
- NASA SVS publishes timed VTT/SRT for the Afterschool Universe videos and credits the item to NASA/Goddard Space Flight Center: <https://svs.gsfc.nasa.gov/10116/>. The NASA education page links those videos to YouTube: <https://imagine.gsfc.nasa.gov/educators/programs/au/resources/videos/>. SVS says its content is public domain unless otherwise noted: <https://svs.gsfc.nasa.gov/help/>. Lingora uses only the two identified VTT caption files, retains source attribution and links to the source pages. Current TED/BBC suggestions have no verified reusable transcript and remain video-only.

## Intended behavior

1. The default YouTube lesson is one NASA video with its matching local VTT; a second NASA suggestion is also ready. Selecting either loads validated cues automatically. Video-only suggestions are labeled as requiring a transcript, without an implied ready lesson or unverified CC badge.
2. A custom YouTube URL and a video-only suggestion keep the official player and guide the learner to import subtitles. The import accepts SRT/VTT files or pasted text with YouTube-style start timestamps (`0:04 Text` or a timestamp line followed by text). No transcript is fetched from YouTube.
3. Import has a preview step. The learner chooses source language, can inspect/edit each line and start/end time, then applies the validated result. End times inferred from start-only input are visible before use; invalid, empty, duplicated or out-of-order times cannot be applied. SRT/VTT parsing remains compatible with existing inputs.
4. An applied user transcript is stored locally per signed-in user, video ID, language and source kind. Returning to the video or reloading restores the latest saved track. A catalog track remains available if a user override is removed. Storage failure leaves the in-memory lesson usable and is clearly reported.
5. Switching video or transcript cancels stale catalog loads, resets transient practice/translation state and never shows cues belonging to a prior video. The active cue index and lookup/recording state reset.
6. The UI displays transcript provenance (`NASA/Goddard` or `Your transcript`), cue count and the route to replace/remove a saved track. It does not state that YouTube CC availability is known unless queried from an official metadata API.

## Acceptance

- Both curated NASA tracks parse to non-empty, timed cues and load by their matching video IDs. A video-only card opens with no Lingora cues until import.
- Parsing covers SRT/VTT and both copied timestamp layouts; preview edits change the applied cue; bad timing is rejected. The size error uses the unit actually measured.
- User A's saved track is not shown to user B; changing video before a catalog fetch resolves cannot overwrite the new video. The track survives a reload in the same browser.
- Typecheck, focused tests and production build pass. Browser limitations and content source evidence are recorded in the report.
