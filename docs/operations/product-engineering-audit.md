---
id: DOC-AUDIT-001
title: VocaMori Product Engineering Audit
type: audit
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-12-14
implementation_state: partial
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-ARCH-001
  - DOC-TRACE-001
related_docs:
  - DOC-CONFLICTS-001
  - DOC-STD-003
  - DOC-STD-004
---

# VocaMori product engineering audit

## Executive summary

The Web application and Chrome Extension start and work together against local Supabase. The production Chromium smoke test covered account linking, translation fixtures, caption handoff, offline word replay, review, Deck management, and Undo across a reload. The audit found data loss at offline sentence capacity, a vocabulary batch identity collision, inconsistent cursor validation, a speech-input accessibility issue and oversized icons.

The baseline was commit `e36dc57` with a clean tracked worktree. Testing used disposable local accounts and controlled provider responses. Specialists reviewed product, architecture and PostgreSQL, browser UX, and QA and security. The lead measured production builds and database execution plans. All execution was local.

## Quality scorecard

Scores are engineering judgments for the tested scope. On this scale, 0 means absent or unusable, 5 means functional with material gaps, and 10 requires complete evidence across supported journeys, states and platforms.

| Area                        | Before | After | Evidence                                                                                                                                                                                        |
| --------------------------- | -----: | ----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product completeness        |      7 |     8 | Core Web and Extension journeys passed Chromium smoke. Offline sentence saves now give truthful feedback and preserve the queue and its account ownership.                                      |
| Architecture                |      8 |     8 | Workspace boundaries and thin routes pass. PostgreSQL and the existing authorization design still own cloud persistence.                                                                        |
| PostgreSQL design           |      8 |     8 | The migration ledger matches, SQL suites pass, and exact-Deck paging avoids a materializing function call. Rich search still scales with the owner's vocabulary.                                |
| Backend quality             |      7 |     8 | Real API tests verified lexical identity, cursor errors and preserved sessions across a controlled verifier outage.                                                                             |
| Performance and latency     |      6 |     7 | Extension download and favicon payloads fell. A synthetic 10,000-word Deck returned the same first page with less database work.                                                                |
| UI and UX                   |      7 |     8 | A full sentence queue gives a recoverable error, large Decks show an exact total, and narrow reader cards fit after a long translation.                                                         |
| Accessibility               |      6 |     7 | Chromium, axe and test assertions cover targeted name, role, contrast and reader keyboard-focus issues. Manual assistive technology coverage is pending.                                        |
| Security                    |      6 |     8 | Local owner isolation tests passed. Production dependency advisories fell from seven to zero and workspace critical advisories fell from four to zero. High-severity tooling advisories remain. |
| Test coverage               |      7 |     8 | Added direct regressions and browser checks. Comparable Vitest coverage increased within the configured six-file scope.                                                                         |
| Overall engineering quality |      7 |     8 | Core flows passed with stronger offline durability, API validation, accessibility and release verification. External and device-dependent journeys still have gaps.                             |

## Product and system map

| Area                                                                                               | Learner journey and entry point                                                                                               | Services, persistence and verification                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Accounts](../features/FEAT-001-auth-and-session/spec.md)                                          | Landing sign-in and create account, authenticated Home, Popup account panel and trusted-site bridge                           | Session API, Supabase Auth, browser and Extension storage. The cross-surface smoke covers linking, owner switches and stale requests.                                                                               |
| [Translation and dictionary](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md) | Popup input, web selection bubble, caption translation and word lookup with pronunciation                                     | Translate, dictionary and audio APIs, external translation and dictionary providers, Extension network fallback. Browser smoke uses controlled responses.                                                           |
| [Words, Decks and sentences](../features/FEAT-003-vocabulary-decks-and-sync/spec.md)               | Recall and Saved Sentences under `/learning/vocab`, Popup quick save, Side Panel library and Inspector, overlay and web cards | Words, Decks and Sentences APIs, local mutation queues, PostgreSQL lexemes, forms, vocabs, Decks and sentences. Browser smoke confirms saves, filters, edits, moves, deletion and Undo.                             |
| [Practice and recall](../features/FEAT-004-spaced-repetition-and-recall-workspace/spec.md)         | Web and Side Panel sessions, grade selection, due items, review history                                                       | Shared scheduling and mode eligibility, Reviews API, PostgreSQL review records and scheduling routines. Chromium checks a keyboard grade and queue continuity.                                                      |
| [YouTube learning](../features/FEAT-005-youtube-learning-studio-and-captions/spec.md)              | Catalog, `/learning/youtube/[id]` Studio, watch-player controls, caption import and handoff, shadowing and dictation          | YouTube embed, observed native captions in the Extension, supplied transcript parser, browser tracks and Transcripts API. Chromium exercises main-player scoping and video changes with a controlled watch fixture. |
| [Web page reading](../features/FEAT-006-web-page-highlighting-and-selection-bubble/spec.md)        | Web content script, selection bubble, saved-word highlights, word card and page vocabulary                                    | Shadow DOM UI, host/site rules, Chrome message routing and local vocabulary cache. Chromium checks narrow layout, the Deck selector and keyboard Undo.                                                              |
| [Preferences and progress](../features/FEAT-007-user-preferences-and-learning-overview/spec.md)    | `/home`, `/learning`, `/settings`, Extension Popup and Side Panel                                                             | Learning Overview and Preferences APIs, owner-scoped PostgreSQL preferences and aggregates, local theme/language and Extension settings.                                                                            |

