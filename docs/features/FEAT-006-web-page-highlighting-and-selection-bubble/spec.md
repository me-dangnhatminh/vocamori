---
id: FEAT-006
title: Web Page Vocabulary Highlighting, Hover Card & Selection Bubble
type: feature-spec
status: draft
owner: extension
version: 1.0.2
last_reviewed: 2026-12-23
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - ADR-001
related_docs:
  - FEAT-002
  - FEAT-003
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
---

# FEAT-006: Web Page Vocabulary Highlighting, Hover Card & Selection Bubble

The HTTP(S) entrypoint delegates to `content/web/`. Page scans and the native card remain constrained to the content lifecycle, and highlight rendering and preview styles have an Extension feature owner. The card follows shared Deck and speech rules. It mounts the common Undo presentation into its own Shadow DOM while retaining the page selection and drag behavior.

## 1. Metadata

- **Feature ID**: `FEAT-006`
- **Status**: `draft` (retrospective specification of verified implementation)
- **Implementation State**: `existing`
- **Evidence Level**: `observed`
- **Owner**: `extension`

## 2. Feature Overview

Injected into `http://*/*` and `https://*/*` top-level frames (`apps/ext/entrypoints/web.content.ts` → `apps/ext/src/content/web/index.ts`), this feature scans DOM text nodes to highlight the learner's saved vocabulary (`<mark data-vocamori-highlight="true">`) and optional suggested English words (`<mark data-vocamori-new-word="true">`), renders an instant hover card over highlighted words, and displays a draggable Shadow DOM lookup card (word, phrase or passage) when the learner selects text on a webpage.

## 3. Goal

Turn normal web reading into an interactive vocabulary-building experience where previously saved words reinforce themselves visually in new contexts and unfamiliar words or sentences can be translated, analyzed, and saved in one click.

## 4. Actors and Permissions

- **Anonymous or Authenticated Extension User**: Operates on any top-level `http:` or `https:` webpage allowed by the user's `siteMode` (`blacklist` or `whitelist`) and `siteRules`.

## 5. Scope

- DOM text-node scanning, `<mark>` injection, and `MutationObserver` incremental highlighting (`apps/ext/src/content/web/index.ts`).
- 6 highlight styles (`annotation`, `color`, `opacity`, `underline`, `bold`, `text-color`) and custom hex color in `apps/ext/src/features/highlighting/highlight.css`.
- Shadow DOM selection trigger button, word and phrase cards, hover tips and passage cards (`web.ts`, `web-bubble-styles.ts`, `web-bubble-helpers.ts`, `drag-card.ts`).
- Shared styles in the bubble's Shadow DOM supply the theme colors and control styling while the content script owns the existing DOM and interactions.
- Per-word lookup frequency counter (`record-word-lookup`, `get-word-lookup-count` in `apps/ext/src/features/vocabulary/background.ts`).
- Page vocabulary detection (`get-page-vocabulary` message used by the Side Panel `On page` scope).

## 6. Out of Scope

