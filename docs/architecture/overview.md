---
id: DOC-ARCH-001
title: VocaMori System Architecture, Module Boundaries & Data Flows
type: architecture
status: draft
owner: architecture-governance
version: 1.0.2
last_reviewed: 2027-01-02
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - DOC-ARCH-002
  - ADR-001
  - ADR-003
  - ADR-004
  - ADR-005
  - ADR-006
  - ADR-007
  - ADR-011
---

# `docs/architecture/overview.md` — System Architecture Overview

This document describes the architecture observed in the `vocamori-workspace` repository (`package.json`, `bun.lock`, `tsconfig.base.json`, `apps/*`, `packages/*`, and `supabase/`).

---

## 1. High-Level System Topology (`Observed`)

VocaMori is a **Bun monorepo** (`bun@1.4.5`) comprising two runtime applications (`apps/web`, `apps/ext`), five internal workspace packages (`packages/shared`, `packages/ui`, `packages/learning-ui`, `packages/dictionary`, `packages/grammar`), and a Supabase PostgreSQL 17 backend (`supabase/`).

```mermaid
graph TD
  subgraph "Browser Client Surfaces"
    WEB_UI["apps/web (Client)<br/>Landing (/), Dashboard (/home),<br/>Learning (/learning), Vocab (/learning/vocab),<br/>YouTube Studio (/learning/youtube/[id])"]
    EXT_CS_YT["apps/ext Content Script<br/>youtube.content.ts -> src/content/youtube/index.ts<br/>(Shadow DOM HUD & Drawer on youtube.com)"]
    EXT_CS_WEB["apps/ext Content Script<br/>web.content.ts -> src/content/web/index.ts<br/>(Shadow DOM Bubble, Hover Card & Highlights)"]
    EXT_UI["apps/ext UI Surfaces<br/>Popup (popup.html) &<br/>Side Panel (vocabulary.html)"]
  end

  subgraph "Extension Background Layer"
    EXT_BG["apps/ext Service Worker<br/>entrypoints/background.ts -> src/background/index.ts<br/>Features: auth, vocabulary, translation, dictionary, preferences, learning-center"]
    CHROME_STORE[("chrome.storage.local &<br/>chrome.storage.sync")]
  end

  subgraph "Next.js 15 Server Layer (apps/web)"
    NEXT_API["App Router Route Handlers (/api/**)<br/>runtime = 'nodejs'<br/>auth/session, words, decks, sentences, reviews,<br/>preferences, learning/overview, translate, dictionary"]
    RATE_LIMIT["Rate Limiter (in-memory or shared)<br/>apps/web/src/lib/rate-limit.ts"]
    DICTIONARY["@vocamori/dictionary<br/>Bilingual lookup, text analysis and IPA"]
    SUPA_CLIENT["Request-Scoped Supabase Verifier<br/>apps/web/src/lib/supabase/server.ts<br/>(authClient & userClient)"]
  end

  subgraph "Shared Workspace Packages"
    PKG_SHARED["@vocamori/shared<br/>Pure TS Domain Library (Zero Deps)"]
    PKG_UI["@vocamori/ui<br/>CSS Tokens, Brand SVGs & React 19 Primitives"]
    PKG_LEARNING_UI["@vocamori/learning-ui<br/>Deck save, lookup, Undo and review grades"]
  end

  subgraph "Data & External Integrations"
    SUPABASE_DB[("Supabase Auth & PostgreSQL 17<br/>RLS + Security Definer RPCs<br/>OntoLex-Lemon + User Tables")]
    OPTIONAL_REDIS[("Upstash Redis<br/>optional shared rate limits")]
    EXT_PROVIDERS["External Translation & Dictionary APIs<br/>Google GTX, SiliconFlow AI, MyMemory,<br/>Lingva/Plausibility, MS Edge Fallback,<br/>Free Dictionary API (api.dictionaryapi.dev)"]
  end

  EXT_CS_YT <-->|"chrome.runtime.sendMessage"| EXT_BG
  EXT_CS_WEB <-->|"chrome.runtime.sendMessage"| EXT_BG
  EXT_UI <-->|"chrome.runtime.sendMessage"| EXT_BG
  EXT_BG <--> CHROME_STORE
  EXT_BG -->|"HTTPS Fetch (__VOCAMORI_API_ORIGIN__)"| NEXT_API
  EXT_BG -.->|"Direct Fallback on Network TypeError"| EXT_PROVIDERS
  WEB_UI -->|"Fetch (/api/** + Bearer JWT)"| NEXT_API
  NEXT_API --> DICTIONARY
  DICTIONARY -.-> PKG_SHARED
  NEXT_API --> RATE_LIMIT
  RATE_LIMIT -.->|"when configured"| OPTIONAL_REDIS
  NEXT_API --> SUPA_CLIENT
  SUPA_CLIENT -->|"Publishable Key + User Bearer JWT"| SUPABASE_DB
  NEXT_API -->|"Server-side provider requests"| EXT_PROVIDERS

  WEB_UI -.-> PKG_SHARED
  WEB_UI -.-> PKG_UI
  NEXT_API -.-> PKG_SHARED
  EXT_BG -.-> PKG_SHARED
  EXT_CS_YT -.-> PKG_SHARED
  EXT_CS_WEB -.-> PKG_SHARED
  EXT_CS_WEB -.-> PKG_UI
  EXT_UI -.-> PKG_SHARED
  EXT_UI -.-> PKG_UI
  EXT_UI -.-> PKG_LEARNING_UI
  EXT_CS_WEB -.-> PKG_LEARNING_UI
  WEB_UI -.-> PKG_LEARNING_UI
  PKG_LEARNING_UI -.-> PKG_SHARED
  PKG_LEARNING_UI -.-> PKG_UI
```

