# YouTube Shadowing workspace — refinement from supplied Trancy markup

## Evidence boundary

The second user-supplied HTML snapshot shows a Trancy `recording-mode` screen: a video, centered original and translated subtitle, a control strip with loop/count at left, previous/original sound/record/user sound/next in the center, speed/volume/caption controls at right, and a transcript sidebar. The user-sound control is disabled in this static state. The snapshot does not prove recording handlers, assessment criteria, saved audio behavior or responsive layout. Lingora does not copy its markup, icons or transcript content.

## Intended Lingora behavior

- In Shadowing mode, make the current cue and the listen → record → compare sequence visually primary. Use a compact control strip directly under the subtitle, with previous/next, replay original, microphone action, replay own recording when available, loop and speed.
- Record only after the learner explicitly presses the microphone button. Pause video while recording. Show recording state and a clear stop action. Release microphone tracks and object URLs when changing cue, mode, video or leaving the page.
- Preserve the existing browser speech transcription and text comparison where available. A learner can edit/type the recognized transcript before checking. The score represents text match only, not pronunciation quality; say so clearly.
- If audio capture or speech transcription is unsupported or denied, keep the typed transcript and evaluation path available. Do not show a functional replay button without recorded audio.
- Keep caption import, transcript actions, Dictation and Watch mode behavior intact. The static snapshot is a layout reference, not a source for YouTube captions or Trancy assessment logic.

## Acceptance

1. Shadowing controls select only valid cues; recording is explicit, stops when context changes and never starts from an automatic video event.
2. Learners can replay their recorded audio when available, inspect/edit the recognized text and run the existing comparison. No score is labeled as a pronunciation score.
3. Unsupported/denied microphone access still permits text input and clear feedback.
4. Typecheck, relevant tests and web build pass; any browser validation gap is recorded.
