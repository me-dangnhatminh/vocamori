---
id: FEAT-006
title: Web Page Vocabulary Highlighting, Hover Card & Selection Bubble
type: feature-spec
status: draft
owner: extension
version: 1.0.1
last_reviewed: 2026-12-13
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

Injected into `http://*/*` and `https://*/*` top-level frames (`apps/ext/entrypoints/web.content.ts` → `apps/ext/src/content/web/index.ts`), this feature scans DOM text nodes to highlight the learner's saved vocabulary (`<mark data-lingora-highlight="true">`) and optional suggested English words (`<mark data-lingora-new-word="true">`), renders an instant hover card over highlighted words, and displays a draggable Shadow DOM lookup card (Word Card or Long Sentence Analysis Card) when the learner selects text on a webpage.

## 3. Goal

Turn normal web reading into an interactive vocabulary-building experience where previously saved words reinforce themselves visually in new contexts and unfamiliar words or sentences can be translated, analyzed, and saved in one click.

## 4. Actors and Permissions

- **Anonymous or Authenticated Extension User**: Operates on any top-level `http:` or `https:` webpage allowed by the user's `siteMode` (`blacklist` or `whitelist`) and `siteRules`.

## 5. Scope

- DOM text-node scanning, `<mark>` injection, and `MutationObserver` incremental highlighting (`apps/ext/src/content/web/index.ts`).
- 6 highlight styles (`annotation`, `color`, `opacity`, `underline`, `bold`, `text-color`) and custom hex color in `apps/ext/src/features/highlighting/highlight.css`.
- Shadow DOM selection trigger button, Word Card (compact + expanded Detail view), Hover Tip Card, and Long Sentence Card (`web.ts`, `web-bubble-styles.ts`, `web-bubble-helpers.ts`, `drag-card.ts`).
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

- **`REQ-019`**: Highlight saved vocabulary terms (`data-lingora-highlight`) and optional 8+ letter English candidate words (`data-lingora-new-word`) across DOM text nodes on allowed domains using the user's configured `highlightStyle` and `highlightColor`.
- **`REQ-020`**: Provide Shadow DOM hover translation cards for highlighted words, manual/auto selection translation bubbles (Word Card vs. Long Sentence Card with CEFR & key-term chips), heart/known toggles, US/UK audio playback, and per-word lookup counters.
- **`REQ-026` / `REQ-029`**: Word cards expose the active Deck and stage a five-second Undo when a saved word is removed.

## 9. Business Rules

