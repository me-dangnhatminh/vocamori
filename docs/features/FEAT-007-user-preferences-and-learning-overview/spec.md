---
id: FEAT-007
title: User Preferences Synchronization & Learning Center Dashboard
type: feature-spec
status: draft
owner: shared-domain
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: partial
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - ADR-006
related_docs:
  - FEAT-001
  - FEAT-003
  - DOC-CONTRACT-001
  - DOC-CONFLICTS-001
  - DOC-TRACE-001
---

# FEAT-007: User Preferences Synchronization & Learning Center Dashboard

Shared normalizes legacy or malformed stored values for reads and validates whole patches before writes. Web preference loading, optimistic updates and Recall configuration live in `features/preferences/`. Chrome persistence and synchronization live in the Extension preferences feature. During sign-in the worker attempts an owner-checked preference refresh after queue replay, including when sentence replay fails. The worker gates content patches to fields used by their surface and acknowledges them without returning cached account preferences.

## 1. Metadata
- **Feature ID**: `FEAT-007`
- **Status**: `draft` (retrospective specification of verified implementation)
- **Implementation State**: `existing`
- **Evidence Level**: `observed`
- **Owner**: `shared-domain` / `backend`

## 2. Feature Overview
Provides:
1. **Cross-Platform User Preferences Validation & Synchronization**: Validates and sanitizes 26 whitelisted preference keys (`sanitizePreferenceSettings` in `@lingora/shared/preferences`), migrates legacy `book`/`desk` keys, and synchronizes settings across `chrome.storage.sync`, `window.localStorage`, and `public.user_preferences` (`GET / PATCH /api/preferences`). Per-Deck Recall settings are stored on Web and the server, rather than Chrome sync storage.
2. **Learning Center Overview Dashboard (`/home`)**: Displays real-time account progress metrics and recent activity (`GET /api/learning/overview` → `public.learning_overview()` RPC).

## 3. Goal
Ensure user settings (languages, translation engines, subtitle modes, highlight styles, site rules, known words, and deck lists) stay consistent across Web and Extension, and give authenticated learners an immediate overview of their learning momentum at `/home`.

## 4. Actors and Permissions
- **Anonymous Extension User**: Preferences are stored locally in `chrome.storage.sync` and queued in `chrome.storage.local.pendingPreferences` until sign-in.
- **Authenticated User (`authenticated`)**: Preferences are persisted in `public.user_preferences` (`user_id = auth.uid()`) and overview metrics are queried via `public.learning_overview()`.

## 5. Scope
- Preference schema validation, highlight normalization, domain normalization, and legacy key migration (`packages/shared/src/preferences/index.ts`, `packages/shared/src/vocabulary/index.ts`).
- Next.js preferences API (`GET/PATCH /api/preferences`, `apps/web/src/features/preferences/server.ts`) and trigger `preference_decks` (`sync_preference_decks()`).
- Extension preference sync service (`apps/extension/src/features/preferences/background.ts`) and UI settings panels (`apps/extension/src/ui/popup/controller.ts`, `apps/extension/src/ui/sidepanel/controller.ts`).
- Web Learning Center context (`LearningCenterContext.tsx`) and `/home` dashboard (`apps/web/src/app/home/page.tsx`, `overview-server.ts`, `public.learning_overview()`).

## 6. Out of Scope
- Syncing custom YouTube transcripts (`lingora-youtube-transcripts-v1:{userId}`) through `/api/preferences`.

## 7. Preconditions
- For `/api/preferences` and `/api/learning/overview`: Caller provides a valid Bearer access token.

