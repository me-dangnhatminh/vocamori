---
id: DOC-PROD-001
title: Lingora Product Vision, Capabilities & Scope Boundaries
type: product-vision
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-PROD-002
  - DOC-PROD-003
---

# `docs/product/vision.md` — Product Vision & Scope

## 1. Product Purpose (`Observed`)

**Lingora** (_tagline: "Learn from what you watch" / "Two lines. More meaning."_) is a cross-platform language-learning prototype combining a **Next.js 15 Learning Center web application** (`apps/web`) and a **Chrome Manifest V3 browser extension** (`apps/ext`).

Its core purpose is to turn everyday media consumption—watching YouTube videos with captions and reading HTTP(S) web pages—into contextual language lessons where learners can:

1. View bilingual or multilingual subtitles on YouTube and practice listening/speaking via **Watch**, **Shadowing**, and **Dictation** modes (`apps/web/src/features/learning-center/YouTubeStudio.tsx`, `apps/ext/src/content/youtube/index.ts`).
2. Translate selected phrases or look up individual words in context on any HTTP(S) webpage, complete with English dictionary definitions, US/UK pronunciation audio, lookup frequency counters, and CEFR/grammar analysis (`apps/ext/src/content/web/index.ts`, `apps/web/src/features/translation/server.ts`, `apps/web/src/features/dictionary/server.ts`).
3. Save words and sentences with their surrounding sentence context, source URL, and video timestamp (`apps/web/src/features/vocabulary/server.ts`, `apps/web/src/features/vocabulary/sentences-server.ts`).
4. Organize vocabulary into custom **Decks** and review them using **SM-2 Spaced Repetition** across four study modes: **Flashcard**, **Active Recall** (cloze sentence completion), **Dictation**, and **Quick Quiz** (`apps/web/src/features/learning-center/RecallDeckWorkspace.tsx`, `apps/ext/src/ui/sidepanel/controller.ts`).

> **Note on Market Strategy**: In accordance with Core Principle 1, no commercial pricing tiers, subscription models, or unverified market goals are invented here. While UI badges display `"Free"` or `"Synced"` (`PopupMarkup.tsx:8`, `VocabularyMarkup.tsx:16`), no paid billing system or payment integration exists in the repository.

---

## 2. Intended Users & Roles (`Observed`)

Lingora operates with two runtime actor states:

| Role                                        | Description                                                                     | Capabilities                                                                                                                                                                                                                                                                                                                                                                                         | Storage & Isolation                                                                                                                                                                                                     |
| :------------------------------------------ | :------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Anonymous / Local Learner**               | Visitor on the `/` landing page or Chrome Extension user who has not signed in. | - Try the interactive demo on `/` (`localStorage` key `lingora-demo-saved-words`).<br>- Use Chrome Extension bilingual YouTube captions, web text selection translation, dictionary lookup, and word highlighting.<br>- Save words, sentences, preferences, and SRS reviews locally in `chrome.storage.local` / `chrome.storage.sync`.                                                               | Isolated to local browser profile (`ownerId: null` or `anonymous:<word>`). Cannot access `/home`, `/learning`, `/learning/vocab`, or `/learning/youtube` on Web, and cannot consume the server's `SILICONFLOW_API_KEY`. |
| **Authenticated Learner (`authenticated`)** | User signed in with email and password via Supabase Auth (`/api/auth/session`). | - Full access to Web Learning Center (`/home`, `/learning`, `/learning/vocab`, `/learning/youtube`, `/learning/youtube/[id]`).<br>- Cloud synchronization of saved words, decks, sentences, SRS reviews, and preferences between Extension and Web.<br>- Access to server-configured `SILICONFLOW_API_KEY` when translating with SiliconFlow AI (`apps/web/src/features/translation/server.ts:276`). | Strictly isolated per `auth.uid()` (`user_id` UUID) via PostgreSQL Row-Level Security (RLS) and owner-scoped `security definer` RPCs (`supabase/migrations/*.sql`).                                                     |

> **No Admin/Moderator Role**: There is no administrative UI or privileged application role in the codebase. Shared lexical tables (`languages`, `lexical_sources`, `lexemes`, `forms`, `pronunciations`, `senses`, etc.) are read-only for `authenticated` users and populated only via the controlled `public.ensure_lexemes(jsonb)` function (`supabase/migrations/20261026000000_learning_center.sql:148`).

---

## 3. Main Capabilities (`Observed`)