The [API catalog](../contracts/README.md#2-nextjs-http-api-endpoint-summary-openapiyaml) enumerates routes and the [data model](../architecture/data-model.md) links the migration owners. The remaining public route serves the packaged Chrome Extension. WXT builds Manifest V3 entry points. Next.js serves Web and Node.js routes. The shared packages provide domain rules, design components and learning UI.

## Architecture and prioritization

PostgreSQL 17 is the persistent cloud application database. Chrome storage supports offline operations and browser storage retains presentation preferences and session state. Supabase supplies Auth and PostgREST. User-scoped application requests verify the bearer token and rely on RLS or owner-checking functions. The optional Upstash adapter handles time-limited rate-limit state and was inactive in the local environment. Its production deployment status was unverified. Its outage behavior is an existing product decision. [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security)

| Priority | Finding and decision                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Critical | The offline sentence queue acknowledged saves while pruning the oldest entry. A request interrupted across accounts could leave an anonymous item eligible for another learner. Preserve queue records at capacity, claim offline entries before writing to the server, and expose server rejections for repair. These changes use existing Chrome storage and the existing idempotent server write.         |
| High     | Separating free-text lexical keys with a colon lost tuple boundaries in batches. Keep each normalized field distinct through deduplication and RPC result reconciliation. This preserves the PostgreSQL identity without a migration.                                                                                                                                                                        |
| High     | Temporary Supabase Auth failures were treated as credential rejections, which caused Extension clients to clear valid sessions. Return a retryable service error and keep definitive rejections. In a controlled interruption the same token recovered from HTTP 503 to HTTP 200.                                                                                                                            |
| High     | Scan results identified critical tooling advisories and seven advisories in the production dependency graph. Update Next.js and Vitest and resolve the pinned PostCSS and cross-spawn versions with Bun overrides. [Bun overrides](https://bun.com/docs/pm/overrides) · [cross-spawn release](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.2)                                            |
| Medium   | Deck detail progress summarized loaded pages and presented the sample size as the Deck total. Show the server total and identify progress based on an incomplete set, with the existing list response and staged deletion state.                                                                                                                                                                             |
| Medium   | A Deck-only page went through the row-materializing literal search function. Apply the exact Deck and owner filters to the table, with the existing RLS policy, sort and cursor.                                                                                                                                                                                                                             |
| Medium   | JavaScript accepted some impossible calendar dates and offsets in cursors that PostgreSQL rejected. Validate calendar and offset bounds before querying while retaining the original microseconds. [PostgreSQL timestamp input](https://www.postgresql.org/docs/17/datetime-invalid-input.html) · [OWASP input validation](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html) |
| Medium   | The landing shelf button's visible and accessible names differed. Use the visible action label and the sample word together so keyboard and speech-input users can identify the same control. [WCAG Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)                                                                                                                           |
| Medium   | Web served a 457,823-byte raster image as its favicon. The Extension packaged the same 512 px source for every icon slot. Use the existing SVG for Web favicon, a 180 px touch icon and native sizes for Chrome while preserving the artwork and runtime asset checks. [Chrome manifest icon guidance](https://developer.chrome.com/docs/extensions/reference/manifest/icons)                                |

The local PostgreSQL 17.11 migration ledger matched all ten tracked migrations, and all four transactional SQL suites passed. An owner-scoped profile against 21 words across three owners measured 0.135 ms for a 50-word page and 1.413 ms for a literal search. A separate transaction inserted 10,000 words per account across two accounts. The authenticated Deck-only queries returned the same first 50 IDs and took 43.617 ms through the RPC and 16.703 ms through the table. Shared buffer hits fell from 30,361 to 354. The table query avoided the RPC's 308 temporary blocks read and 308 written. These are single executions on synthetic data using existing statistics. The profile ran under the authenticated role and rolled back. [PostgreSQL EXPLAIN](https://www.postgresql.org/docs/17/sql-explain.html)

## Performance measurements

The local baseline and comparison use Next.js production builds, Chromium at 390 × 844 and the same local Supabase. API measurements are sequential, use an authenticated empty fixture and include HTTP, Auth and database work. Five warmups precede 100 samples per endpoint. Each browser navigation uses a new context. Chromium timing is laboratory evidence. Field INP, CLS and LCP require field samples. [Next.js production verification](https://nextjs.org/docs/app/guides/production-checklist) · [Web Vitals measurement](https://web.dev/articles/vitals-measurement-getting-started)

The broader literal search took 66.170 ms in the same synthetic PostgreSQL run. A selective literal query took 46.027 ms for one row. Both still use the existing function. Production query traces, realistic owner sizes and selectivity should guide any future SQL change.

| Measurement                            |        Before |        After |
| -------------------------------------- | ------------: | -----------: |
| Release Extension ZIP                  |     789,839 B |    357,695 B |
| Web favicon response                   | 457,823 B PNG |  1,549 B SVG |
| Web touch icon                         | 457,823 B PNG | 38,535 B PNG |
| Landing first-party resource bodies    |     684,271 B |    226,516 B |
| Landing JavaScript resource bodies     |     156,454 B |    155,803 B |
| Landing LCP, median of five local runs |        212 ms |       176 ms |
| Landing CLS, median of five local runs |             0 |            0 |
| Home CLS, median of five local runs    |         0.084 |        0.084 |

The Extension ZIP shrank by 54.7%. The observed first-party resource reduction on Landing was 66.9%, driven by the favicon. Local LCP varied across routes. Settings went from 268 ms to 332 ms in this comparison. The request counts and individual resource timing waterfalls are recorded in `performance-comparison.json`. This lab run provides no production latency or field INP estimate.

| Empty account endpoint |   Before p50 / p95 / p99 |    After p50 / p95 / p99 |
| ---------------------- | -----------------------: | -----------------------: |
| Learning overview      | 13.09 / 27.03 / 37.71 ms | 15.14 / 32.75 / 38.80 ms |
| Words                  | 13.30 / 25.06 / 33.97 ms | 16.68 / 31.77 / 38.61 ms |
| Decks                  | 12.95 / 24.02 / 28.24 ms | 15.42 / 34.37 / 42.60 ms |
| Sentences              | 12.91 / 26.51 / 36.60 ms | 16.00 / 31.69 / 42.08 ms |

Local API latency was higher in this paired run. A separate baseline-only run had p50 values of 8.01–8.97 ms, illustrating run-to-run variation. A repeat with only the HTTP workload and the build order reversed measured 8.63–9.12 ms p50 before and 10.04–10.67 ms after. The repeat also returned higher p95 on all four endpoints and mixed p99 results. The measured overhead is local and its cause remains unisolated. These endpoints use an empty fixture and measure different work from the large-Deck PostgreSQL profile.

## Browser evidence

Screenshot viewports cover desktop 1440 × 900, tablet 768 × 1024, mobile 390 × 844 and 320 px reflow where applicable. Generated screenshots and control inventories are in the workspace under `.tmp/product-audit-2026-12-13/`. Screenshot evidence includes real local authentication and deterministic fixtures for third-party or failure-dependent states. Source paths and browser automation coverage are mapped in the [traceability matrix](traceability.md).

The initial browser survey recorded 168 screenshots and 5,619 control observations across screens, states, languages and viewports. Browser assertions support numeric functional scores for 1,830 observations. There are 45 entries marked blocked by external dependencies. Unscored entries record what rendered and the gaps in activation evidence. The final Web survey passed 20 interaction groups, the unpacked Extension passed 24, and the focused Studio accessibility comparison passed at four widths. An additional pass verified 28 individual Settings and Saved Sentences controls, with its own scores and evidence in the `additional-web/` folder.

| Surface                         | Verified behavior and remaining observations                                                                                                                                                                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing and authentication      | Sample word save and remove, interface language and theme, download, modal focus and validation, signup, signin and signout. All three sample buttons now include the visible action in the name.                                                                             |
| Home and Learning               | Navigation and keyboard skip, progress loading, a controlled failure and retry, and practice destinations.                                                                                                                                                                    |
| Recall and Saved Sentences      | Verified library actions, 8/1 sentence pagination, search and clear, source links, keyboard dictation, score, Reveal, Retry, a controlled grade-save failure and persistent Good grade. The 103-word Deck total changed from 103 to 102 and back on staged deletion and Undo. |
| Settings                        | Verified every language and engine picker, the model field, keyboard save, Vietnamese reload and device theme persistence. A controlled service failure preserved the draft and retry persisted the setting.                                                                  |
| YouTube catalog and Studio      | Invalid and valid URLs, menu focus, subtitles and saved-item tabs, handoff and local caption practice. Studio caption Copy and Save contrast increased from 4.26:1 to 6.92:1 on the tested current cue. The localized player name remains on the iframe.                      |
| Popup and Side Panel            | Tabs, toggles, local settings, practice, scope and Inspector repair. Inactive Popup tabs and Side Panel counts now meet the text contrast threshold, and the dictionary attribution link is underlined.                                                                       |
| Page bubble and YouTube overlay | Narrow layout, lookup, choosing save destinations, offline replay and keyboard Undo. The full sentence queue reproducer verified that Save stays available and all 500 earlier entries are preserved.                                                                         |

Scores for the three landing shelf Save buttons moved from 4/5 to 4/5 on functionality and 2/5 to 4/5 on UX after accessible names matched the visible action. The full offline sentence interaction moved from 0/5 to 4/5 on functionality and 1/5 to 4/5 on UX. The corresponding screenshots are in the `browser/` and `sentence-queue/` evidence folders. [WCAG Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)

### Mobile Studio mode menu

At 390 × 844, the expanded mode menu covered the centers of Next caption and Auto-pause. Chromium touch taps on either control opened Dictation. Axe measured only 38 × 14 CSS px of exposed target per button. The mobile menu now expands below the toolbar, so the playback row stays clear and the sidebar follows the menu in document flow. This places the mobile utility row and menu at the right edge of the player controls.

| Interaction at 390 × 844           | Function before → after | UX before → after | Chromium evidence                                                                                                                                                     |
| ---------------------------------- | ----------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next caption with the chooser open | 0 → 4                   | 2 → 4             | A center tap now advances the active cue. All 38 × 40 CSS px are exposed.                                                                                             |
| Auto-pause with the chooser open   | 0 → 4                   | 2 → 4             | A center tap flips the pressed state, and the preferences API returns the stored value. All 38 × 40 CSS px are exposed.                                               |
| Choose learning mode               | 4 → 4                   | 2 → 4             | Video, Shadowing, and Dictation remain selectable. Tab reaches the options and Escape restores focus to the opener. The open menu no longer covers adjacent controls. |

The 0 functional scores apply to center taps in the open state. The earlier inventory had left baseline activation unscored. The comparison uses a local account, the bundled NASA transcript, and a controlled player-load failure. Screenshots, raw hit testing, and CSV scores are under `.tmp/product-audit-2026-12-13/browser/mobile-studio-menu/`. Chromium checked 320, 390, and 520 px for the in-flow layout and 521, 768, and 1,440 px for the wider layout.

### Live YouTube playback and captions

Chromium 156 used the production Web build, disposable local Supabase accounts, the live YouTube IFrame Player, and the bundled NASA transcript for “Creating a Black Hole.” The desktop pass used 1440 × 900. The mobile pass used 390 × 844. Studio playback advanced beyond 2 seconds, pause held the media time, and the timestamp links, Previous caption, and Next caption sought the live embed. Playback speed reached 1.25×. Auto-pause stopped the video at 16.331 s for a cue ending at 16.040 s. Cue looping returned the video to the same cue and continued playback.

Studio switched between Original and Bilingual, rendered a Vietnamese caption, copied a cue to the Chromium clipboard, and saved the timestamped cue at 12.040 s through local Supabase. Dictation masked the caption, revealed a hint, and replayed the original cue. On mobile, a tap on Next caption advanced the live video while the mode menu was open. The 15 passing Studio checks scored 4/5 for both functionality and UX. Pointer seeking and Page Up advanced the real video. End opened the embed’s replay state while Studio’s time and slider stayed at 0:12 of 2:15. The [End follow-up](#studio-seek-slider-end-key) records the reproduction and updated scores.

On youtube.com, the unpacked Extension was present during playback, pause/resume, and native CC on/off checks on two NASA videos and one TED video. All three played with advancing media time and decoded frames. YouTube returned HTTP 429 for the native browser caption requests. No caption segments rendered in the sampled 17–20 second intervals. Clean Chromium reproduced the caption failure with the NASA English track selected. The native playback, CC toggle, and clean-profile track picker each scored 4/5 on functionality and UX where exercised.

VocaMori showed the Studio action inside the main player in the cue-less state. Activation of that action remains unverified. Native caption rendering, restoring visible native CC, and cue-dependent Extension controls remain blocked in this environment, with blank scores. A BBC video stalled before playback in both profiles. The 47 new observations, screenshots, and raw results are under `.tmp/product-audit-2026-12-13/browser/live-youtube/`.

### Studio seek slider End key

The live NASA embed reported the ended state after keyboard End at 1440 × 900 and 390 × 844 while continuing to report its earlier 12.04 s position. Studio now uses the video duration as its elapsed time when the IFrame API reports ended. Its timeline maximum is aligned to the range step, and seeking to that maximum clamps the actual request to the media duration. The selected caption uses the same elapsed time. [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference#Playback_status)

Chromium showed 2:15 / 2:15, a focused slider at its maximum, and the final transcript cue after End at both widths. Page Down and Home moved back into the live video, and Play after End restarted it from the beginning. The **End interaction improved from 2/5 to 4/5** for both functionality and UX. The component regression keeps the iframe time stale across three polls and checks that seeking away resumes normal position tracking.

The before/after screenshots, browser measurements, and interaction scores are under `.tmp/product-audit-2026-12-13/browser/seek-slider-end/`. The Web production build and all 429 workspace tests passed for this follow-up.

### Extension live caption availability

A Chromium retest on the public NASA/Goddard watch page for “Creating a Black Hole” used the unpacked Extension and a clean profile. Both played the video with advancing timestamps and decoded frames. The native CC toggle worked and the track menu showed English selected. YouTube returned HTTP 429 to two caption requests in each profile, and neither rendered a native text cue. The Extension displayed the Studio action in the main player while the cue-dependent controls were unavailable. The 17 live cue-dependent entries remain blocked with blank scores. The current screenshots and control inventory are under `.tmp/product-audit-2026-12-13/browser/extension-live-caption-retest/`.

In a separate Chromium fixture with two supplied cues and a gap, the actual Extension preserved Dictation and Shadowing drafts, focus, selection, and scoring targets. Enter scored 100% in both modes. Replay sought to the pinned cue, selecting the current cue started a new attempt, and Escape closed the drawer. The fixture checks scored 4/5 in functionality and UX. Live acceptance still depends on two successive native lines rendering on the watch page.

At 02:57 UTC on December 14, another Chromium run with the unpacked Extension received two HTTP 429 responses without a `Retry-After` header. The five native playback and CC interactions scored 4/5 in functionality and UX. Zero captions rendered, so the 17 Extension checks and the native caption rendering check were blocked. The four screenshots and 24 inventory observations are under `.tmp/product-audit-2026-12-13/browser/extension-live-caption-monitor/initial/`.

The automatic Chromium retest waits at least six hours after a live attempt and respects a later `Retry-After` deadline. The requested 05:58 UTC run on December 14 preceded the 09:00 UTC retry and moved the next scheduled attempt to 12:00 UTC. Each run publishes capture evidence and control observations to the browser evidence index, with blank scores for blocked checks. The current run report is at `.tmp/product-audit-2026-12-13/browser/extension-live-caption-monitor/latest/README.md`. The full Extension interaction suite starts after two distinct native cues. [HTTP `Retry-After` semantics](https://www.rfc-editor.org/rfc/rfc9110.html#name-retry-after)

Automatic Chromium retries stopped at 08:31 UTC on December 14 at the user's request. The latest live observation remains the 05:58 UTC run.

Controlled Chromium runs verified the rate-limit stop and both publication paths. The caption fixture passed 17 of 18 checks with four distinct cues. A caption word click paused the video and the dictionary card did not open in the fixture. Both runs are under `.tmp/product-audit-2026-12-13/browser/extension-live-caption-monitor/fixtures/`.

### Extension caption word lookup

In controlled Chromium, a caption click paused the video and the shared word card opened. The page's `mouseup` handler had already queued a selection check, which found an empty selection and closed the card about 10 ms after it opened. The shared content script now cancels a pending selection check when it receives an explicit word lookup. A regression test forces that event order and checks that the card stays open. [Browser timer cancellation](https://developer.mozilla.org/en-US/docs/Web/API/Window/clearTimeout)

The rebuilt Extension paused playback and kept the correct word, definition and caption context visible on a controlled watch page. Chromium verified desktop click and keyboard activation at 1440 × 900, emulated touch at 390 × 844, dismissal with Escape and outside activation, and ordinary page selection. In the matched comparison, click and touch improved from 2/5 to 4/5 for functionality and UX. Keyboard scored 4/5 in both builds. The frozen build reproduced the race in three of four click runs and three of four touch runs. All three inputs passed in each of three runs with the rebuilt Extension. The screenshots and individual scores are under `.tmp/product-audit-2026-12-13/browser/extension-caption-word-lookup/`.

The 05:58 UTC Chromium run on the public NASA watch page used the rebuilt Extension and recorded one native caption response with HTTP 429 and no `Retry-After` header. Zero native and Extension cues rendered. The live caption word lookup is blocked with blank scores, and the browser closed before the screenshot checkpoint. The raw result and 18 blocked observations are in `.tmp/product-audit-2026-12-13/browser/extension-live-caption-monitor/runs/2026-12-14T05:58:57Z/`. The browser evidence index links the earlier live screenshots.

### Extension reader editors and code

The baseline Extension inserted saved and suggested word marks into inline code, code blocks and editable regions. It also nested a mark inside a page-owned highlight and opened the lookup trigger on editor selections. Candidate discovery, initial highlighting and incremental updates now share the text eligibility check. The selection handler recognizes native editable regions, including inherited editing and the empty and `plaintext-only` forms. Switching a reader region into edit mode removes VocaMori's marks from that region. [HTML `contenteditable` rules](https://html.spec.whatwg.org/multipage/interaction.html#contenteditable)

The packaged Chromium comparison improved from **8 of 21 to 21 of 21 checks passing**. It covered initial and inserted content, page-owned marks, mouse selection, keyboard input in a plaintext editor, switching editing modes and moving highlighted content into an editor. Saved and suggested highlighting and ordinary reader lookup passed. Matched screenshots, raw results and scores are under `.tmp/product-audit-2026-12-13/browser/extension-reading-editors/`.

### Extension Popup settings contrast

Four glyphs on the Controls tab had measured contrast between 2.86:1 and 3.57:1. Darker ink raised all four to between 6.37:1 and 6.80:1 with their original colored tiles. The fifth glyph already exceeded 4.5:1. The targeted Chromium axe scan fell from two contrast findings to zero in each light and dark view at 320 and 368 px. Pointer and keyboard activation passed for all five controls in both builds. The affected UX scores improved from **2/5 to 4/5**. Matched screenshots, axe results and scores are under `.tmp/product-audit-2026-12-13/browser/extension-popup-status-contrast/`. [WCAG 2.2 minimum contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

This follow-up passed 429 workspace tests, type checking, documentation validation, both production builds, the Chromium layout suite and all 27 production Chromium smoke scenarios against local Supabase. A prior run timed out at Studio keyboard save. The rerun passed with the original save assertion and timeout.

### Side Panel highlight preview contrast

The Side Panel rendered the exact highlight color in its sample, which could make text difficult to read or nearly invisible. It now measures the sample's composited text and background. If the ratio is below 4.5:1, the preview chooses black or white text and shows an explanation. The picker and website styling retain the chosen color. [WCAG 2.2 minimum contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

Packaged Chromium exercised all six styles with four representative colors at 320 and 368 px in both themes. **44 of 96** baseline states passed the 4.5:1 threshold. **96 of 96** passed after the change. The default text-color sample improved from **2.29:1 to 17.94:1** in light mode and **3.79:1 to 10.17:1** in dark mode. The narrow forced-colors sample used the system palette and reached 21:1. Theme changes re-evaluated the fallback, the picker value survived reload, and a controlled webpage applied the exact saved `#777777`. The measurements, screenshots and control scores are under `.tmp/product-audit-2026-12-13/browser/extension-highlight-preview/`.

The suggestions title and help now stack beside the switch. The appearance options use two columns in the narrow view. Packaged Chromium found **24 of 28** controls fit their rows or tiles before the change and **28 of 28** fit afterward at 320 and 368 px in English and Vietnamese. The follow-up passed 429 workspace tests, type checking, production builds, the Chromium layout suite and all 28 cross-surface browser scenarios against local Supabase. A first cross-surface run timed out at Studio keyboard save. The rerun passed with the original save assertion and timeout.

### Reader vocabulary across HTML boundaries

The Extension used concatenated DOM text to choose vocabulary candidates, then applied highlights to individual text nodes. Without source whitespace, neighboring paragraphs or code could hide an exact word from the candidate scan. The scan now uses eligible text with explicit separators, then checks the surrounding inline text before marking a word. The Side Panel term matcher also uses Unicode boundaries for literal symbol terms such as `C++`. [DOM text content](https://developer.mozilla.org/en-US/docs/Web/API/Node/textContent)

For single-character CJK entries, the Extension checks the segment at each occurrence. Chromium verified that standalone `本` was highlighted and that `本` within `日本語` stayed unwrapped, including when inline elements split the larger word. The comparison also verified the exact matches in adjacent paragraphs and newly inserted content, and the absence of partial matches across inline formatting and inline-block elements.

The unpacked production Extension passed **5 of 12** fixture checks before the change and **12 of 12** after it at desktop, tablet and mobile widths. The total functionality and UX scores each rose from **30/60 to 48/60**. A separate regression passed **21 of 21** checks for editors, protected elements and selection. Paired screenshots, per-check scores and raw DOM results are under `.tmp/product-audit-2026-12-13/browser/extension-highlight-node-boundaries/`.

The Side Panel's On page and Rescan page controls previously displayed two false matches when `C++` and `e-mail` appeared only within larger tokens. Chromium verified zero rows in that fixture and both rows in its standalone companion. Each affected control improved from **2/5 to 4/5** for functionality and UX. Evidence is in `on-page-symbols/` under the same folder.

The 3,000-paragraph Chromium benchmark measured a **139.8 ms to 96.1 ms** median reduction for distinct CJK contexts after reusing `Intl.Segmenter` instances with an eight-entry cache. The original scan took 58.6 ms and marked 6,000 occurrences, including 3,000 false positives. The two corrected versions marked only the 3,000 standalone occurrences. The nested-inline Latin median increased from 69.5 ms in the original scan to 141.9 ms in the final scan. The unmatched-block median increased from 7.0 ms to 14.3 ms. These measurements are local synthetic scan times. The reader evidence folder contains the fixture, samples and results in `performance/`.

The follow-up passed 429 workspace tests, documentation validation, format and type checks, production Web and Extension builds, and Extension ZIP validation. The paired reader and Side Panel checks used the packaged Extension on local fixtures.

### Highlight scan performance

The next pass used the boundary fix above as its baseline. The scanner now skips computed-style lookups when neighboring text already determines a Latin word edge. Ambiguous markup still goes through the rendered boundary check. All style reads finish before applying the highlights. [Chromium layout guidance](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing)

The shared prefilter now iterates word segments only for requested single-character CJK terms, reuses the bounded word segmenter cache, and exits once all requested characters are found. Multi-character terms keep their substring matching rule. The prefilter builds the Latin token set and lowercase text only when a term needs them. [MDN on `Intl.Segmenter.segment()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter/segment)

The isolated scan benchmark used Chromium 156 with 3,000 fixture repetitions per case. It interleaved 21 measured scans per build after five warm-ups and excluded fixture setup. Mark counts were identical across eight measured fixtures, and mark positions and text matched across 26 targeted comparisons.

| Fixture                                        | Median before | Median after | p95 before | p95 after |
| ---------------------------------------------- | ------------: | -----------: | ---------: | --------: |
| Latin page with no matches                     |        6.6 ms |       6.2 ms |     8.4 ms |    7.8 ms |
| Latin page with a mixed library and no matches |       17.3 ms |       5.9 ms |    20.5 ms |    9.0 ms |
| Latin match within one node                    |       24.0 ms |      22.3 ms |    35.4 ms |   30.9 ms |
| Latin matches inside nested inline elements    |       58.7 ms |      43.4 ms |    83.8 ms |   53.1 ms |
| Single CJK character in a repeated context     |       38.6 ms |      26.9 ms |    47.4 ms |   34.7 ms |
| Page with excluded editor trees                |       43.6 ms |      41.6 ms |    52.2 ms |   66.5 ms |
| Multi-character CJK vocabulary                 |       57.6 ms |      36.4 ms |    80.1 ms |   42.4 ms |
| Single CJK character in distinct contexts      |       77.1 ms |      60.9 ms |   111.3 ms |   96.3 ms |

In a repeat of the isolated test, nested inline text ran at 48.0 ms before and 33.0 ms after, and distinct CJK contexts ran at 67.0 ms before and 53.0 ms after. The editor fixture's p95 increased on the first run and decreased on the repeat, from 49.4 ms to 45.9 ms. A separate Chromium test measured the actual `MutationObserver` scan callback from the unpacked production Extension. It interleaved 21 samples per build after four warm-ups and seeded the same mixed library of 2,004 terms in both profiles.

| Packaged Extension fixture                 | Median before | Median after | p95 before | p95 after |
| ------------------------------------------ | ------------: | -----------: | ---------: | --------: |
| No matches                                 |       17.5 ms |       7.6 ms |    25.7 ms |    9.8 ms |
| Latin match within one node                |       41.9 ms |      42.8 ms |    69.0 ms |   75.9 ms |
| Nested inline Latin                        |       63.5 ms |      53.6 ms |    69.2 ms |   77.9 ms |
| Single CJK character in a repeated context |       44.5 ms |      43.1 ms |    64.5 ms |   55.6 ms |
| Single CJK character in distinct contexts  |       76.0 ms |      76.7 ms |    81.8 ms |   88.6 ms |
| Protected code                             |       10.8 ms |       8.5 ms |    16.9 ms |   11.6 ms |

The packaged comparison preserved source text and expected marks in every timed sample. It also passed eight targeted checks for inline and excluded-content boundaries in both builds. Nested-inline median latency improved, and higher p95 values persisted in parts of the package test. These synthetic fixtures measure scan time. The raw samples, frozen sources and reproduction commands are under `.tmp/product-audit-2026-12-13/browser/extension-highlight-node-boundaries/scan-optimization/`.

The optimized package also passed all 12 reader checks at each of the three tested viewports. The screenshots were byte-identical to the boundary-fix package and each set retained 48/60 for functionality and UX. All 21 editor checks passed, and On page and Rescan page returned the expected `C++` and `e-mail` results. The workspace check, 429 tests, production Web and Extension builds and ZIP validation passed.

#### Nested inline scan tail latency

The follow-up used the optimized package from the preceding comparison as its baseline. A Chromium trace of 21 nested-inline callbacks recorded a 59.7 ms p95. Garbage collection overlapped 13 callbacks and accounted for 11.8 ms in the p95 sample. No recorded layout or style recalculation overlapped a measured callback. The trace supports testing allocation reductions and shows why the earlier 77.9 ms p95 is a poor substitute for a contemporaneous baseline. [Chromium performance tracing](https://developer.chrome.com/docs/devtools/performance/reference)

The scanner reuses one match array with the existing regular expressions, clones a prepared highlight, and replaces a fully matched text node directly. Boundary checks still finish before writes to the page. A Chromium source-bundle probe found that all three changes together lowered nested-inline p95 from 37.0 ms to 30.2 ms. Reusing regex iteration alone measured 38.8 ms in that probe. All 26 markup comparisons in the probe matched. [Regular expression iteration](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp/exec) · [Shallow node cloning](https://developer.mozilla.org/en-US/docs/Web/API/Node/cloneNode)

The packaged Chromium comparison uses 3,000 paragraphs per fixture and alternates build order across 100 measured samples per build after ten warm-ups. The repeated fixture reproduces the earlier nested-inline case. The varied fixture rotates ten patterns including authored display styles, line breaks and protected code.

| Fixture                       | Median before → after | p95 before → after | p99 before → after |
| ----------------------------- | --------------------: | -----------------: | -----------------: |
| Repeated nested inline markup |        52.0 → 39.8 ms |     76.7 → 61.4 ms |    105.3 → 81.0 ms |
| Varied nested inline markup   |        58.6 → 45.8 ms |    113.5 → 76.8 ms |   151.6 → 115.9 ms |

The repeat run reversed the first pair's order. The repeated fixture's p95 fell from 85.0 ms to 53.5 ms, and the varied fixture's p95 fell from 153.4 ms to 95.8 ms. Absolute timings varied across sessions on the synthetic scan fixtures.

Every timed sample preserved source text and produced the expected marks in order. Both fixtures produced identical serialized DOM across builds, and both builds passed all eight focused boundary probes. The optimized package passed all 12 reader checks at three viewports and all 21 editor checks, with identical reader screenshots and audit scores. Workspace checks, 429 tests and the Web and Extension production builds passed. The local evidence is under `.tmp/product-audit-2026-12-13/browser/extension-highlight-node-boundaries/scan-tail/`.

#### Public webpage scans

Chromium 156 loaded three public documents over HTTPS in disposable profiles using the same previous and optimized packages as the tail-latency comparison. The Extension highlighted the original loaded documents through its refresh message. For each measured iteration, the harness reinserted a clean clone of the site's own article in its original DOM position. Both profiles had identical article source markup and stylesheet URLs. The timing covers the Extension's actual scan callback on the inserted article, with network, fixture preparation, scheduling delay and paint outside that interval. [Python tutorial](https://docs.python.org/3.13/tutorial/controlflow.html) · [MDN MutationObserver](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver) · [Japanese Wikipedia, revision 111817920](https://ja.wikipedia.org/w/index.php?title=%E6%97%A5%E6%9C%AC%E8%AA%9E&oldid=111817920)

The first run alternated builds across 100 samples per page per build after ten warm-ups. Each page used 2,000 unrelated saved entries and 9–11 terms selected from the article. Every timed sample preserved source text and ordered marks. The two packages emitted identical marked article HTML and highlighted zero protected elements.

| Article                      | Text nodes | Marks per build | Median before → after | p95 before → after | p99 before → after |
| ---------------------------- | ---------: | --------------: | --------------------: | -----------------: | -----------------: |
| Python control-flow tutorial |      4,057 |             185 |          9.0 → 8.2 ms |     14.1 → 12.6 ms |     18.9 → 22.9 ms |
| MDN MutationObserver         |        198 |              14 |          1.0 → 0.9 ms |       1.2 → 1.4 ms |       2.2 → 1.8 ms |
| Japanese Wikipedia, 日本語   |     13,694 |           1,425 |      115.9 → 110.3 ms |   215.0 → 173.3 ms |   352.7 → 234.8 ms |

The repeat run used 50 samples per build per page and reversed the starting order. Python's p95 went from 25.9 to 21.0 ms, MDN's from 2.1 to 2.0 ms, and Wikipedia's from 193.4 to 156.7 ms. Wikipedia had 99 highlights within inline formatting and showed a roughly 19% p95 reduction in both runs. Python's p99 rose in the first run and improved in the repeat. MDN's p95 differed by at most 0.2 ms. These are controlled rescans of three public articles. The raw samples, harness and screenshot pairs are under `.tmp/product-audit-2026-12-13/browser/extension-highlight-node-boundaries/real-pages/`.

### English and Vietnamese language choices

The product focus for this audit pass is English and Vietnamese. Web and Extension expose those choices for new learning, translation, vocabulary and caption language selections. A saved selection in another language stays active until the learner replaces it. Existing vocabulary, transcripts and caption settings use their original language codes through the full backend catalog. This change is limited to the language controls and does not require a data migration. [Product requirement](../product/requirements.md#product-constraints) · [Acceptance criteria and traceability](traceability.md#verification-history)

Chromium verified six Web scenarios against local Supabase. The landing preview switched between both languages. A Settings engine change retained the saved Japanese and French pair. A new vocabulary entry used English and Vietnamese, and editing the translation of a saved Japanese word retained its language pair. Studio subtitle settings and transcript import were exercised with a local transcript and public requests blocked. The old third subtitle configuration remains usable, and the product offers no new three-language mode.

In packaged Chromium, the Popup source and target pickers moved from 11 selectable values to two. An English and Vietnamese swap persisted across reload. The Side Panel retained the saved subtitle mode and additional language when the profile already used them. At 320 px in the saved-mode view, five of five visible settings selects clipped before the change and zero of five clipped afterward. At 390 px, three of five clipped before and zero of five clipped afterward. At that stage, some long values still shortened inside their native selects at 320 px. The workspace and release checks passed, including 435 automated tests, type checking, both production builds and ZIP validation. Raw checks and screenshots are under `.tmp/product-audit-2026-12-13/browser/english-vietnamese/`. [Native option behavior](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/option)

#### Side Panel labels at 320 px

The follow-up shortened the provider and subtitle mode labels in Engines & Subtitles. The controls still show distinct provider names, and the two- and three-line modes retain their line counts. Existing preferences keep their original option values.

Chromium measured the text against the native select's actual text area in English and Vietnamese, including the current value for a saved three-language mode. At 320 px, 30 of 82 tested label states clipped before the change and zero of 82 clipped afterward. At 390 px, eight of 82 clipped before the change and zero of 82 clipped afterward. Both packages persisted changes to the provider, playback speed and subtitle mode. Paired screenshots and the measurement script are under `.tmp/product-audit-2026-12-13/browser/english-vietnamese/side-panel-labels/`. [WCAG reflow criterion](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)

### Reader word card focus and viewport bounds

The reader positioned click and hover cards using an estimated height. A long translation could push either card beyond the viewport when it arrived. Opening Details or returning to the compact card replaced the focused button. The page-level keyboard handler also received arrow keys from the card's native controls.

The Extension now clamps the card's rendered bounds when content arrives or the viewport resizes. Explicit Details and Back actions move focus to the corresponding button in the refreshed view. The page selection handler ignores key releases from the card, and the focus outline for the Save and Deck controls stays within the clipped group. [WCAG focus order](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) · [WCAG focus visibility](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)

In Chromium with the production Extension loaded, the frozen baseline passed **0 of 12** checks and the candidate passed **12 of 12** in English and Vietnamese. The local fixture supplied a delayed Vietnamese translation. At 320 × 480, it extended 89.4 px below the viewport in the click card and 86.4 px in the hover card. Both card bottoms ended at 468 px after the fix, leaving a 12 px margin. Resizing an open card from 768 × 600 to 320 × 480 also kept the card within those margins.

| Interaction                       | Function before → after | UX before → after | Chromium outcome                                                           |
| --------------------------------- | ----------------------: | ----------------: | -------------------------------------------------------------------------- |
| Click a highlighted word          |                   2 → 4 |             2 → 4 | The card fits at 320 px after the translation arrives.                     |
| Hover over a saved word           |                   2 → 4 |             2 → 4 | The card fits after the translation arrives and remains scrollable.        |
| Open Details with Enter           |                   3 → 4 |             2 → 4 | Back has visible focus in the expanded card.                               |
| Return with Enter on Back         |                   3 → 4 |             2 → 4 | Details has visible focus in the compact card.                             |
| Use Left and Right arrows in Deck |                   1 → 4 |             1 → 4 | The selector keeps focus and persists Garden, then restores My words.      |
| Resize with a card open           |                   2 → 4 |             2 → 4 | The card adjusts from tablet to mobile without crossing the viewport edge. |

Each row was repeated for both locales. Functionality rose from **26/60 to 48/60** and UX from **22/60 to 48/60**. Paired screenshots, browser assertions, raw geometry and `scores.json` are under `.tmp/product-audit-2026-12-13/browser/extension-reader-card/`.

The passage toolbar also clipped Close at 320 px. The button extended 13 px outside its card before the fix and fits with 15 px to the card edge afterward. The header wraps when space runs out and retains all five controls in order. The toolbar and pointer dismissal checks passed **4 of 8** before and **8 of 8** afterward at 320 and 390 px in both languages. At 320 px, the Close functionality score stayed at **4/5** and UX went from **2/5 to 4/5**. The comparison is in `passage-before/` and `passage-after/`.

The reader editor regression passed all 21 checks. Workspace checks, 435 automated tests, the Chromium layout regression, both production builds and the Extension ZIP integrity check passed.

## Implementation and verification

| Change                                  | Primary files and regression evidence                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sentence queue durability and repair    | [Sentence queue](../../apps/ext/src/features/vocabulary/sentences.ts), [Sync Inspector](../../apps/ext/src/features/vocabulary/rejected-sync.ts), [queue race tests](../../apps/ext/tests/rejected-sync-races.test.ts) and Chromium queue comparison.                                                                                                                                                                             |
| Vocabulary batches, pagination and auth | [Vocabulary server](../../apps/web/src/features/vocabulary/server.ts), [cursor parser](../../packages/shared/src/utils/index.ts), [Supabase verifier](../../apps/web/src/lib/supabase/server.ts), [vocabulary API tests](../../apps/web/src/features/vocabulary/__tests__/server.test.ts) and [auth verification tests](../../apps/web/src/features/auth/__tests__/verification.test.ts).                                         |
| Deck totals                             | [Recall workspace](../../apps/web/src/features/learning-center/RecallDeckWorkspace.tsx), [Recall tests](../../apps/web/src/features/learning-center/__tests__/RecallDeckWorkspace.test.tsx) and Chromium comparison with a 103-word fixture.                                                                                                                                                                                      |
| Web and Extension accessibility         | [Landing page](../../apps/web/src/app/page.tsx), [YouTube player](../../apps/web/src/features/learning-center/YouTubePlayer.tsx), [Studio styles](../../apps/web/src/features/learning-center/youtube-learning.css), [Popup styles](../../apps/ext/src/ui/popup/styles.css), [Side Panel styles](../../apps/ext/src/ui/sidepanel/styles.css) and [layout regression](../../scripts/testing/browser/test-audit-layout-browser.ts). |
| Reader vocabulary boundaries            | [DOM scan](../../apps/ext/src/content/web/scan.ts), [shared term matching](../../packages/shared/src/linguistics/index.ts), [linguistic tests](../../packages/shared/tests/shared.test.ts), and the paired Chromium reader comparison.                                                                                                                                                                                            |
| Icon sizing and packaging               | [Web metadata](../../apps/web/src/app/layout.tsx), [Extension manifest](../../apps/ext/wxt.config.ts) and [archive verifier](../../apps/ext/scripts/package-extension.ts). The archive test checks every declared icon's file dimensions.                                                                                                                                                                                         |
| Dependency maintenance                  | [Workspace manifest](../../package.json), [Web manifest](../../apps/web/package.json), [Bun lock](../../bun.lock) and [Vitest config](../../apps/web/vitest.config.ts). Frozen install passed after the dependency changes.                                                                                                                                                                                                       |

The HTTP regression against local Supabase confirmed that two distinct lexical tuples with the same display form are saved. Baseline stored one. Words and Sentences return HTTP 400 for the impossible cursor date that previously led to HTTP 503 in both endpoints.

Vitest 4.1.12 with the same coverage configuration in both snapshots measured 59.16% to 60.53% lines and 45.28% to 46.71% branches. These are six selected Web files. The workspace evidence folder contains raw results and command logs.

| Gate                 | Final result                                                                                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workspace checks     | Documentation validation for 46 governed documents, Vercel config verification, test-source and workspace type checking passed.                                                                                                                                                            |
| Unit and integration | 409 baseline and 428 final tests passed across Docs CLI, Shared, UI, Extension and Web, including architecture boundaries and package inspection. A concurrent run hit the existing five-second Docs CLI integration timeout. The rerun passed without changing its assertions or timeout. |
| Format and build     | Repository Prettier check passed. Next.js production build, WXT Manifest V3 build and release ZIP validation passed.                                                                                                                                                                       |
| Local PostgreSQL     | All four suites passed and rolled back. The migration ledger matched the repository.                                                                                                                                                                                                       |
| Chromium             | All 27 existing production cross-surface scenarios and the layout suite passed. Targeted browser evidence records the additional queue, Deck, Studio and accessibility changes.                                                                                                            |
| Dependency scans     | Production audit reported zero advisories. The workspace scan identified 25 tooling advisories and no critical advisories.                                                                                                                                                                 |

## Remaining work

- The [transcript sync](../governance/conflicts.md#conflict-020-transcript-sync-specification-drift) and [sentence grading](../governance/conflicts.md#conflict-021-saved-sentence-review-specification-drift) discrepancies require product decisions. Current behavior remains documented by its owning specification.
- Live Extension verification still needs two successive native caption lines and a draft-continuity check. The current Chromium run was blocked by YouTube caption responses. Device microphone and speech acceptance remains open. [Live verification](#live-youtube-playback-and-captions)
- Highlight contrast on third-party websites depends on their page backgrounds and the learner's selected style and color. A manual screen-reader and voice-control pass is outstanding.
- Long headwords can wrap beside the reader word-card actions. Opening a saved highlight directly from page text with the keyboard and moving a saved word between Decks still need browser coverage.
- The local database containers published ports 55321 and 55322 on all interfaces. The repository's launcher specifies a loopback-only Docker network. An existing host stack needs a separately scheduled restart to change the binding. [Local Supabase runbook](runbook.md#21-install-dependencies--start-local-supabase)
- The full workspace scan reports 25 developer-tooling advisories, including 21 high, in transitive GitNexus and WXT dependencies. The production scan checked 62 packages and reported zero. Windows packaging and developer tooling were outside the runtime test matrix.
- The authenticated SQL role can supply scheduling fields on inserts into its own sentences. Review an INSERT column grant restricted to sentence-creation fields. Review foreign-key support indexes for deleting vocabulary and sentences with many linked review rows. These require representative fixtures and a schema review.
