---
id: ADR-005
title: User-Supplied/Curated Captions in Web Studio vs. DOM Scanning in Extension
type: adr
status: verified
owner: product
version: 1.0.0
last_reviewed: 2026-11-24
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-001
related_docs:
  - FEAT-005
---

# ADR-005: User-Supplied/Curated Captions in Web Studio vs. DOM Scanning in Extension

## 1. Decision Classification

- **Decision Origin**: `explicitly-documented` ([product scope](../../product/vision.md), `apps/web/src/features/learning-center/captions.ts`, and `apps/web/src/features/learning-center/YouTubeStudio.tsx`)
- **Status**: `verified`
- **Date Recorded**: 2026-10-27

## 2. Context & Problem Statement

Fetching third-party YouTube caption tracks directly from a backend server or web app for arbitrary video URLs faces YouTube Terms of Service restrictions, anti-bot blocking, and copyright constraints. However, learners still need timed transcripts in the Web YouTube Studio (`/learning/youtube/[id]`) as well as live bilingual subtitles when watching directly on `www.youtube.com`.

## 3. Decision

Separate caption acquisition strictly by surface:

1. **Web YouTube Studio (`/learning/youtube/[id]`)**: Never contact YouTube caption endpoints (`BR-YT-001`). Instead:
   - Ship two public-domain curated NASA/Goddard WebVTT tracks in `apps/web/public/lessons/` (`nasa-how-light-carries-information.vtt`, `nasa-creating-a-black-hole.vtt`).
   - For all other YouTube videos, provide a client-side transcript importer (`parseTranscriptInput` in `captions.ts`) that accepts `.srt`, `.vtt`, or copied timestamped lines, allows interactive timing preview/editing, and saves up to 8 tracks per user in `window.localStorage` (`transcript-storage.ts`).
2. **Chrome Extension (`apps/ext/src/content/youtube/index.ts`)**: Run a DOM `MutationObserver` on YouTube pages, but activate the learning overlay only for a valid `/watch?v={id}` route after locating `ytd-watch-flexy #movie_player` and its `<video>`. Read live `.ytp-caption-segment` only inside that main player when CC is active. While enabled, the Extension may automatically use the visible player controls to select a matching direct or auto-generated track and open the official transcript panel belonging to the same watch tree and read its displayed timestamped segments. Respect manual choices and keep YouTube’s interface language unchanged. Scope this alternative to the active video and player, keep it in memory and discard it on navigation. Use the main media clock. Never fetch caption or transcript endpoints or inspect private player data. Preview/adjacent players, miniplayer, and Picture-in-Picture are excluded. Attach the existing Shadow DOM host inside the main player and hide only that player's native CC while VocaMori captions or dictation masking are displayed; restore native CC whenever VocaMori is inactive.
3. **User-initiated handoff**: The Extension may transfer only the partial captions it has encountered during playback in that tab to the matching Studio tab. Cue end times are estimates; the handoff does not read or fetch caption tracks and does not claim complete video coverage.

## 4. Rationale

- **Observed Evidence**: [YouTube specification](../../features/FEAT-005-youtube-learning-studio-and-captions/spec.md), `apps/web/src/features/learning-center/captions.ts:104` (_"Parse a user-provided SRT/VTT track; no YouTube caption endpoint is contacted."_), and `apps/web/src/features/learning-center/YouTubeStudio.tsx:644`.

## 5. Consequences

- **Positive**: Zero server-side YouTube scraping liability or IP blocking; deterministic offline-capable transcript storage in browser `localStorage`; preview cards and unrelated players cannot trigger caption translation or alter native CC; the overlay follows the main video player through normal, theater, and fullscreen layouts.
- **Trade-offs**: For non-NASA videos, the learner imports a transcript or explicitly transfers the partial captions already observed by the Extension. Saved custom transcripts live in browser `localStorage` (capped at 8 tracks) rather than syncing across devices. Live YouTube DOM changes still require manual acceptance checks in addition to controlled Chromium fixtures.

## 6. Verification & Implementation References

- **Source Files**: `apps/web/src/features/learning-center/captions.ts`, `apps/web/src/features/learning-center/transcript-storage.ts`, `apps/ext/src/content/youtube/index.ts`
- **Automated Tests**: `apps/ext/tests/learning-center.test.ts`