## 8. Functional Requirements
- **`REQ-021`**: Validate, sanitize (`sanitizePreferenceSettings`), merge, and sync the 26 allowed preference keys via `GET / PATCH /api/preferences`, automatically migrating legacy `vocabularyBooks`/`vocabularyDesks` and `activeBook`/`activeDesk` keys.
- **`REQ-022`**: Compute and display `wordCount`, `sentenceCount`, `deckCount`, `dueCount`, `newCount`, `masteredCount`, `reviewsLast7Days`, and the 12 most recent activities (`word`, `sentence`, `review`) at `/home` via `GET /api/learning/overview`.
- **`REQ-024`**: Store an interface language independently from the translation target; choose `vi` or `en` and default from the browser language when unset. Localization coverage is partial.
- When no preference is stored, selection auto-translation defaults to `false` and the highlight style defaults to `text-color`. Existing stored choices remain in effect.

## 9. Business Rules

The existing `activeDeck` preference is also changed by lookup Deck pickers. Web refreshes it on focus and asks the linked Extension to sync it after a successful Web update; Extension changes use the existing owner-scoped preference queue.
- **26 Whitelisted Preference Keys (`packages/shared/src/preferences/index.ts`)**:
  - Booleans: `enabled`, `autoTranslateSelection`, `savedWordHoverTranslation`, `newWordsEnabled`, `autoPauseSubtitle`, `bilingualParagraphMode`.
  - Strings (`<= 100` NFC chars): `sourceLanguage`, `targetLanguage`, `translationEngine`, `captionEngine`, `siliconflowModel`, `pronunciationAccent`, `siteMode`, `highlightStyle`, `highlightColor`, `activeDeck`.
  - Strict Enums:
    - `subtitleSpeed`: `0.5 | 0.75 | 1.0 | 1.25 | 1.5`
    - `subtitleMode`: `"original" | "target" | "bilingual" | "multilingual" | "blur"`
    - `subtitleSecondaryLanguage`: one of the 11 `SUPPORTED_LANGUAGES` codes
    - `subtitleFontSize`: `"sm" | "md" | "lg"`
    - `uiLanguage`: `"vi" | "en"`
  - Structured Collections:
    - `knownWords` & `vocabularyDecks`: `string[]` (`<= 500` items, each `1..60` NFC chars, deduplicated).
    - `lookupCounts`: `Record<string, number>` (`<= 500` entries, key matches `/^\p{L}[\p{L}\p{M}'’\-]*$/u`, value is integer `0..1,000,000`).
    - `siteRules`: `{ blacklist: string[], whitelist: string[] }` (both arrays required, each `<= 500` items, each item `<= 253` chars, normalized to lowercase trimmed unique strings).
    - `recallSettings`: at most 500 Deck-name entries, each a validated Recall setup or `null` to remove that Deck's setup. Web retains owner-scoped pending changes locally and retries after reconnecting; the server atomically merges each Deck entry so different Deck edits do not replace one another. Extension keeps this Web-only setting out of `chrome.storage.sync` to avoid its per-item quota.
- **All-or-Nothing Validation (`preferences/index.ts:84`)**: Unknown keys are silently stripped, but if any recognized key has an invalid type or violates bounds, `sanitizePreferenceSettings` returns `null` and `PATCH /api/preferences` returns HTTP `400` `{ error: "Invalid preferences" }`.
- The Web `/settings` page exposes language, text and caption engines, and `siliconflowModel`. The Web and Extension translation services forward that model for SiliconFlow requests; an explicit Extension request model takes precedence. Caption caches are invalidated or keyed when the model changes. The Extension obtains settings through the existing preference sync.
- **Non-Destructive Deck Sync (`BR-DECK-002`)**: Updating `user_preferences.settings.vocabularyDecks` triggers `sync_preference_decks()`, which inserts any new deck names into `public.decks` and never deletes existing decks.
- **Mutually Exclusive `dueCount` and `newCount` (`BR-SRS-001`)**: In `learning_overview()`, `dueCount` counts words where `review_stage <> 'new' and due_at <= now()`, while `newCount` counts words where `review_stage = 'new'`.