- **`BR-SITE-001`** applies the [domain matching rule](../../product/requirements.md#captions-and-site-access) through `siteAllowed` before running page tools.
- **Selection Auto-Translate Rule (`web.ts:435`, `PopupMarkup.tsx:86`)**:
  - Single-word selections (`selectedWordToken(text) !== null`) **always** show the small floating Lingora icon trigger button (`showSelectionTrigger`) first rather than opening the popup card immediately.
  - Multi-word phrase/sentence selections open the Long Sentence Card immediately when `autoTranslateSelection === true`, or show the floating trigger button when `autoTranslateSelection === false`.
  - With no saved setting, `autoTranslateSelection` is `false` and the default highlighting style is `text-color`.
  - The word card groups its save control with the destination Deck picker. A saved word's picker displays its saved Deck when all matching entries share one, or indicates multiple Decks otherwise. When a surface word matches multiple saved entries, the learner chooses the specific entry to move; the request is scoped to the current owner. An open move picker is dismissed before a delete picker opens, and vice versa.
  - The sentence card toolbar provides save and copy controls; copy reports success or failure through a live status message.
- **Ignored DOM elements.** Candidate discovery and highlighting share an exclusion for links, interactive form controls, scripts and styles, `code` and `pre`, page-owned marks, and editable regions. The editor check covers empty and `plaintext-only` attributes and inherited editing. When a region becomes editable, Lingora removes its own marks from that region and can highlight the text again when editing is disabled. Selection lookup skips editor selections. Learners can still select readable text inside links and code.
- **Candidate discovery.** Apply the [English suggestion limits and exclusions](../../product/requirements.md#product-constraints) only when `newWordsEnabled` is active and the source language is English. Scan up to 350 eligible text nodes and normalize candidate words to lowercase.
- **Highlight boundaries.** Match inside eligible text nodes so adjacent paragraphs and excluded code cannot merge a saved term into an unrelated word. Use neighboring inline text to reject partial Latin or symbol terms. For a single CJK character, require a standalone word segment at the specific occurrence. A highlight stays within one text node.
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
   - Hovering `<mark data-lingora-highlight>` (when `savedWordHoverTranslation === true`) opens `hoverTip` (`renderWordCard`), checking `hoverCache` (max 300 entries) before sending `translate-selection`.
   - Clicking a `<mark>` or clicking the selection trigger button on a single word opens `bubble` as a draggable Word Card (`makeDraggableCard`), increments the lookup counter (`record-word-lookup`), allows toggling Known (`☑`/`☐`) or Saved (`♥`), switching `US`/`UK` pronunciation, and expanding `"Chi tiết"` (`detail = true`) to view morphology, Free Dictionary definitions, examples, and page context.
3. **Long Sentence Card Flow**:
   - Selecting a phrase/sentence (`usesSentenceCard(text) === true`) opens `bubble.long`, sends `translate-selection` (`<= 2,000` chars), renders the translation, engine badge, CEFR level, clickable `"Key Vocabulary (Click to save)"` chips (`analyzeSourceText`), and a `"Save sentence"` button (`save-selection-sentence`).

## 11. Alternative Flows

- **Extension Context Invalidated Resilience (`messaging.ts:46`, `extension.test.ts:222`)**: If the extension was updated/reloaded while a tab remains open, `sendRuntimeMessageWithCallback` catches `Extension context invalidated` without throwing an unhandled exception and displays `"The extension was updated. Reload this page to continue."`

## 12. Edge Cases

- **Page Vocabulary Detection When Highlighting Is Disabled (`web.ts:242`, `extension.test.ts:994`)**: When the Side Panel sends `{ type: "get-page-vocabulary" }`, `wordsOnPage()` scans `document.body.innerText` against `terms` directly, returning all saved terms present on the page even if highlighting is disabled for that site.

## 13. Error Handling

- Selection `> 2,000` chars: Ignored by `lookupSelection()` or rejected by background with `"Select up to 2,000 characters and check the language settings."`
- Translation failure in card: Displays error message with a `"↻ Try again"` button (`word-retry`).

## 14. Acceptance Criteria

- **`AC-006-01` (`observed`)**: **Given** saved terms `["minutes", "C++", "猫", "勉強"]` on an allowed webpage, **When** `highlightTree` and `wordsOnPage` scan the page text, **Then** exact Unicode tokens, symbol terms (`C++`), and unspaced CJK terms are matched and wrapped in `<mark data-lingora-highlight="true">`, while partial Latin substrings (e.g., `"learn"` inside `"relearn"`) are not matched.
- **`AC-006-02` (`observed`)**: **Given** `autoTranslateSelection = true`, **When** a user selects a single word on a webpage, **Then** only the floating `.selection-trigger` icon appears; **When** the user selects a multi-word phrase, **Then** the `.bubble.long` translation card opens immediately.
- **`AC-006-03` (`observed`)**: **Given** a single word looked up in the Word Card, **When** the user clicks the Heart (`♥`) button, **Then** it saves/removes the word in the active deck without altering the Known (`☑`) state, and **When** the user clicks the Known button, **Then** it updates `knownWords` without deleting the saved word.
- **`AC-006-04` (`observed`)**: **Given** an open translation card, **When** the user drags `.long-head`, `.head`, or `.hover-header`, **Then** `makeDraggableCard` repositions the card within `[12px, viewport - size - 12px]` without intercepting clicks on action buttons inside the header.
- **`AC-006-05` (`observed`)**: **Given** a normalized web selection of 2,000 characters, **When** the user selects it, **Then** the translation control is available; a selection over 2,000 characters does not issue a translation request.

- **`AC-006-06` (`observed`)** An open translation card exposes an accessible dialog name and a named close control.

- **`AC-006-07` (`observed`)** Initial or newly inserted text in an editor, code block, inline code or a page-owned mark receives no Lingora highlights. Entering edit mode or moving highlighted text into an editor removes Lingora's marks from the editable content. Selecting and typing in an editor use the page's native behavior.

- **`AC-006-08` (`observed`)** The Side Panel keeps sample text at or above 4.5:1 contrast in light and dark mode for each selectable highlight style. It explains a preview adjustment and retains the original color in the picker and stored preference. Changing the system theme refreshes the preview. At 320 and 368 px, the suggestions switch and appearance choices fit their controls in English and Vietnamese.

- **`AC-006-09` (`observed`)** Initial and inserted reading content highlights an exact saved word when the following block begins without source whitespace. Inline formatting inside a larger Latin word does not create an additional match. A standalone occurrence of a single CJK character does not cause that character to be marked inside another segmented word.

- **`AC-006-10` (`observed`)** The click and hover word cards keep their rendered bounds inside the viewport when a long translation loads. After opening Details with the keyboard, focus moves to Back. Returning to the compact card restores focus to Details. Arrow keys inside the Deck selector keep the card open.

- **`AC-006-11` (`observed`)** At 320 px, a translated passage card keeps all toolbar buttons inside its bounds and the Close button dismisses the card.

## 15. Related API/Data Contracts

- Extension Messages: `get-highlight-words`, `refresh-highlights`, `open-word-card`, `get-page-vocabulary`, `translate-selection`, `record-word-lookup`, `get-word-lookup-count`, `save-word`, `delete-word`, `save-selection-sentence`, `sync-pending-sentences` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@lingora/shared` (`linguistics`, `preferences`, `constants`, `utils`)
- `@lingora/ui/tokens.css`

## 17. Implementation References

- `apps/ext/entrypoints/web.content.ts`
- `apps/ext/src/content/web/index.ts`
- `apps/ext/src/content/web/bubble-styles.ts`
- `apps/ext/src/content/web/bubble-helpers.ts`
- `apps/ext/src/content/web/bubble-styles.ts`
- `apps/ext/src/content/web/drag-card.ts`
- `apps/ext/src/features/highlighting/highlight.css`
- `apps/ext/src/platform/messaging/index.ts`

## 18. Test References

- `apps/ext/tests/extension.test.ts`
- `apps/ext/tests/extension-modules.test.ts`
- `apps/ext/tests/drag-card.test.ts`
- `apps/ext/tests/highlight-style.test.ts`
- `scripts/testing/browser/test-phase-2a-browser.ts` covers a plaintext editor selection and ordinary reader lookup, Popup overlapping lookup and phonetic formatting. See the [packaged Chromium audit](../../operations/product-engineering-audit.md#extension-reader-editors-and-code) for reader highlighting and editing mode coverage.
- The [Side Panel contrast comparison](../../operations/product-engineering-audit.md#side-panel-highlight-preview-contrast) covers all six preview styles, color persistence, live theme changes, forced colors and narrow layout. The cross-surface Chromium suite tests a low-contrast color across a theme switch. The [layout suite](../../../scripts/testing/browser/test-audit-layout-browser.ts) checks that each label stays within its control.
- The [highlight scan benchmark](../../operations/product-engineering-audit.md#highlight-scan-performance) compares Chromium scan time and checks that the same words are highlighted across hidden elements, line breaks, inline layouts, excluded regions and CJK segments. The [tail latency follow-up](../../operations/product-engineering-audit.md#nested-inline-scan-tail-latency) repeats the original nested-inline case and uses a fixture with varied markup.
- The [reader card comparison](../../operations/product-engineering-audit.md#reader-word-card-focus-and-viewport-bounds) verifies keyboard focus, Deck arrow keys, long translations and passage toolbar access in the packaged Extension in English and Vietnamese. Extension tests cover keyboard event scope, focus restoration and resize positioning.

## 19. Known Gaps

- `CONFLICT-004`: `bilingualParagraphMode` exists in `ALLOWED_PREFERENCE_KEYS` but is not implemented in `web.ts`.
- A saved phrase divided among multiple text nodes by inline markup cannot be wrapped as one highlight.
- The highlight list contains inflected forms as well as saved surface words, but word-card move/delete candidate lookup matches saved surface words. An inflected form can therefore appear saved while no exact candidate is available. Resolving it requires an owner-scoped form-to-lexeme mapping and an explicit choice when multiple entries match; the card must not guess an identity.
- Browser verification of changing a saved word's Deck and keyboard navigation from page text into the hover card remains pending.

## 20. Open Questions