---

## 2. Monorepo Module Boundaries & Responsibilities (`Observed`)

Enforced by `apps/ext/tests/workspace-boundaries.test.ts` and `apps/ext/tests/src-architecture.test.ts` (see [`ADR-001`](decisions/ADR-001-workspace-boundaries.md)):

| Workspace Package       | Path                    | Responsibility                                                                                                                                                                                                                                                            | Allowed Workspace Imports                                                                                                                                                | Prohibited Imports                                                                                      |
| :---------------------- | :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------ |
| `@vocamori/shared`      | `packages/shared/`      | Pure TypeScript domain models, constants, Unicode/cursor utilities, deck migration, English/CJK linguistics, Shadowing/Dictation token alignment, SM-2 SRS calculations, and preference validation.                                                                       | None (internal relative imports only)                                                                                                                                    | Any external npm runtime dependency, `chrome`, `next`, `react`, `react-dom`, DOM globals, `@vocamori/*` |
| `@vocamori/ui`          | `packages/ui/`          | CSS design tokens (`tokens.css`), component styles (`components.css` with `.lg-*` prefix), SVG brand assets (`Logo`), UI hooks, and React 19 primitives.                                                                                                                  | `react`, `react-dom` (peer dependencies)                                                                                                                                 | `@vocamori/web`, `@vocamori/extension`, `@vocamori/shared`, external CSS-in-JS                          |
| `@vocamori/learning-ui` | `packages/learning-ui/` | Product React presentation for lookup, Deck selection, Undo and review grading.                                                                                                                                                                                           | `@vocamori/shared`, `@vocamori/ui`, `react` (peer)                                                                                                                       | Application code, browser transport and persistence                                                     |
| `@vocamori/dictionary`  | `packages/dictionary/`  | Server-only bilingual resolution, SQLite snapshot reading, lightweight text-analysis helpers, and US IPA fallback.                                                                                                                                                        | `@vocamori/shared`                                                                                                                                                       | Application code and browser runtimes                                                                   |
| `@vocamori/grammar`     | `packages/grammar/`     | Offline English grammar experiment and local Passage Card preview. No production consumers.                                                                                                                                                                               | Detector uses only local TypeScript and JSON. Evaluation scripts compare against dictionary analysis.                                                                    | Application code and external runtime dependencies                                                      |
| `@vocamori/web`         | `apps/web/`             | Next.js 15 App Router web frontend (`/`, `/home`, `/learning`, `/learning/vocab`, `/learning/youtube`, `/learning/youtube/[id]`) and Node.js backend API routes (`/api/**`).                                                                                              | `@vocamori/shared`, `@vocamori/ui`, `@vocamori/learning-ui`, `@vocamori/dictionary` (server only), `@supabase/supabase-js`, `lucide-react`, `next`, `react`, `react-dom` | `@vocamori/extension`                                                                                   |
| `@vocamori/extension`   | `apps/ext/`             | WXT Chrome Manifest V3 extension: thin `entrypoints/`, background service worker (`src/background/`), feature services (`src/features/`), Chrome storage/messaging/API adapters (`src/platform/`), content scripts (`src/content/`), and Popup/Side Panel UI (`src/ui/`). | `@vocamori/shared`, `@vocamori/ui`, `@vocamori/learning-ui`, `react`, `react-dom`, `wxt`                                                                                 | `@vocamori/web`, `@vocamori/dictionary`, raw `.js` files in `src/`                                      |

---

### Implementation conventions