1. **YouTube Bilingual & Multilingual Subtitle Overlay (`FEAT-005`)**:
   - **Extension (`www.youtube.com` watch pages)**: Reads `.ytp-caption-segment` from the main player's DOM, hides native captions while displaying Lingora captions or dictation masking, and renders an interactive Shadow DOM overlay + HUD supporting 5 display modes (`bilingual`, `multilingual`, `original`, `target`, `blur`), playback speeds (`0.5x`–`1.5x`), auto-pause (`Q`), cue loop (`R`), clickable word lookup, sentence saving, and an in-player Drawer for Shadowing, Dictation, and 30-cue History.
   - **Web Studio (`/learning/youtube/[id]`)**: Embeds the YouTube IFrame API player alongside a resizable 4-tab sidebar (`Subtitles`, `Words`, `Sentences`, `Sources`), supporting curated NASA WebVTT tracks and user-imported SRT/VTT/timestamped transcripts (up to 8 saved tracks per user in `localStorage`).
2. **Contextual Web Selection, Word Lookup & Page Highlighting (`FEAT-006`)**:
   - Highlights saved vocabulary (`mark[data-lingora-highlight]`) across all lemmatized/inflected forms (`GET /api/words?view=terms`) and optionally suggests new 8+ letter English words (`mark[data-lingora-new-word]`).
   - Supports 6 highlight styles (`annotation`, `color`, `opacity`, `underline`, `bold`, `text-color`), custom hex color, and per-domain `blacklist` / `whitelist` rules.
   - Displays a Shadow DOM hover card for highlighted words and a draggable selection card (compact word card for single words, long analysis card for multi-word selections/sentences).
3. **Multi-Engine Translation & English Dictionary (`FEAT-002`)**:
   - Supports 11 languages (`vi`, `en`, `ja`, `ko`, `fr`, `es`, `de`, `zh`, `it`, `pt`, `ru`) and 5 translation engines (`google`, `siliconflow`, `mymemory`, `libretranslate`, `microsoft`) with automatic fallback and optional parallel comparison (`compare: true`).
   - Fetches English dictionary entries from Free Dictionary API (`api.dictionaryapi.dev`) with morphological lemma fallback (`deriveLemmaCandidates`) and proxies pronunciation audio through `/api/dictionary/audio`.
4. **Vocabulary Library, Decks & Offline-First Synchronization (`FEAT-003`)**:
   - Organizes words into case-insensitive NFC-normalized decks (default `"My words"`, plus custom decks up to 500 per user).
   - Queues offline word saves, edits, deletions, sentence saves, SRS reviews, and preference updates in `chrome.storage.local` and synchronizes them idempotently upon sign-in or reconnection.
5. **SM-2 Spaced Repetition & Active Recall Study (`FEAT-004`)**:
   - Schedules reviews across 4 stages (`new`, `learning`, `review`, `mastered`) and 4 grades (`again`, `hard`, `good`, `easy`).
   - Web workspace (`/learning/vocab`) provides **Flashcard** (`envi` / `vien`), **Active Recall** (cloze masking via `maskWordInContext`), **Dictation** (TTS audio + typing), and **Quick Quiz** (4-choice meaning match).
   - Extension Side Panel (`vocabulary.html`) provides **Flashcard**, **Cloze**, **Dictation**, and **Reverse Recall** modes, plus CSV export.

---

## 4. Known Constraints & Out-of-Scope Functionality (`Observed`)

See [caption sourcing](../architecture/decisions/ADR-005-user-supplied-youtube-captions.md), [YouTube practice](../features/FEAT-005-youtube-learning-studio-and-captions/spec.md) and [web selection](../features/FEAT-006-web-page-highlighting-and-selection-bubble/spec.md) for implementation details.

- **Out of Scope — Automatic YouTube Caption Downloading**: The web app never downloads or scrapes captions from arbitrary YouTube URLs. Learners must use the bundled NASA lessons, provide their own SRT/VTT/timestamped text, or transfer captions already observed by the Extension in the main YouTube player.
- **Out of Scope — Non-HTTP(S) Surfaces**: Only `http://*/*` and `https://*/*` pages with selectable DOM text and YouTube watch videos in the main player are supported. Browser-internal pages, the Chrome Web Store, previews, miniplayers and Picture-in-Picture are excluded.
- **Out of Scope — Acoustic Pronunciation Scoring**: Shadowing mode compares speech-to-text transcripts against cue text; it does not evaluate acoustic pronunciation or intonation.
- **Out of Scope — Legacy Standalone Web Pages**: The old routes `/vocabs`, `/sentences`, and `/decks` were intentionally removed in favor of `/learning/vocab` and `/learning/vocab?tab=sentences`.