## 10. Main Flows
1. **Preference Patch & Merge Flow (`PATCH /api/preferences`)**:
   - Client sends a partial preference patch (e.g., `{ targetLanguage: "ja", subtitleSpeed: 1.25 }`).
   - `handlePatchPreferencesRequest` validates the patch via `sanitizePreferenceSettings(body)`.
   - Calls the owner-scoped `merge_user_preferences` RPC to atomically merge top-level fields and per-Deck Recall entries, then returns `{ settings, updatedAt }`.
2. **Learning Overview Flow (`GET /api/learning/overview` → `/home`)**:
   - `/home` calls `GET /api/learning/overview` with the user's Bearer token.
   - `handleLearningOverviewRequest` executes `account.database.rpc("learning_overview")`.
   - `/home` renders stat cards (`Saved words`, `Due today`, `New words`, `Saved sentences`, `Decks`), a retention progress bar (`round(masteredCount / wordCount * 100)%`), quick navigation cards, and the 12-item recent activity feed.

## 11. Alternative Flows
- **Offline Preference Queueing Per Owner (`apps/extension/src/features/preferences/background.ts`)**:
  - If `syncPreferences(patch)` is called while signed out, changes are stored in `chrome.storage.local.pendingPreferences`.
  - If called while signed in as `ownerId` but offline, changes are merged into `pendingPreferencesByOwner[ownerId]` so each user's unsynced preference changes remain isolated if accounts are switched before connectivity returns.

## 12. Edge Cases
- **Serialized Web Preference Writes**: `features/preferences/use-preferences.ts` sequences patches and rejects late reads after an optimistic edit. Account changes abort pending reads and prevent earlier writes from applying their result to the current session.

## 13. Error Handling
- `400 Bad Request`: `"Invalid JSON"`, `"Invalid preferences"` (empty or schema-invalid patch).
- `401 Unauthorized`: `"Sign in required"`.
- `503 Service Unavailable`: `"Preferences service unavailable"`, `"Learning Center unavailable"`.

## 14. Acceptance Criteria
- **`AC-007-01` (`observed`)**: **Given** a preference payload containing legacy keys `{ activeDesk: "JLPT", vocabularyBooks: ["My words", "JLPT"], unknownKey: 123 }`, **When** `sanitizePreferenceSettings` runs, **Then** it migrates `activeDesk` → `activeDeck`, `vocabularyBooks` → `vocabularyDecks`, strips `unknownKey`, and returns a valid sanitized object.
- **`AC-007-02` (`observed`)**: **Given** existing `user_preferences` on the server `{ sourceLanguage: "en", targetLanguage: "vi" }`, **When** `PATCH /api/preferences` is called with `{ targetLanguage: "ja" }`, **Then** `sourceLanguage: "en"` is preserved and `{ settings: { sourceLanguage: "en", targetLanguage: "ja" } }` is saved.
- **`AC-007-03` (`observed`)**: **Given** an authenticated user with 1 reviewed word that is now due (`review_stage = 'review'`, `due_at <= now()`) and 1 unreviewed word (`review_stage = 'new'`), **When** `learning_overview()` executes, **Then** `dueCount` is `1` and `newCount` is `1` with zero overlap.
- **`AC-007-04` (`observed`)**: **Given** a failed `PATCH /api/preferences` while User A is signed into the Extension, **When** User B signs in afterwards, **Then** User A's queued patch remains in `pendingPreferencesByOwner[userA]` and is not applied to User B's account.
- **`AC-007-05` (`observed`)**: **Given** a `uiLanguage` preference, **When** it is validated, **Then** `vi` and `en` are accepted and other values are rejected independently of `targetLanguage`.

- **`AC-007-06` (`observed`)**: **Given** the Extension popup at 320 or 368 px, **When** its language controls are displayed, **Then** the interface language occupies its own row and the learning and target language selectors remain readable on the next row.
- **`AC-007-07` (`observed`)**: **Given** an authenticated user edits a Deck's Recall setup while offline, **When** Web reconnects under the same account, **Then** it retries the owner-scoped change, preserves other Decks' cloud settings, and does not assign the change to another account.

