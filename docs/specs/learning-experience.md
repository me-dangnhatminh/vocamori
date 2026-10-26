# Learning experience — home, study hub, vocabulary and YouTube

## Intended behavior

- `/home` makes the next useful action clear from real account data: due reviews when present, otherwise a path to save or study material. Progress and activity remain based on the overview API; no invented streak or chart.
- `/learning` is a usable study hub with direct paths to YouTube practice and a dedicated spaced repetition session at `/learning/vocab`.
- `/learning/vocab` lets the learner choose a book, due-only or all words, flashcard or active recall, and a session size before starting. It uses the existing authenticated words and review API, submits each card once with a retryable mutation ID, displays session progress, and ends cleanly when the chosen cards are complete. `/vocabs` remains the word collection and existing review entry point.
- `/learning/youtube` opens with a featured playable YouTube video and a small curated selection of real public YouTube videos, using their YouTube thumbnails. Choosing one changes the player. A user can still enter any valid YouTube URL or ID.
- The YouTube study view uses a video stage beside a timed transcript panel. Caption import remains explicit: the app does not retrieve YouTube captions without an authorized source. Empty transcript state explains how to import SRT/VTT. Imported cues support seeking, bilingual display, a word lookup and save action, save sentence, shadowing and dictation as before.
- Controls, empty states and layout work on narrow screens and via keyboard. Video selection does not silently imply transcript availability.

## Acceptance

1. `/home`, `/learning`, `/learning/vocab`, and `/learning/youtube` build and render. Navigation points to the intended destinations.
2. Curated video IDs are valid, their cards load the selected player, and a pasted URL still works. No fabricated captions are shown.
3. A vocab session can be configured, started, graded and completed without repeating a card. Failed review can retry with its original mutation ID.
4. Typecheck, focused tests and web build pass; browser limitations are recorded in the matching report.