- Running inside `<iframe>` subframes (`if (window.top !== window) return;` at `web.ts:18`).
- Full-page or inline bilingual paragraph injection (`bilingualParagraphMode` is in `ALLOWED_PREFERENCE_KEYS` but not implemented in `web.ts`; see [`CONFLICT-004`](../../governance/conflicts.md#conflict-004-bilingualparagraphmode-preference-key-validated-in-shared-schema-but-unimplemented)).

## 7. Preconditions

- Extension is loaded in Chrome (`http://*/*` and `https://*/*` host permissions granted).
- Current page domain is permitted by `siteAllowed(location.hostname, siteMode, siteRules)`.

## 8. Functional Requirements

- **`REQ-019`**: Highlight saved vocabulary terms (`data-vocamori-highlight`) and optional 8+ letter English candidate words (`data-vocamori-new-word`) across DOM text nodes on allowed domains using the user's configured `highlightStyle` and `highlightColor`.
- **`REQ-020`** covers manual, smart and instant selection lookup, hover, contextual suggestions, saving, listening and passage navigation. See [reading on the web](../../product/requirements.md#reading-on-the-web).
- **`REQ-026` / `REQ-029`**: Word cards expose the active Deck and stage a five-second Undo when a saved word is removed.

## 9. Business Rules

**Analysis constants for REQ-019 and REQ-020.** [morphology-data.ts](../../../packages/dictionary/src/morphology-data.ts) holds stop words, irregular English lemma hints and clause pattern notes used by server analysis. The small 32-word hardcoded editorial reading catalog and its dead `reading` payload have been removed in favor of full translation providers and cleared bilingual SQLite snapshots. See the [local bilingual dictionary guide](../../operations/runbook.md#local-bilingual-dictionary).

- **`BR-SITE-001`** applies the [domain matching rule](../../product/requirements.md#captions-and-site-access) through `siteAllowed` before running page tools.
- Caption clicks can open the shared word card for a saved phrase or single word using the overlay’s supported language pair. Site restrictions still apply.
- **Selection translation.** [The preference pair](../FEAT-007-user-preferences-and-learning-overview/spec.md#9-business-rules) defaults to manual. Smart offers a button for individual words and opens phrases and passages directly. Instant also opens words. Alt+Shift+T explicitly looks up a selection. Key navigation settles for 300 ms. Selection lookup stays inactive until settings load. Site changes dismiss cards and clear pending actions. The website setting includes caption word cards, independently of video caption playback.
  - The shared classifier recognizes a single letter-based token, short contiguous phrases up to six words, and passages. A clause indicator, sentence punctuation or more than 100 characters takes the passage path for multiword selections. Short phrases support translation, speech and Deck saving.
  - The word card groups its save control with the destination Deck picker. A saved word's picker displays its saved Deck when all matching entries share one, or indicates multiple Decks otherwise. When a surface word matches multiple saved entries, the learner chooses the specific entry to move; the request is scoped to the current owner. An open move picker is dismissed before a delete picker opens, and vice versa.
  - The sentence card toolbar provides save and copy controls; copy reports success or failure through a live status message.
- **Ignored DOM elements.** Candidate discovery and highlighting share an exclusion for links, interactive form controls, scripts and styles, `code` and `pre`, page-owned marks, and editable regions. The editor check covers empty and `plaintext-only` attributes and inherited editing. When a region becomes editable, VocaMori removes its own marks from that region and can highlight the text again when editing is disabled. Selection lookup skips editor selections. Learners can still select readable text inside links and code.
- **Candidate discovery.** Apply the [English suggestion limits and exclusions](../../product/requirements.md#product-constraints) only when `newWordsEnabled` is active and the source language is English. Scan up to 350 eligible text nodes and normalize candidate words to lowercase.
- **Highlight boundaries.** Match inside eligible text nodes so adjacent paragraphs and excluded code cannot merge a saved term into an unrelated word. Use neighboring inline text to reject partial Latin or symbol terms. For a single CJK character, require a standalone word segment at the specific occurrence. For saved phrases, join adjacent text within the same inline run. Separate linked marks preserve formatting, whitespace and page event handlers. Hover, click and selection expansion use the full matched range.
- **Side Panel highlight preview.** Apply the selected style and color, then measure the composited sample text against the preview background. If contrast is below 4.5:1, the sample uses black or white text and the Side Panel explains the adjustment. Soft uses opaque preview text when it needs the fallback. The picker and saved preference retain the chosen color for webpage highlights. Forced-colors mode uses the browser's system palette.
- **Lookup Counter Cap (`vocabulary/background.ts:346`)**: `wordLookupCounts` stores integer counts per lowercase word, capped at `500` words (evicting the oldest key when exceeding 500) and syncing to `user_preferences.settings.lookupCounts`.

## 10. Main Flows

1. **Page Highlighting Flow**:
   - On `startWebContent()`, sends `{ type: "get-highlight-words" }` to background, which returns all saved words and their inflected forms (`?view=terms` cached for 5m/24h in `wordCache.terms`).
   - `refreshHighlights()` unwraps any old `<mark>` tags, normalizes text nodes, computes `candidateTerms` if `newWordsEnabled`, and calls `highlightTree()`. The scan prefilters terms with `wordsOnPage(vocabulary, text)` and matches longest terms first using the highlight boundary rules above.
   - The prefilter scans word segments when page text contains CJK and the vocabulary contains single-character CJK terms. It stops once all requested characters are found. The DOM scan resolves unambiguous Latin word edges from neighboring text and applies highlight changes after checking all boundaries.
   - Each scan reuses its regular expression match buffer and clones a prepared highlight with the chosen style. A match covering a full text node can replace it with the highlight directly. Partial or multiple matches use a fragment to keep the surrounding text together.
   - A `MutationObserver` batches added/changed DOM nodes via `requestAnimationFrame` and highlights them incrementally.
2. **Word Card & Hover Tip Flow**:
   - After 300 ms on a saved highlight with no open selection, the reader first tries a unique, owner-scoped cached translation. A miss uses an independent lookup channel in the [translation worker](../FEAT-002-multi-engine-translation-and-dictionary/spec.md#14-acceptance-criteria).
   - A click opens the [Word Card](../../prototype/word-card-prototype.html) with Translation, Definitions and Notes tabs. Hover uses the shared preview and opens the full card on request. The header offers pronunciation, Deck selection and save. Translation shows the selected meaning and available context. Word Shelf manages Known status. The card records explicit word lookups without displaying counts. Translate sentence makes the displayed sentence the explicit translation request. Definitions includes available morphology, examples and comparison. Notes loads the local study panel on activation. Switching tabs preserves drafts and does not count another lookup.
3. **Passage flow**
   - The [Passage Card](../../prototype/passage-card-prototype.html) keeps the source above Translation, Vocabulary and Grammar. The toolbar offers speech, copy and sentence save. Vocabulary shows suggested terms, the length-based English level estimate and article review. Grammar shows supplied patterns or an empty state. Comparison sends text to multiple services only on explicit request.
   - Source words support arrow navigation. Opening a word or recommended phrase preserves passage state. Back or Escape restores the originating term, expanded sections and scroll. Page scrolls and outside clicks dismiss the card. Scrolling inside the card keeps it open.

4. **Adjust and study**
   - Expand a captured selection inside one visible, unchanged prose block by adjacent word, sentence or paragraph. Undo restores the preceding span. An editor, hidden text, changed DOM or a block over 16,384 UTF-16 units can disable expansion. The [selection limit](../../product/requirements.md#product-constraints) still applies.
   - Automatic selection handling keeps nearby text local except for the existing explicit SiliconFlow context path. Bilingual dictionary lookups let the learner choose the meaning used on a new save. Local language detection is off by default and falls back to the configured pair.
   - The detail card or passage exposes notes and a quick review of up to five recent terms from the same article and language pair. This exercise is independent of scheduled Deck grades. Local history defaults off. Keep up to 50 recent items per account and up to 100 explicitly added notes separately. Store origin plus path and up to 400 context characters. An account-local HMAC over the path, origin and query separates articles without persisting raw query strings. Fragments do not affect the article. Unscoped legacy entries remain available through Word Shelf. Notes and quiz contents render in a nested closed shadow root. A path or query change closes the reader. A worker notification clears cards, Undo notices and highlights on owner transitions because local storage events are unavailable to content scripts. Word Shelf provides separate deletion controls. Private tabs cannot use the article history service.

## 11. Alternative Flows

- **Extension Context Invalidated Resilience (`messaging.ts:46`, `extension.test.ts:222`)**: If the extension was updated/reloaded while a tab remains open, `sendRuntimeMessageWithCallback` catches `Extension context invalidated` without throwing an unhandled exception and displays `"The extension was updated. Reload this page to continue."`

## 12. Edge Cases

- **Page Vocabulary Detection When Highlighting Is Disabled (`web.ts:242`, `extension.test.ts:994`)**: When the Side Panel sends `{ type: "get-page-vocabulary" }`, `wordsOnPage()` scans `document.body.innerText` against `terms` directly, returning all saved terms present on the page even if highlighting is disabled for that site.

## 13. Error Handling

- Selections over 2,000 normalized characters show a local limit notice without sending a request.
- Translation failure in card: Displays error message with a `"↻ Try again"` button (`word-retry`).

## 14. Acceptance Criteria

- **`AC-006-01` (`observed`)**: **Given** saved terms `["minutes", "C++", "猫", "勉強"]` on an allowed webpage, **When** `highlightTree` and `wordsOnPage` scan the page text, **Then** exact Unicode tokens, symbol terms (`C++`), and unspaced CJK terms are matched and wrapped in `<mark data-vocamori-highlight="true">`, while partial Latin substrings (e.g., `"learn"` inside `"relearn"`) are not matched.
- **`AC-006-02` (`observed`)**: **Given** `autoTranslateSelection = true`, **When** a user selects a single word on a webpage, **Then** the icon appears unless instant word lookup is on. **When** the user selects a multi-word phrase, **Then** the corresponding phrase or passage card opens after selection settles. Whenever the trigger is shown, place the icon just above the mouse release point, or beside it if there is no room above. Keep it inside the viewport. Keyboard selection anchors it beside the text. Keep the button background transparent with no border or shadow, including on hover. Retain the keyboard focus outline.
- **`AC-006-03` (`observed`)**: **Given** a single word looked up in the Word Card, **When** the user clicks the Heart (`♥`) button, **Then** it saves/removes the word in the active deck without changing `knownWords`.
- **`AC-006-04` (`observed`)**: **Given** an open translation card, **When** the user drags `.long-head`, `.head`, or `.hover-header`, **Then** `makeDraggableCard` repositions the card within `[12px, viewport - size - 12px]` without intercepting clicks on action buttons inside the header.
- **`AC-006-05` (`observed`)**: **Given** a normalized web selection of 2,000 characters, **When** the user selects it, **Then** the translation control is available; a selection over 2,000 characters does not issue a translation request.

- **`AC-006-06` (`observed`)** An open translation card exposes an accessible dialog name and a named close control.

- **`AC-006-07` (`observed`)** Initial or newly inserted text in an editor, code block, inline code or a page-owned mark receives no VocaMori highlights. Entering edit mode or moving highlighted text into an editor removes VocaMori's marks from the editable content. Selecting and typing in an editor use the page's native behavior.

- **`AC-006-08` (`observed`)** The Side Panel keeps sample text at or above 4.5:1 contrast in light and dark mode for each selectable highlight style. It explains a preview adjustment and retains the original color in the picker and stored preference. Changing the system theme refreshes the preview. At 320 and 368 px, the suggestions switch and appearance choices fit their controls in English and Vietnamese.

- **`AC-006-09` (`observed`)** Initial and inserted reading content highlights an exact saved word when the following block begins without source whitespace. Inline formatting inside a larger Latin word does not create an additional match. A saved phrase split across inline emphasis resolves to the same lookup from each linked mark. A standalone occurrence of a single CJK character does not cause that character to be marked inside another segmented word.

- **`AC-006-10` (`observed`)** The click and hover word cards keep their rendered bounds inside the viewport when a long translation loads. Opening the full hover card by keyboard focuses Back. Returning restores focus to the preview action. Both card types support Left, Right, Home and End on tabs. Arrow keys inside the Deck selector keep the card open. In compact hover mode keyboard focus skips unloaded Deck controls.

- **`AC-006-11` (`observed`)** At 320 px, a translated passage card keeps all toolbar buttons inside its bounds and the Close button dismisses the card.

- **`AC-006-12`** When a domain is excluded, the trigger, shortcut, hover and automatic translation stay inactive. Selection inside or across a native editor causes no lookup.
- **`AC-006-13`** A short phrase selection such as “put off” opens the phrase card and supports speech and vocabulary saving without overriding a learner’s chosen bilingual sense. When offline, saved items and eligible cached results remain available. An uncached selection receives no new IPA or translation.
- **`AC-006-14`** At 320 px, a reader can drill into a passage term, return by keyboard and dismiss the card by scrolling the page. Placement uses rendered bounds and available space.
- **`AC-006-15`** From a selected term the learner can extend to either adjacent word, a sentence or a paragraph and step back. Never include an editor or exceed the existing selection limit.
- **`AC-006-16`** A brief pointer crossing triggers no lookup. After 300 ms hover prefers a unique local translation and yields to an open reading card. Repeated audio controls stop playback.
- **`AC-006-17`** With local history enabled an explicit lookup contributes to a page summary and recall exercise. Hover never records history. Disabling collection stops new entries. Explicit notes are independent and Word Shelf can erase them. History and notes are partitioned by account, with no cross-page list in content scripts. Two pages sharing a path and differing in their query have independent lookups, notes and erasure. Changing accounts clears the previous card and hover text.
- **`AC-006-18`** The shared word card shows available IPA beside the speaker and an explicit missing state for English words. Page Undo is limited to the origin tab. A reload in that tab recovers the remaining time.

## 15. Related API/Data Contracts

- Extension Messages: `reading-account-changed`, `reading-tools`, `get-highlight-words`, `refresh-highlights`, `open-word-card`, `get-page-vocabulary`, `translate-selection`, `record-word-lookup`, `get-word-lookup-count`, `save-word`, `delete-word`, `save-selection-sentence`, `sync-pending-sentences` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@vocamori/shared` (`linguistics`, `preferences`, `constants`, `utils`)
- `@vocamori/ui/tokens.css`

## 17. Implementation References

**[VocaMori Dictionary lookup](../FEAT-002-multi-engine-translation-and-dictionary/spec.md#hybrid-lookup).** For page lookups, the existing site checks run before cache reuse. Selecting a sense changes the save fields without recording another lookup. Contextual suggestions cannot replace the selected sense. Saved spellings and lemmas use the existing highlight rules.

- `apps/ext/entrypoints/web.content.ts`
- `apps/ext/src/content/web/index.ts`
- `apps/ext/src/content/web/expand-selection.ts`, `insight.ts`, `reading-audio.ts`, `learning.ts`, `apps/ext/src/features/translation/learning-worker.ts` and `apps/ext/src/ui/sidepanel/reading-history.ts`
- `apps/ext/src/content/web/selection.ts`, `selection-position.ts`, `word-card.ts`, `passage-card.ts`, `card-tabs.ts`, `card-tools.ts`, `reading.css` and `passage.css`
- [Shared card styles](../../../packages/learning-ui/src/lookup/card.css) and [labels and navigation](../../../packages/learning-ui/src/lookup/card-model.ts)
- `packages/shared/src/linguistics/phrases.ts`
- `apps/ext/src/content/web/bubble-helpers.ts`
- `apps/ext/src/content/web/bubble-styles.ts`
- `apps/ext/src/content/web/drag-card.ts`
- `apps/ext/src/features/highlighting/highlight.css`
- `apps/ext/src/platform/messaging/index.ts`

## 18. Test References

- `apps/ext/tests/expand-selection.test.ts`, `apps/ext/tests/reading-study.test.ts`
- `apps/ext/tests/reading-selection.test.ts`, `apps/ext/tests/selection-translation.test.ts` and `packages/shared/tests/shared.test.ts`
- `apps/ext/tests/extension.test.ts`
- `apps/ext/tests/extension-modules.test.ts`
- `apps/ext/tests/drag-card.test.ts`
- `apps/ext/tests/highlight-style.test.ts`
- `scripts/testing/browser/test-phase-2a-browser.ts` covers a plaintext editor selection and ordinary reader lookup, Popup overlapping lookup and phonetic formatting. See the [packaged Chromium audit](../../operations/product-engineering-audit.md#extension-reader-editors-and-code) for reader highlighting and editing mode coverage.
- The [Side Panel contrast comparison](../../operations/product-engineering-audit.md#side-panel-highlight-preview-contrast) covers all six preview styles, color persistence, live theme changes, forced colors and narrow layout. The cross-surface Chromium suite tests a low-contrast color across a theme switch. The [layout suite](../../../scripts/testing/browser/test-audit-layout-browser.ts) checks that each label stays within its control.
- The [highlight scan benchmark](../../operations/product-engineering-audit.md#highlight-scan-performance) compares Chromium scan time and checks that the same words are highlighted across hidden elements, line breaks, inline layouts, excluded regions and CJK segments. The [tail latency follow-up](../../operations/product-engineering-audit.md#nested-inline-scan-tail-latency) repeats the original nested-inline case and uses a fixture with varied markup.
- The [reader card comparison](../../operations/product-engineering-audit.md#reader-word-card-focus-and-viewport-bounds) verifies keyboard focus, Deck arrow keys, long translations and passage toolbar access in the packaged Extension in English and Vietnamese. Extension tests cover keyboard event scope, focus restoration and resize positioning.

- A controlled Chrome for Testing 157 reader at 375 px verified the linked “put off” hover, Tab through compact controls, Enter on Details, Escape and a Deck change from Travel to My words with ArrowUp. In the offline guest fixture only the selected record changed in local storage. A query change and a simulated account transition removed the corresponding open cards.

## 19. Known Gaps

The speaker can still use text-to-speech for a word without IPA.

- Phrase boundaries are heuristic. The shared analyzer currently returns no grammar patterns. The separate offline experiment is outside the reader bundle. Translation quality and context use depend on the configured provider. A selection covering almost the entire viewport may still overlap the card.

- `CONFLICT-004`: `bilingualParagraphMode` exists in `ALLOWED_PREFERENCE_KEYS` but is not implemented in `web.ts`.
- Inline phrase matching covers each scanned subtree. Inserting a single fragment beside already highlighted text may require a refresh.
- The outer Shadow DOM remains open. Page scripts can inspect visible word cards and observe keyboard events. A closed notes panel limits direct DOM access but does not provide isolation from a hostile page. Different query strings for the same article, including tracking parameters, produce separate recaps.
- Local variant matching is limited to registered forms. Cloud form matches depend on the authenticated index. The card asks which record to move or remove for non-exact or ambiguous matches.

## 20. Open Questions

## Extension workflow update

Open Reading history and notes from Word Shelf. Account-scoped history collection is configured under Settings. Only trusted extension documents may manage the entire collection.