- [TypeScript configuration](../../tsconfig.base.json) defines strict mode, compilation targets, module resolution and workspace aliases. Use `.ts` for modules and tools, `.tsx` for JSX and `.d.ts` for declarations. Await dynamic route parameters in Next.js handlers.
- Keep shared domain logic pure. For deterministic tests, pass in time or randomness as in the [study queue](../../packages/shared/src/srs/index.ts). Use [shared utilities](../../packages/shared/src/utils/index.ts) to guard unknown records (`isRecord`), extract error messages (`errorMessage`) and trim and normalize input to NFC (`normalizeText`). Enforce the same normalization at the database boundary.
- Both apps consume [shared tokens and primitives](../../packages/ui/README.md). Use semantic variables wherever available and the `.lg-` prefix for shared component styles. Forward refs where callers manage focus. Preserve semantic roles, state attributes, Escape dismissal and visible focus indicators.
- Bundle Extension Lucide icons through the [UI icon module](../../apps/ext/src/ui/icons.ts). Preserve the [overlay and Side Panel DOM constraints](../../AGENTS.md#implementation-constraints) when changing markup. The [architecture tests](../../apps/ext/tests/src-architecture.test.ts) and [layout tests](../../apps/ext/tests/sidepanel-layout.test.ts) cover source structure and panel markup.

## 3. Component & Layer Breakdown

### 3.1 `apps/web` (Next.js 15 Application)

- **App Router Pages (`apps/web/src/app/`)**:
  - `layout.tsx`: Loads `@vocamori/ui/tokens.css`, global styles, theme initialization script (`lingora-theme` in `localStorage`), and wraps the app in `<LearningCenterProvider>` and the durable deletion coordinator.
  - `page.tsx`: Public landing page with interactive caption/word-shelf preview (`lingora-demo-saved-words` in `localStorage`), extension download link (`/vocamori-extension.zip`), and authentication modal. `/settings` lets signed-in users configure language, translation engines, SiliconFlow model and local appearance.
  - `home/page.tsx`: Authenticated dashboard calling `GET /api/learning/overview`.
  - `learning/page.tsx`: Hub to choose between YouTube Studio and Vocabulary Review.
  - `learning/vocab/page.tsx`: Renders `<RecallDeckWorkspace />` (Deck Library, Deck Detail, Study Session, and Saved Sentences tab).
  - `learning/youtube/page.tsx` & `learning/youtube/[id]/page.ts`: Video catalog and interactive YouTube Studio with `<YouTubePlayer />`, transcript editor/importer, word lookup portal, and Watch/Shadowing/Dictation controls.
- **API Route Layer (`apps/web/src/app/api/**/route.ts`)**:
  - All route files export `const runtime = "nodejs"`, invoke `rateLimitResponse` where configured by the [HTTP contract](../contracts/README.md), and delegate directly to `apps/web/src/features/**/server.ts`.
- **Feature Server Modules (`apps/web/src/features/**/server.ts`)**:
  - `auth/server.ts`: `handleSessionRequest` (`sign-in`, `sign-up`, `refresh`, `sign-out`).
  - `vocabulary/server.ts`: `handleListWordsRequest` (`?view=terms`, `?offset=`, `?cursor=`), `handleSaveWordsRequest` (batches `ensure_lexemes` in chunks of 250, then calls `upsert_user_vocabs`), `handleMoveWordRequest`, `handleDeleteWordRequest`, `handleDeleteWordByNameRequest`.
  - `vocabulary/decks-server.ts`: `handleListDecksRequest`, `handleCreateDeckRequest`, `handleRenameDeckRequest`, `handleDeleteDeckRequest`.
  - `vocabulary/sentences-server.ts`: `handleListSentencesRequest`, `handleSaveSentenceRequest`, `handleDeleteSentenceRequest`.
  - `learning-center/reviews-server.ts`: `handleReviewRequest` (`review_vocab` RPC).
  - `learning-center/overview-server.ts`: `handleLearningOverviewRequest` (`learning_overview` RPC).
  - `preferences/server.ts`: `handleGetPreferencesRequest`, `handlePatchPreferencesRequest`.
  - `translation/server.ts`: `handleTranslationRequest` (5 providers, fallback chain, `compare` mode, `analyzeSourceText`).
  - `dictionary/server.ts` handles legacy English definitions, bilingual lookup and the HTTPS audio proxy. The [VocaMori Dictionary package](../../packages/dictionary/) resolves eligible English ↔ Vietnamese requests from a gated SQLite snapshot when enabled, or delegates directly to translation providers with US IPA fallback when unpinned. The [bilingual handler](../../apps/web/src/features/dictionary/hybrid.ts) supplies provider fallback and deadlines. The [opt-in probe](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#sqlite-probe) retains its fixture mode. [ADR-011](decisions/ADR-011-read-only-bilingual-dictionary.md) describes the snapshot source pin and rollback; `dictionary-v2.0.0` is pinned for local/Preview with `productionEnabled: false`.

### 3.2 `apps/ext` (Chrome Manifest V3 Extension)

- **Entrypoints (`apps/ext/entrypoints/`)**:
  - `background.ts` → `startBackground()` (`src/background/index.ts`).
  - `web.content.ts` (matches `http://*/*`, `https://*/*`, `document_idle`) → `startWebContent()` (`src/content/web/index.ts`).
  - `youtube.content.ts` (matches `https://www.youtube.com/*`, `document_idle`) → `startYoutubeContent()` (`src/content/youtube/index.ts`), which activates the overlay only on valid watch pages with a detected main player. The [player controls](../../apps/ext/src/content/youtube/player-controls.ts) attach one button to the YouTube bar and keep the menu inside the overlay Shadow DOM. The lesson moves between that overlay and a separate Shadow DOM in the same watch tree (`#secondary` or `#below`). The Extension uses the main player's live CC or, when matching CC is unavailable, the visible transcript for the matching watch video under [ADR-005](decisions/ADR-005-user-supplied-youtube-captions.md). The timeline stays in memory and only encountered lines enter translation or history. The practice playback controller uses observed caption boundaries and the main video clock to pause and advance. Shadowing requests microphone access on the YouTube origin only on a learner action. Recordings stay in memory and require no additional Extension permissions or server.
  - `popup/main.tsx` → renders `<PopupMarkup />` and runs `mountPopup()` (`src/ui/popup/controller.ts`).
  - `vocabulary.sidepanel/main.tsx` → renders `<VocabularyMarkup />` and runs `mountVocabulary()` (`src/ui/sidepanel/controller.ts`).
- Popup and Side Panel views, styles and controllers live under `src/ui/popup/` and `src/ui/sidepanel/`. React owns the lookup result, library filter controls, [practice card](../../apps/ext/src/ui/sidepanel/PracticeCard.tsx) and [session summary](../../apps/ext/src/ui/sidepanel/practice.tsx). Controllers supply state and actions and manage the remaining surface DOM. `render-ui-markup.ts` renders the React shells for fixture tests.
- `src/platform/{messaging,storage,api}/` contains Chrome transport, storage access and HTTP transport. Auth owns token refresh and the trusted bridge. Vocabulary owns word requests, queues, Decks, sentence capture and deferred deletion. Practice owns the Side Panel queue policy. Highlighting owns the highlight renderer and preview styles.
- Web Studio and Popup use the same Deck/save and lookup presentation. The injected card uses shared Deck and pronunciation rules in its native Shadow DOM. Web and the Extension mount the same Undo notice in their own lifecycle, with IndexedDB and worker persistence respectively. Recall and Side Panel practice use the same review-grade controls.
- **Content Script Isolation**:
  - Both `content/web/index.ts` (`#vocamori-web-tools-root`) and `content/youtube/index.ts` (`#vocamori-extension-root`) attach an open Shadow DOM (`attachShadow({ mode: "open" })`) with `:host { all: initial }` so page styles never leak into extension UI and extension styles (other than `<mark data-vocamori-*>` and `.ytp-caption-window-container` opacity) never break host pages.

---

### Security boundaries

- **Accounts and storage.** [ADR-006](decisions/ADR-006-rls-and-security-definer-rpcs.md) defines JWT verification, publishable-key access, owner-scoped RLS and restricted routines. Check actual grants, search paths, review writes and lexical read access in the [data model](data-model.md) and [migrations](../../supabase/migrations/).
- **Extension messages.** The [worker](../../apps/ext/src/background/index.ts) restricts local storage to `TRUSTED_CONTEXTS` and checks the sender for each operation. Use the [message catalog](../contracts/README.md) for panel, content script, YouTube and bridge permissions. The account bridge requires the configured top-level origin and checks the source window. Status and sign-out notifications carry no tokens.
- **External content.** Render untrusted text with text nodes or `textContent`. The [caption parser](../../apps/web/src/features/learning-center/captions.ts) strips markup during import. The [video parser](../../apps/web/src/features/learning-center/youtube.ts) validates supported hosts and 11-character IDs. [Word](../../apps/web/src/features/vocabulary/server.ts) and [sentence](../../apps/web/src/features/vocabulary/sentences-server.ts) source URLs accept HTTP(S) up to 2,048 characters. [Domain preferences](../../packages/shared/src/preferences/index.ts) reject embedded credentials.
- **Provider access.** The [translation and dictionary spec](../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md) covers access to the server translation key and audio proxy restrictions on hosts, redirects, content type and size. The [Extension audio filter](../../apps/ext/src/features/dictionary/background.ts) accepts HTTPS on the configured API host or the approved dictionary audio hosts.
- **Deployment.** [Non-functional requirements](../product/requirements.md#non-functional-requirements) define request limits, response headers and permitted release contents. See the [runbook](../operations/runbook.md) for proxy trust, environment isolation and report-only controls.

## 4. Key Data Flows (`Observed`)

### 4.1 Authentication & Protected API Request Flow

```mermaid
sequenceDiagram
  autonumber
  participant Client as Web App or Extension Background
  participant API as Next.js Route (/api/*)
  participant SupaLib as lib/supabase/server.ts (userClient)
  participant SupaAuth as Supabase Auth (/auth/v1/user)
  participant SupaDB as PostgreSQL 17 (RLS / RPC)

  Client->>Client: Check session expiry (refresh if expiresAt <= now + 60s)
  Client->>API: HTTP Request + Authorization: Bearer <accessToken>
  API->>SupaLib: userClient(request)
  SupaLib->>SupaAuth: verifier.auth.getUser(token)
  alt Invalid or Expired Token
    SupaAuth-->>SupaLib: error
    SupaLib-->>API: null
    API-->>Client: 401 { error: "Sign in required" }
  else Valid User
    SupaAuth-->>SupaLib: data.user (userId)
    SupaLib-->>API: { database (with Bearer header), userId }
    API->>SupaDB: Table query (RLS: auth.uid() = user_id) or RPC
    SupaDB-->>API: Scoped rows / JSONB result
    API-->>Client: 200 / 201 JSON response
  end
```

### 4.2 Extension Offline-First Save & Synchronization Flow

```mermaid
sequenceDiagram
  autonumber
  participant CS as Content Script / Side Panel
  participant BG as Extension Background (vocabulary/background.ts)
  participant Local as chrome.storage.local
  participant API as Next.js API (/api/words, /api/reviews, /api/sentences)

  CS->>BG: chrome.runtime.sendMessage({ type: "save-word", item })
  BG->>Local: Read session
  alt Signed In & Online
    BG->>BG: syncPending() (flush prior queued saves/edits/deletes/reviews)
    BG->>API: POST /api/words
    API-->>BG: 200 { saved: 1 }
    BG->>Local: Update wordCache & broadcastHighlights()
    BG-->>CS: { saved: true }
  else Offline or Unauthenticated
    BG->>Local: Queue in savedWords (tagged with ownerId or null)
    BG->>BG: broadcastHighlights()
    BG-->>CS: { saved: true, pending: true }
  end
```

---

## 5. Build, Packaging & Deployment Topology (`Observed`)

1. **Extension Build (`bun run build:ext`)**:
   - Runs `wxt build -b chrome --mv3` inside `apps/ext`.
   - Injects `__VOCAMORI_API_ORIGIN__` (`process.env.EXTENSION_API_ORIGIN`, `https://${process.env.VERCEL_URL}`, or `http://localhost:3000`) via Vite `define` and into `manifest.json` `host_permissions` (`apps/ext/wxt.config.ts`).
2. **Extension Packaging (`bun run package:ext`)**:
   - Delegates to the `package` script in `apps/ext`, which runs its WXT `build` script before `bun scripts/package-extension.ts`.
   - Validates `apps/ext/.output/chrome-mv3/manifest.json`, required runtime assets, API origin consistency and absence of server dictionary data, nested archives, credentials and source maps, then writes `artifacts/vocamori-extension.zip`.
3. **Web Prebuild & Vercel Deployment (`bun run build:web`)**:
   - `apps/web/package.json` defines `"prebuild": "bun scripts/package-web-extension.ts && bun run prepare:dictionary"`.
   - The [origin selector](../../scripts/extension-origin.ts) isolates Preview ZIPs from Production. See the [branch mapping](../operations/runbook.md#4-packaging--production-deployment-vercel--supabase). The Web `prebuild` writes `artifacts/vocamori-extension.zip`. Next.js reads that archive at build time to serve the landing page download at `/vocamori-extension.zip`.
   - Release packaging rejects non-HTTPS origins in every environment. A separate `--dev` archive supports localhost; Vercel builds still reject it.
   - The Chrome manifest carries a numeric update version and a user-visible product version. Packaging checks both against the Extension package. See [release numbers](../operations/runbook.md#release-numbers).
