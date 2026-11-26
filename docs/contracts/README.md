---
id: DOC-CONTRACT-001
title: Lingora Interface Contracts Catalog & Provenance
type: contract-index
status: draft
owner: backend
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-ARCH-001
related_docs:
  - FEAT-001
  - FEAT-002
  - FEAT-003
  - FEAT-004
  - FEAT-005
  - FEAT-006
  - FEAT-007
  - DOC-CONFLICTS-001
---

# `docs/contracts/README.md` — Interface Contracts Catalog

This directory contains machine-readable interface contracts extracted from verifiable repository implementation code.

> **Contract Provenance Statement (Phase 6 Requirement)**:
> Prior to this bootstrap, the repository defined TypeScript interfaces in `packages/shared/src/types/index.ts` and `apps/web/src/types/database.ts`, and enforced route method/delegation signatures via `apps/extension/tests/src-architecture.test.cjs`, but did not include standalone OpenAPI or JSON Schema files.
> Therefore, the formal contracts in this directory are classified as **Representations Extracted from Verified Code (`evidence_level: observed`, `status: draft`)**. Any future modifications to endpoints, extension messages, or preference keys must update both the TypeScript implementation and these contract files atomically.

---

## 1. Contract Inventory

| Contract File | Format | Provenance | Canonical Code Source |
| :--- | :--- | :--- | :--- |
| [`openapi.yaml`](openapi.yaml) | OpenAPI 3.1.0 | Extracted from verified route handlers & feature servers | `apps/web/src/app/api/**/route.ts`, `apps/web/src/features/**/server.ts` |
| [`extension-messages.schema.json`](extension-messages.schema.json) | JSON Schema (Draft 2020-12) | Extracted from background router & content script listeners | `apps/extension/src/background/index.ts`, `apps/extension/src/features/*/background.ts`, `apps/extension/src/content/*.ts` |
| [`preferences.schema.json`](preferences.schema.json) | JSON Schema (Draft 2020-12) | Extracted from shared validator | `packages/shared/src/preferences/index.ts` (`sanitizePreferenceSettings`) |

---

## 2. Next.js HTTP API Endpoint Summary (`openapi.yaml`)

All 12 routes run on the Node.js runtime (`export const runtime = "nodejs"`). Rate limits below use a shared sliding window when Redis is configured; otherwise they use independent fixed windows per IP, endpoint and server instance. Local counters reset on restart or eviction and are not shared across instances:

| Method & Path | Handler Function | Auth | Rate Limit | Validation & Behavior Summary |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/auth/session` | `handleSessionRequest` (`features/auth/server.ts`) | Public (`sign-in`, `sign-up`) / Token (`refresh`, `sign-out`) | 30 / min / IP | Email `1..254` with `@`, password `6..256`, token `1..4096`. Returns `{ session }`, `{ confirmationRequired: true }`, or `{ ok: true }`. |
| `POST /api/translate` | `handleTranslationRequest` (`features/translation/server.ts`) | Optional Bearer (required to use server `SILICONFLOW_API_KEY`) | 120 / min / IP | `text` (`1..2000` NFC chars), `sourceLanguage` & `targetLanguage` (11 ISO codes), optional `engine`, `context` (`<= 500`), `apiKey`, `model`, `compare`. Returns `{ translation, engine, fallback, alternatives?, comparisons?, analysis }`. |
| `POST /api/dictionary` | `handleDictionaryLookupRequest` (`features/dictionary/server.ts`) | Public | 120 / min / IP | `word` (`1..100` chars matching `/^\p{L}[\p{L}\p{M}'’\-]*$/u`). Queries Free Dictionary API across `deriveLemmaCandidates(word)`, rewrites audio URLs to `/api/dictionary/audio`, and returns `{ entry }`. |
| `GET /api/dictionary/audio` | `handleDictionaryAudioRequest` (`features/dictionary/server.ts`) | Public | 120 / min / IP | Query `?url=<https_url>` on `api.dictionaryapi.dev` or `ssl.gstatic.com`; one redirect may be followed after the same validation. Only audio bodies up to 5 MiB are returned, with attachment and nosniff headers. |
| `GET /api/words` | `handleListWordsRequest` (`features/vocabulary/server.ts`) | Bearer JWT | None | Supports `?view=terms`, `?view=matches&term=...`, or offset/cursor pagination (500 items/page) with optional `deck`, `q`, and `status` filters. Returns `{ words: SavedWord[], nextOffset, nextCursor }`, `{ words }`, or `{ ids }`. |
| `POST /api/words` | `handleSaveWordsRequest` (`features/vocabulary/server.ts`) | Bearer JWT | None | Single word object or `{ words: [...] }` (`1..500` items). Chunks `ensure_lexemes` at 250 items, then calls `upsert_user_vocabs`. Returns `{ saved: number }`. |
| `DELETE /api/words` | `handleDeleteWordByNameRequest` (`features/vocabulary/server.ts`) | Bearer JWT | None | Body `{ word: string (1..100), targetLanguage?: string }`. Deletes matching `normalized_word` for `user_id`. Returns `{ ok: true }`. |
| `PATCH /api/words/{id}` | `handleMoveWordRequest` (`features/vocabulary/server.ts`) | Bearer JWT | None | Path `id` (UUID). Partial update of `deck` (`1..60`), `context` (`<= 2000`), `translation` (`<= 500`), `phonetic` (`<= 120`), `targetLanguage`, `sourceLanguage`, `lemma`, `partOfSpeech`. Preserves SRS columns. Returns `{ ok: true, word: SavedWord }`. |
| `DELETE /api/words/{id}` | `handleDeleteWordRequest` (`features/vocabulary/server.ts`) | Bearer JWT | None | Path `id` (UUID). Deletes row scoped to `user_id`. Returns `{ ok: true }`. |
| `GET /api/decks` | `handleListDecksRequest` (`features/learning-center/decks-server.ts`) | Bearer JWT | None | Lists user decks ordered by `created_at ASC` with word counts: `{ decks: [{ name, wordCount }] }`. |
| `POST /api/decks` | `handleCreateDeckRequest` (`features/learning-center/decks-server.ts`) | Bearer JWT | None | Body `{ name: string (1..60) }`. Calls `create_deck` RPC (max 500 decks). Returns `201 { deck: { name, wordCount: 0 } }`. |
| `PATCH /api/decks` | `handleRenameDeckRequest` (`features/learning-center/decks-server.ts`) | Bearer JWT | None | Body `{ oldName, newName }` (`1..60`, `oldName != 'My words'`). Calls `rename_deck` RPC. Returns `{ deck: { name } }`. |
| `DELETE /api/decks` | `handleDeleteDeckRequest` (`features/learning-center/decks-server.ts`) | Bearer JWT | None | Body `{ name }` (`1..60`, `name != 'My words'`). Calls `delete_deck` RPC (moves words to `"My words"`). Returns `{ result: { movedWords } }`. |
| `GET /api/sentences` | `handleListSentencesRequest` (`features/learning-center/sentences-server.ts`) | Bearer JWT | None | Supports `?offset=<int>` or `?cursor=<saved_at_iso>|<uuid>` (500 items/page). Returns `{ sentences: SavedSentence[], nextOffset, nextCursor }`. |
| `POST /api/sentences` | `handleSaveSentenceRequest` (`features/learning-center/sentences-server.ts`) | Bearer JWT | None | Body `{ sourceText (1..2000), translatedText (<= 2000), sourceLanguage, targetLanguage, sourceUrl (<= 2048), timestampMs (0..864000000 | null), clientMutationId (UUID) }`. Returns `{ sentence, replayed? }`. |
| `DELETE /api/sentences/{id}` | `handleDeleteSentenceRequest` (`features/learning-center/sentences-server.ts`) | Bearer JWT | None | Path `id` (UUID). Returns `{ ok: true }` or `404 { error: "Sentence not found" }`. |
| `POST /api/reviews` | `handleReviewRequest` (`features/learning-center/reviews-server.ts`) | Bearer JWT | None | Body `{ wordId (UUID), grade ("again"\|"hard"\|"good"\|"easy"), clientMutationId (UUID) }`. Calls `review_vocab` RPC. Returns `{ review }`. |
| `GET /api/reviews` | `handleListReviewsRequest` (`features/learning-center/reviews-server.ts`) | Bearer JWT | None | Optional `limit` (1–100, default 30) and `deck`. Returns `{ reviews }` newest first, scoped to the account and the word's current Deck. |
| `GET /api/learning/overview` | `handleLearningOverviewRequest` (`features/learning-center/overview-server.ts`) | Bearer JWT | None | Calls `learning_overview` RPC. Returns `{ overview: { wordCount, sentenceCount, deckCount, dueCount, newCount, masteredCount, reviewsLast7Days, activity } }`. |
| `GET /api/preferences` | `handleGetPreferencesRequest` (`features/preferences/server.ts`) | Bearer JWT | None | Returns `{ settings, updatedAt }` with legacy `book`/`desk` keys normalized. |
| `PATCH /api/preferences` | `handlePatchPreferencesRequest` (`features/preferences/server.ts`) | Bearer JWT | None | Sanitizes body via `sanitizePreferenceSettings`, merges with existing `settings`, upserts, and returns `{ settings, updatedAt }`. |

---

## 3. Chrome Runtime Message Contract Summary (`extension-messages.schema.json`)

### 3.1 Content Script / UI → Background Service Worker (`chrome.runtime.sendMessage`)
| Message `type` | Allowed Senders | Handler | Payload & Response |
| :--- | :--- | :--- | :--- |
| `open-caption-word` | `https://www.youtube.com/*` tab | `background/index.ts` | `{ word, context, rect }` → forwards `open-word-card` to `sender.tab.id`. |
| `get-highlight-words` | `http(s)` tab | `highlightVocabulary` | `{}` → `{ words: string[] }`. |
| `translate-selection` | `http(s)` tab | `translation.translateSelection` | `{ text (1..2000), context?, sourceLanguage, language, engine?, apiKey?, model?, compare? }` → `{ translation, engine, fallback, alternatives, comparisons, analysis, phonetic, pronunciations, definitions, lemma, synonyms, dictionaryUnavailable }`. |
| `lookup-word` | Popup / Side Panel / `http(s)` tab | `translation.lookupWord` | `{ word (1..100), sourceLanguage, language, engine? }` → `{ translation, engine, alternatives, phonetic, pronunciations, definitions, lemma, synonyms, dictionaryUnavailable }`. |
| `translate-caption` | `https://www.youtube.com/*` tab | `translation.translateCaption` | `{ source (1..2000), sourceLanguage, language, engine? }` → `{ translation, engine }` (5m cache). |
| `record-word-lookup` | `http(s)` tab | `recordWordLookup` | `{ word }` → `{ count: number }`. |
| `get-word-lookup-count` | `http(s)` tab | `getWordLookupCount` | `{ word }` → `{ count: number }`. |
| `save-caption-sentence` | `https://www.youtube.com/watch*` tab | `saveCaptionSentence` | `{ sourceText, translatedText, sourceLanguage, targetLanguage, timestampMs }` → `{ saved: true, pending: boolean }`. |
| `save-selection-sentence` | `http(s)` tab | `saveSelectionSentence` | `{ sourceText, translatedText, sourceLanguage, targetLanguage }` → `{ saved: true, pending: boolean }`. |
| `sync-pending-sentences` | `http(s)` tab | `syncPendingSentences` | `{}` → `{ synced: number }`. |
| `save-word` | Popup / Side Panel / `http(s)` tab | `handleVocabulary` | `{ item: SavedWord }` → `{ saved: true, pending?: true }`. |
| `review-word` | Popup / Side Panel / `http(s)` tab | `handleVocabulary` | `{ id?, word, grade }` → `{ ok: true, srs: SrsRecord, pending?: true }`. |
| `delete-word` | Popup / Side Panel / `http(s)` tab | `handleVocabulary` | `{ word, id?, revision?, wordIdentity?, queueMutationId?, queuedSavedAt?, operationId? }` → `{ ok: true, pending: boolean }`. A remote ID requires its captured revision; a local deletion requires lexical identity and only removes the captured queue version. |
| `open-caption-studio` | Top-level YouTube watch tab | `handleStudioBridge` | `{ transfer: { videoId, language, positionMs, cues, truncated } }` → opens a Studio tab; cues are observed DOM captions only. |
| `read-studio-caption-transfer`, `ack-studio-caption-transfer` | Assigned top-level Studio tab on the configured origin | `handleStudioBridge` | `{ id, userId }` → `{ transfer, expiresAt }` or `{ ok: true }`; owner and target tab must match. The expiry is an epoch-millisecond timestamp 15 minutes after creation, checked again when Studio applies a pending transfer. |
| `list-save-decks`, `select-save-deck` | Popup / Side Panel / top-level `http(s)` tab | `handleSaveDecks` | List combines owner-scoped pending word decks with remote names or cached preferences; anonymous mode includes locally configured empty decks. Select accepts `{ deck }` and queues preference sync for that owner. |
| `list-rejected-sync`, `retry-rejected-sync`, `clear-rejected-sync` | Popup / Side Panel only | `handleRejectedSync` | List is scoped to the current owner; retry accepts `{ id, patch }` with editable source, language and lexical fields as applicable; clear accepts `{ id }` or `{ ids }`. |
| `list-word-deletion-candidates` | Popup / Side Panel / top-level `http(s)` tab | `handleUndoDeletion` | `{ word, targetLanguage? }` → `{ ownerId, complete, items }`; each item identifies a saved lexeme, includes its `deck`, and carries its revision or local mutation identifier where available. `complete: false` means the authenticated form index could not be checked. |
| `stage-word-deletion`, `cancel-word-deletion`, `list-pending-undo` | Popup / Side Panel / top-level `http(s)` tab | `handleUndoDeletion` | Stage accepts the selected candidate's `{ word, id?, targetLanguage?, sourceLanguage?, lemma?, partOfSpeech?, revision?, savedAt?, queueMutationId?, expectedOwnerId? }`. The UI supplies the owner captured when listing candidates (including `null` for a local owner), preventing a stale choice from crossing an account change. Cancel accepts `{ operationId }`; list returns `{ items, notices }`, scoped to the current owner. |
| `dismiss-undo-notice` | Popup / Side Panel / top-level `http(s)` tab | `handleUndoDeletion` | `{ id }` dismisses a deletion notice belonging to the current owner. |
| `sync-preferences` | Popup / Side Panel (`http(s)` tab allowed inside handler after popup gate) | `syncPreferences` | `{ patch?: Record<string, unknown> }` → `{ settings, updatedAt }`. |
| `auth-state` | Popup / Side Panel only | `auth.handle` | `{}` → `{ email: string \| null, localWordCount: number }`. |
| `resolve-local-words` | Popup / Side Panel only | `auth.handle` | `{ choice: "import" \| "keep" }` → retains ownerless words locally or assigns them to the signed-in account. |
| `bridge-status`, `bridge-adopt-session`, `bridge-get-session`, `bridge-sign-out`, `bridge-resolve-local-words`, `bridge-sync-preferences` | Top-level content script on the configured Lingora origin | `auth.handleBridge` | Versioned page bridge. Status exposes account metadata only; session-bearing operations are restricted to the configured origin and matched account. `bridge-sign-out` and its `bridge-auth-changed` event can include a non-secret `sessionId` so delayed requests or events cannot sign out a newer login. An explicit same-account Web recovery can replace the Extension session after the new token is verified. |
| `sign-in` / `sign-up` | Popup / Side Panel only | `auth.handle` | `{ email, password }` → `{ email: string \| null, confirmationRequired: boolean }`. |
| `sign-out` | Popup / Side Panel only | `auth.handle` | `{}` → `{ ok: true }`. |
| `list-words` | Popup / Side Panel only | `handleVocabulary` | `{}` → `{ ownerId: string \| null, words: SavedWord[], online: boolean, decks?: string[], rejectedCount?: number, authExpired?: boolean, error?: string }`. |
| `create-deck` | Popup / Side Panel only | `handleVocabulary` | `{ deck: string, expectedOwnerId?: string \| null }` → `{ ok: true, pending?: true }`. |
| `rename-deck` | Popup / Side Panel only | `handleVocabulary` | `{ deck: string, newName: string }` → `{ ok: true }`. |
| `delete-deck` | Popup / Side Panel only | `handleVocabulary` | `{ deck: string }` → `{ ok: true }`. |
| `update-word` | Popup / Side Panel only | `handleVocabulary` | `{ id?, word, context, translation, sourceLanguage?, targetLanguage?, lemma?, partOfSpeech?, queueMutationId?, expectedOwnerId? }` → `{ ok: true, pending?: true }`. An offline edit must identify exactly one owner-scoped queued word; ambiguous matches are rejected. |
| `move-word` | Popup / Side Panel / top-level `http(s)` tab | `handleVocabulary` | `{ id?, word, deck, sourceLanguage?, targetLanguage?, lemma?, partOfSpeech?, queueMutationId?, expectedOwnerId? }` → `{ ok: true }`. A caller can supply the owner captured when listing words; an owner mismatch is rejected. For local or queued entries without an ID, the supplied identity must resolve to exactly one entry. |

#### Undo and save reconciliation storage

- `chrome.storage.local.pendingWordSaveClaims` holds `{ ownerId, identity }` markers written before a queued word POST. A marker survives worker termination and is cleared after the corresponding queue version, including any newer queued version of that identity, is confirmed. A definitive first-attempt HTTP 400 also clears it; an earlier uncertain request keeps it guarded. While a marker remains, staging deletion of that identity is refused; reconnect and retry sync first. Repair and retry a rejected item with its original identity to reconcile an earlier uncertain request.
- `chrome.storage.local.undoDeletionNotices` holds up to 100 `{ id, ownerId, word, message }` notices when a conditional deletion conflicts or a legacy deletion lacks the revision needed to verify it. `list-pending-undo` returns only the current owner's notices, and `dismiss-undo-notice` removes only that owner's matching notice. These records contain no authentication tokens.

### 3.2 Background / Side Panel → Tab Content Script (`chrome.tabs.sendMessage`)
| Message `type` | Sender | Receiver (`src/content/web.ts`) | Payload & Response |
| :--- | :--- | :--- | :--- |
| `refresh-highlights` | Background (`broadcastHighlights`) | `web.ts` | `{ words: string[] }` → updates `terms` and re-runs `refreshHighlights()`. |
| `open-word-card` | Background (relayed from `open-caption-word`) | `web.ts` | `{ word, context, rect }` → opens Word Card bubble and returns `{ ok: true }`. |
| `get-page-vocabulary` | Side Panel (`refreshPageWords`) | `web.ts` | `{}` → returns `{ words: string[] }` (saved terms found in `document.body.innerText`). |
| `bridge-auth-changed` | Background | `auth-bridge.ts` | `{ action: "signed-out", userId }` → informs linked Web pages without sending tokens. |

---

## 4. Documented Contract Discrepancies

1. **Extension `sync-preferences` Sender Gate (`apps/extension/src/features/vocabulary/background.ts:424 vs 428`)**:
   - Line 424 checks `if (!popup && message.type !== "delete-word") throw new Error("Popup only");` **before** line 428 checks `if (message.type === "sync-preferences")`. However, `apps/extension/src/content/web.ts:751` and `799` send `{ type: "sync-preferences", patch: { pronunciationAccent } }` and `{ type: "sync-preferences", patch: { knownWords: next } }` from the web content script after writing to `chrome.storage.sync`. Because of line 424, those background sync triggers from `web.ts` return `"Popup only"` (though `chrome.storage.sync.set` still succeeds locally and syncs to the server the next time the Popup or Side Panel opens and calls `list-words` / `syncPreferences`).
2. **Selection Length (`CONFLICT-002`)**: Resolved: `translate-selection`, `/api/translate`, and `save-selection-sentence` accept up to 2,000 characters.
