---
id: DOC-STD-003
title: Lingora Security, Privacy & Packaging Standards
type: standard
status: draft
owner: security
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-CONST-001
related_docs:
  - ADR-004
  - ADR-006
  - DOC-OPS-001
---

# `docs/standards/security.md` — Security, Privacy & Packaging Standards

This document records all security controls observed in the repository and mandatory rules for future changes.

---

## 1. Authentication & Secret Management (`Observed`)

1. **Publishable Key Only (`apps/web/src/lib/supabase/server.ts`, `.env.example`)**:
   - The application uses only `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
   - `SUPABASE_SERVICE_ROLE_KEY` is strictly forbidden in both `apps/web` and `apps/extension` (verified by `apps/extension/tests/src-architecture.test.cjs:53` and `apps/extension/scripts/package_extension.py:57`).
2. **Server-Side JWT Verification (`userClient`)**:
   - `userClient(request)` extracts `Authorization: Bearer ([A-Za-z0-9._-]+)`, calls `verifier.auth.getUser(token)` against Supabase Auth, and returns `null` (triggering HTTP `401`) if the token is missing, malformed, or expired.
3. **Server LLM API Key Protection (`apps/web/src/features/translation/server.ts:276`)**:
   - If `process.env.SILICONFLOW_API_KEY` is configured on the server, it is only used when `request.headers.has("authorization")` AND `await userClient(request)` succeeds (`BR-AUTH-002`). Anonymous callers cannot consume the server's SiliconFlow key.
4. **Local `.env.local` File Permissions (`scripts/write-local-supabase-env.mjs:46`)**:
   - When writing `apps/web/.env.local`, the script enforces `mode: 0o600` (`chmodSync(envPath, 0o600)`) and never prints key values to stdout.
5. **Local Docker Network Isolation (`scripts/start-local-supabase.mjs:14`)**:
   - Local Supabase containers run on a dedicated Docker bridge network (`lingora-supabase-local`) explicitly bound to `127.0.0.1` (`com.docker.network.bridge.host_binding_ipv4=127.0.0.1`).

---

## 2. Database Access Control (`Observed`)

1. **Row-Level Security (RLS) on Every Table (`supabase/migrations/*.sql`)**:
   - All 15 tables in `public` have `ENABLE ROW LEVEL SECURITY` and `REVOKE ALL ON public.<table> FROM anon, authenticated`.
   - Shared dictionary tables (`languages`, `lexical_sources`, `lexemes`, `forms`, `pronunciations`, `senses`, `sense_glosses`, `sense_translations`, `sense_examples`, `example_translations`) grant only `SELECT` to `authenticated`.
   - User tables (`user_preferences`, `vocabs`, `decks`, `sentences`, `reviews`) scope `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies to `(select auth.uid()) = user_id`.
   - `public.reviews` grants only `SELECT` to `authenticated`; review creation is only possible via `public.review_vocab(...)`.
2. **Hardened `SECURITY DEFINER` Functions**:
   - All 7 RPCs (`ensure_lexemes`, `upsert_user_vocabs`, `create_deck`, `rename_deck`, `delete_deck`, `review_vocab`, `learning_overview`) and triggers (`ensure_default_deck`, `ensure_vocab_lexeme`, `ensure_vocab_deck`, `sync_preference_decks`) specify `SET search_path = public, pg_temp` to prevent search-path hijacking, revoke `EXECUTE` from `public` and `anon`, and verify `auth.uid() IS NOT NULL`.

---

## 3. Input Validation, SSRF Prevention & Rate Limiting (`Observed`)

1. **SSRF & Audio Host Allowlisting**:
   - `GET /api/dictionary/audio` only proxies HTTPS URLs on `api.dictionaryapi.dev` or `ssl.gstatic.com`, with no credentials or custom port. One redirect is allowed only after the same validation; bodies must be audio and at most 5 MiB, with attachment and nosniff headers.
   - In the extension (`apps/extension/src/features/dictionary/background.ts:119`), `safePronunciationAudio()` similarly restricts audio URLs to `https:` on `[new URL(API_BASE_URL).hostname, "api.dictionaryapi.dev", "ssl.gstatic.com"]`.
2. **URL Protocol & Credential Validation**:
   - Saved word URLs (`vocabulary/server.ts:31`) and saved sentence URLs (`sentences-server.ts:24`) must parse as valid `http:` or `https:` URLs (`<= 2048` chars).
   - `normalizeDomain` (`packages/shared/src/preferences/index.ts:43`) rejects URLs containing `username` or `password` credentials.
   - `youtubeWatchUrl` (`apps/web/src/features/learning-center/youtube.ts:2`) accepts only 11-character video IDs or `http(s)` URLs on `youtu.be`, `youtube.com`, `www.youtube.com`, or `m.youtube.com`.
3. **DOM XSS Prevention**:
   - Content scripts (`web.ts`, `youtube.ts`) and UI controllers (`popup.ts`, `vocabulary.ts`) construct DOM nodes via `document.createElement` and `.textContent` rather than injecting untrusted strings into `innerHTML`.
   - `parseUserCaptions` (`apps/web/src/features/learning-center/captions.ts:116`) strips HTML tags (`.replace(/<[^>]*>/g, "")`) from imported SRT/VTT lines.
4. **Per-IP Rate Limiting (`apps/web/src/lib/rate-limit.ts`)**:
   - `POST /api/auth/session`: 30 requests / 60s per IP.
   - `POST /api/translate`: 120 requests / 60s per IP.
   - `POST /api/dictionary`: 120 requests / 60s per IP.
   - `GET /api/dictionary/audio`: 120 requests / 60s per IP.
   - With both Upstash Redis REST variables configured, instances use a shared sliding window. A configured but unavailable store returns HTTP 503 in production and falls back to memory in development.
   - When either Redis variable is missing, each server instance uses a fixed window capped at 5,000 IP-and-endpoint buckets with LRU eviction. Counters are not shared across instances and reset on restart or eviction, so they do not enforce a deployment-wide limit.
   - Vercel must supply its trusted forwarding header; other deployments must sanitize the rightmost `X-Forwarded-For` at their trusted proxy. Direct exposure with unsanitized forwarding headers is not a reliable per-IP defense.
5. **HTTP Security Headers (`apps/web/vercel.json`)**:
   - Sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and HSTS. CSP is report-only pending a deployed preview and browser validation; it is not yet an enforced XSS control.

---

## 4. Chrome Extension Security Controls (`Observed`)

1. **Storage Isolation (`apps/extension/src/background/index.ts:34`)**:
   - Calls `chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })` so untrusted content script contexts cannot read raw `session` tokens directly from `chrome.storage.local`.
2. **Sender Context Validation (`apps/extension/src/background/index.ts`)**:
   - Account-mutating and management messages (`auth-state`, `sign-in`, `sign-up`, `sign-out`, `list-words`, `create-deck`, `update-word`, `move-word`, `rename-deck`, `delete-deck`) are restricted to extension popup/sidepanel senders (`isPopup(sender.url)`), rejecting calls from web content scripts (`"Popup only"`).
   - The separate `bridge-*` messages are accepted only from this extension's top-level content script on the exact configured API origin. The page bridge checks origin and `event.source`; status and sign-out notifications never carry tokens.
   - `open-caption-word`, `translate-caption`, and `save-caption-sentence` verify `sender.tab.url` starts with `https://www.youtube.com/`.
3. **Build-Time & Packaging Verification (`apps/extension/scripts/package_extension.py`)**:
   - Enforces exact MV3 permissions `["storage", "tabs", "sidePanel"]`.
   - Release packaging requires an HTTPS `EXTENSION_API_ORIGIN`; `--dev` permits `localhost:3000` only for a separate development archive. Vercel rejects localhost even in development mode.
   - Scans every packaged file and aborts if `.map`, `.ts`, `.tsx`, `.env`, `process.env`, `import.meta.env`, private keys, or any environment secret value (`>= 16` chars matching `SECRET|TOKEN|PASSWORD|PRIVATE_KEY|SERVICE_ROLE`) is present.