- **`AC-007-08` (`observed`)** Settings groups interface and learning languages, translation providers, and appearance. If an optimistic interface language change fails to sync, the selected language stays on screen and the learner can retry saving it.

## 15. Related API/Data Contracts
- OpenAPI: `GET /api/preferences`, `PATCH /api/preferences`, `GET /api/learning/overview` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- JSON Schema: [`docs/contracts/preferences.schema.json`](../../contracts/preferences.schema.json).
- Extension Messages: `sync-preferences` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies
- `@lingora/shared` (`preferences`, `vocabulary`, `constants`)
- `FEAT-001` (Auth & `userClient`)

## 17. Implementation References
- `packages/shared/src/preferences/index.ts`
- `packages/shared/src/vocabulary/index.ts`
- `apps/web/src/app/api/preferences/route.ts`
- `apps/web/src/app/api/learning/overview/route.ts`
- `apps/web/src/features/preferences/server.ts`
- `apps/web/src/features/learning-center/overview-server.ts`
- `apps/web/src/features/learning-center/LearningCenterContext.tsx`
- `apps/web/src/features/preferences/recall-settings-storage.ts`
- `apps/web/src/app/home/page.tsx`
- `apps/extension/src/features/preferences/background.ts`
- `apps/extension/src/platform/storage/index.ts`
- `supabase/migrations/20261025000000_core_v1.sql`
- `supabase/migrations/20261026000000_learning_center.sql`
- `supabase/migrations/20261028000000_vocab_sync_and_crud.sql`
- `supabase/migrations/20261123010000_preferences_atomic_merge.sql`

## 18. Test References
- `scripts/test-audit-layout-browser.cjs` (Chromium popup layout using production markup)
- `packages/shared/tests/shared.test.cjs` (Tests 4 & 8)
- `apps/extension/tests/localize-ui.test.cjs` (catalog coverage for fixed UI strings and preservation of learner content)
- `apps/extension/tests/learning-center-api.test.cjs` (`"preferences merge preserves existing values and rejects unsupported settings"`, `"review and overview handlers expose account and RPC failures"`)
- `apps/extension/tests/vocabulary-sync.test.cjs` (`"failed preference updates remain queued for their owner only"`)
- `apps/extension/tests/shared-linguistics.test.cjs` (`"legacy settings migration preserves current Deck values and drops old keys"`)
- `supabase/tests/learning_center.sql`
- `apps/extension/tests/recall-settings-sync.test.cjs` (account isolation, retries, local unowned legacy preservation and per-Deck deletion)
- `apps/extension/tests/preferences-owner-race.test.cjs` (atomic rejection, restricted content patches, offline account projection, and Web-only Recall settings excluded from Chrome sync quota)
- `apps/web/src/features/preferences/__tests__/use-preferences.test.tsx` (legacy cache, late reads, and optimistic language retry)
- `supabase/tests/recall_preferences.sql` (atomic per-Deck merge and deletion)

## 19. Known Gaps
- Phase 1 was closed with [`P1-DEBT-02`](../../STATES.md#phase-1-closure--quick-wins--trust-repair-2026-10-28) still open: a full two-language audit of all Web and Extension states remains required. Chrome checks covered dynamic Popup, Side Panel practice, word-card, and YouTube controls; language changes preserve learner text and answers. Remaining application-generated errors, empty states, tooltips, accessible names and locale formatting must be inventoried and verified before claiming full coverage.
- `CONFLICT-003`: the model setting is exposed on Web and synchronized for Extension translation; the Extension does not yet offer its own model control.
- `CONFLICT-004`: `bilingualParagraphMode` is validated by `sanitizePreferenceSettings` but not wired to webpage rendering.
- Legacy unscoped `lingora-recall-settings-v1` remains on the device and is not automatically assigned to an account because its owner cannot be verified; new settings use owner-scoped keys.

## 20. Open Questions
