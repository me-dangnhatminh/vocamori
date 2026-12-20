---
id: FEAT-001
title: Authentication & Cross-Context Session Management
type: feature-spec
status: draft
owner: backend
version: 1.0.2
last_reviewed: 2026-12-17
implementation_state: partial
evidence_level: observed
depends_on:
  - DOC-INDEX-001
  - DOC-PROD-003
  - ADR-006
related_docs:
  - DOC-STD-003
  - DOC-CONTRACT-001
  - DOC-TRACE-001
---

# FEAT-001: Authentication & Cross-Context Session Management

Web session helpers live in `apps/web/src/features/auth/`. Extension token refresh and authenticated requests live in `apps/ext/src/features/auth/session.ts`, with runtime transport in `src/platform/api/`. Both use the refresh window and terminal-status policy in Shared. The trusted bridge and the locally persisted account sessions and sign-out recovery are owned by each runtime.

## 1. Metadata

- **Feature ID**: `FEAT-001`
- **Status**: `draft` (retrospective specification of verified implementation)
- **Implementation State**: `existing`
- **Evidence Level**: `observed`
- **Owner**: `backend` / `extension`

## 2. Feature Overview

Provides email/password account registration (`sign-up`), sign-in (`sign-in`), token refresh (`refresh`), and local session revocation (`sign-out`) backed by Supabase Auth (`POST /api/auth/session`), along with deterministic session persistence, proactive token refresh, and post-login data synchronization across both the Next.js Web Learning Center (`apps/web`) and the Chrome Extension (`apps/ext`).

## 3. Goal

Allow learners to use VocaMori anonymously on local browser storage and seamlessly authenticate with a single account to synchronize vocabulary, decks, sentences, reviews, and preferences across Web and Extension surfaces without exposing privileged Supabase credentials.

## 4. Actors and Permissions

- **Anonymous Caller**: Can invoke `POST /api/auth/session` (rate-limited to 30 req/min per IP) with `action: "sign-in"` or `"sign-up"`. The limit is per instance when Redis is not configured.
- **Authenticated Caller**: Can invoke `POST /api/auth/session` with `action: "refresh"` or `"sign-out"`, and can pass `Authorization: Bearer <accessToken>` to protected `/api/*` endpoints verified via `userClient(request)`.

## 5. Scope

- Next.js session endpoint (`POST /api/auth/session`) and Supabase server verifier (`authClient`, `userClient`).
- Web client session lifecycle (`LearningCenterContext.tsx`, `session.ts`) and landing page auth modal (`apps/web/src/app/page.tsx`).
- Extension background auth service (`apps/ext/src/features/auth/background.ts`), authenticated API wrapper (`apps/ext/src/features/auth/session.ts`), and Side Panel sign-in UI (`apps/ext/src/ui/sidepanel/account.ts`).
- Automatic trigger `auth_user_default_deck` creating the `"My words"` deck upon `auth.users` insertion.

## 6. Out of Scope

- OAuth social login providers, passkeys, SMS OTP, or MFA (all disabled in `supabase/config.toml`).
- Password reset email UI or account deletion UI (not present in current repository).
- Cross-tab automatic cookie sharing between `apps/web` (`window.localStorage`) and `apps/ext` (`chrome.storage.local`); each surface maintains its own stored `Session` object.

## 7. Preconditions

- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are configured in `apps/web` environment variables.
- Email/password authentication is enabled in Supabase (`supabase/config.toml` `[auth.email] enable_signup = true`).

## 8. Functional Requirements

- **`REQ-001`**: Support `sign-in`, `sign-up`, `refresh`, and `sign-out` via `POST /api/auth/session`.
- **`REQ-002`**: Validate stored sessions, refresh tokens expiring within 60 seconds, and preserve stored sessions on `503` upstream outages while clearing them on `400`/`401`.
- **`REQ-003`**: Trigger offline queue synchronization (`syncPending`, `syncPendingSentences`, `syncPreferences`, `fetchAllWordsFromApi`, `broadcastHighlights`) immediately after extension sign-in.
- **`REQ-023`** applies the [linked-session rules](../../product/requirements.md#accounts-and-continuity) only to the configured VocaMori origin. See the account-switching and recovery scenarios below.

## 9. Business Rules

- **`BR-AUTH-001`** applies the [email and password limits](../../product/requirements.md#account-access-and-dictionary-audio) before authentication. Access and refresh tokens must each contain 1–4,096 characters when required.
- **`BR-AUTH-002`**: Server `SILICONFLOW_API_KEY` is only unlocked when `userClient(request)` verifies a valid Bearer token (`apps/web/src/features/translation/server.ts:276`).
- **Database Trigger Rule (`BR-DECK-001`)**: Inserting a row into `auth.users` fires `auth_user_default_deck` (`ensure_default_deck()`), inserting `('My words')` into `public.decks`.

## 10. Main Flows

1. **Sign-In / Sign-Up Flow**:
   - User submits email and password in Web Auth Modal (`apps/web/src/app/page.tsx`) or Extension Side Panel Settings (`#auth-form` in `apps/ext/src/ui/sidepanel/account.ts`).
   - Client sends `POST /api/auth/session` with `{ action: "sign-in" | "sign-up", email, password }`.
   - `handleSessionRequest` validates input (`BR-AUTH-001`) and calls `authClient().auth.signInWithPassword` or `auth.signUp`.
   - If email confirmation is required (`!result.data.session` on `sign-up`), returns `200 { confirmationRequired: true }`.
   - Otherwise returns `200 { session: { accessToken, refreshToken, expiresAt, email, userId } }`.
   - Web stores session in `localStorage["lingora-session"]` and navigates to `/home` (or requested destination). Extension stores session in `chrome.storage.local.session` and runs post-login sync (`REQ-003`).
   - The origin-restricted content bridge links a Web session to the Extension, or offers one-click continuation from Extension to Web. Ownerless words stay local until the user chooses to import them.
2. **Proactive Token Refresh Flow**:
   - Before making an authenticated API call, Web `getAccessToken()` (`sessionNeedsRefresh` in `session.ts:20`) or Extension `apiRequest()` (`apps/ext/src/features/auth/session.ts:20`) checks if `!session.expiresAt || session.expiresAt <= nowSeconds + 60`.
   - If expiring, posts `{ action: "refresh", refreshToken }` to `/api/auth/session` and persists the rotated `Session`.

## 11. Alternative Flows

- **Valid stored session hydration**: Web can display a valid stored session while the Extension bridge is checked in the background. A linked sign-out reported by the bridge clears that session. Expired sessions still wait for bridge/refresh resolution.
- **Offline Sign-Out**: Web and Extension clear their local sessions even if remote sign-out fails. If the linked Extension is unreachable, Web stores only the non-secret session ID and retries on the next Web page load or focus. The background checks both owner and session ID before clearing; a newer login is retained.
- **Pending Sign-Out**: Web clears local credentials immediately, disables duplicate sign-out actions and shows a localized pending label while remote revocation or bridge coordination completes. Standalone remote sign-out times out after six seconds.
- **Transient Auth Service Outage during Refresh**: If `refreshSession` fails with a status other than `400`/`401` (or throws a network error), `/api/auth/session` returns `503 { error: "Authentication service unavailable" }`, and the client keeps its stored session for later retry (`shouldClearStoredSession(503) === false`).
- **Transient Auth Service Outage during Access Token Verification**: A protected API returns its existing `503` response when Supabase Auth is unavailable or briefly rate-limits verification. The Extension keeps its stored session for retry. A definitive token rejection still returns `401`.

## 12. Edge Cases

- **Mid-Flight Account Switch in Extension (`api.ts:18, 37, 68`)**: `apiRequest` compares `expectedUserId` and `previousRefreshToken` before and after async network calls, throwing `"Account changed"` if the user signed out or switched accounts while a request was in flight.

## 13. Error Handling

- `400 Bad Request`: `"Invalid JSON"`, `"Invalid request"`, `"Invalid action"`, `"Invalid refresh token"`, `"Invalid access token"`, `"Enter a valid email and password (at least 6 characters)"`, or upstream Supabase sign-in/up error message.
- `401 Unauthorized`: `"Session expired"` (on invalid/expired refresh token or `setSession` failure during sign-out) or `"Sign in required"` (on protected `/api/*` endpoints when `userClient(request)` returns `null`).
- `429 Too Many Requests`: Returned by `rateLimitResponse(request, "auth", 30)` with `Retry-After` header when the limit is exhausted.
- `503 Service Unavailable`: `"Authentication service unavailable"`, or `"Rate limit service unavailable"` when a configured Redis store is unavailable in production.

## 14. Acceptance Criteria

- **`AC-001-01` (`observed`)**: **Given** an unauthenticated user submitting an email without `@` or a password shorter than 6 characters to `POST /api/auth/session`, **When** `handleSessionRequest` processes the payload, **Then** it returns HTTP `400` with `{ error: "Enter a valid email and password (at least 6 characters)" }` without calling Supabase Auth.
- **`AC-001-02` (`observed`)**: **Given** a stored session whose `expiresAt` is within 60 seconds of current time, **When** `sessionNeedsRefresh(session)` or `apiRequest(..., true)` runs, **Then** it requests `{ action: "refresh", refreshToken }` from `POST /api/auth/session` before issuing the protected API request.
- **`AC-001-03` (`observed`)**: **Given** a refresh request where Supabase Auth is unreachable or returns a `5xx` error, **When** `handleSessionRequest` catches the failure, **Then** it returns HTTP `503` `{ error: "Authentication service unavailable" }` and `shouldClearStoredSession(503)` returns `false` so the client session is not wiped.
- **`AC-001-10` (`observed`)**: **Given** a protected API request with a bearer token, **When** the Supabase verifier returns a transient error or throttling, **Then** the endpoint returns HTTP `503` so the Extension can retry with the stored session. If verification definitively rejects the token, the endpoint returns HTTP `401`.
- **`AC-001-04` (`observed`)**: **Given** ownerless words, **When** a user signs in, **Then** the words remain local until that user chooses import; owned queues cannot be imported into a different account.
- **`AC-001-05` (`observed`)**: **Given** a bridge message from an unrelated origin, a subframe, or another extension, **When** the background receives it, **Then** it rejects the request without exposing a session.

- **`AC-001-06` (`observed`)**: **Given** a linked Web session whose Extension cannot be reached, **When** the user signs out and later opens or focuses Web after the Extension reconnects, **Then** the queued session identifier causes sign-out of that same Extension session; a newer same-account login remains untouched.

- **`AC-001-07` (`observed`)**: **Given** a linked Extension is unavailable and the Web token has expired, **When** the learner explicitly signs in again on Web and the Extension reconnects, **Then** the newly verified same-account session replaces the older Extension session and old-session sign-out events cannot clear the new one.

- **`AC-001-08` (`observed`)**: **Given** the Web sign-in dialog, **When** a learner navigates with the keyboard, **Then** focus remains within the dialog, Escape closes it when idle, and closing restores focus to the opener. The Extension Side Panel labels both sign-in fields and exposes keyboard-operable tabs.

- **`AC-001-09` (`observed`)**: **Given** Redis is unconfigured and one IP makes 30 session requests in an instance's 60-second window, **When** the same instance receives another, **Then** it returns HTTP `429` with `Retry-After`; another IP and a new window have independent allowance.

- **`AC-001-12` (`observed`)** Given a hosted Web or Extension sign-up, the server selects the configured HTTPS site for that environment. If the [redirect check](../../../apps/web/src/features/auth/confirmation.ts) fails or returns a different destination, the API responds with HTTP `503` before requesting a signup email. Password sign-in remains available. On initial load and subsequent fragment changes in the same tab, the landing page removes the Auth fragment and offers sign-in without storing URL credentials. A failed verification shows a generic link error.
- **`AC-001-11` (`observed`)** Given the public landing page, when a learner downloads the Extension, then the Web page and the packaged Extension identify themselves as VocaMori and use the same logo (`REQ-NFR-004`). The [download](../../contracts/openapi.yaml) is available at `/vocamori-extension.zip`. The ZIP contains one root manifest, the offline IPA text and its notice, with no wrapper directory or nested archives. Earlier download links redirect to that path. Given a Preview build, when the archive is generated, then it targets the [matching preview origin](../../operations/runbook.md#4-packaging--production-deployment-vercel--supabase) even if a production override exists.

## 15. Related API/Data Contracts

- OpenAPI: `POST /api/auth/session` in [`docs/contracts/openapi.yaml`](../../contracts/openapi.yaml).
- Extension Messages: `auth-state`, `sign-in`, `sign-up`, `sign-out` in [`docs/contracts/extension-messages.schema.json`](../../contracts/extension-messages.schema.json).

## 16. Dependencies

- `@supabase/supabase-js` (`apps/web/src/lib/supabase/server.ts`)
- `@vocamori/shared` (`Session` interface)

## 17. Implementation References

- `apps/web/src/app/api/auth/session/route.ts`
- `apps/web/src/features/auth/server.ts`
- `apps/web/src/lib/supabase/server.ts`
- `apps/web/src/features/auth/session.ts`
- `apps/web/src/features/learning-center/LearningCenterContext.tsx`
- `apps/ext/src/features/auth/background.ts`
- `apps/ext/src/features/auth/session.ts`
- `apps/ext/src/ui/sidepanel/account.ts`

## 18. Test References

- `apps/ext/tests/popup-accessibility.test.ts` checks Side Panel field labels, tab semantics, roving focus and arrow/Home/End navigation. `apps/ext/tests/modal-focus.test.ts` exercises the shared dialog focus handler; Chromium interaction checks verified Web keyboard opening, initial email focus, password visibility, Escape dismissal, and focus restoration in English and Vietnamese.
- `apps/ext/tests/learning-center-api.test.ts` (`"auth validates credentials and handles sign-in, sign-up and sign-out"`)
- `apps/ext/tests/learning-center.test.ts` (`"stored session validation and expiry refresh are deterministic"`, `"auth refresh distinguishes expired tokens from upstream outages"`)
- [Protected API session verification](../../../apps/web/src/features/auth/__tests__/verification.test.ts) covers definitive rejection and transient or throttled verification at the Decks HTTP route.
- A production build with a disposable local Supabase account returned `200` for a verified Decks request, `503` during a controlled Auth outage, and `200` when the same token was retried after recovery. Missing and rejected credentials returned `401`.
- `apps/ext/tests/extension.test.ts` (`"offline words and sentences sync after sign-in without importing another account's queue"`)
- `apps/ext/tests/auth-bridge.test.ts` (queued sign-out, session replacement races and account isolation)
- `apps/ext/tests/src-architecture.test.ts` (`"dynamic vocabulary IDs remain asynchronous and the account check stays server-side"`)

- The [local HTTPS scenario](../../../scripts/testing/browser/test-https-release.ts) downloads a release-mode ZIP, signs in through the packaged worker and checks the signed-in owner's library. A protection page cannot acknowledge a capture. [Worker tests](../../../apps/ext/tests/vocabulary-sync.test.ts) also cover an HTML 401 retaining the session until the API is reachable again.

## 19. Known Gaps

- No password reset / forgot-password flow is implemented in UI or `/api/auth/session`.
- `P1-DEBT-03` — The [packaged Chromium scenario](../../../scripts/testing/browser/test-phase-2a-browser.ts) checks the linked owner after an MV3 worker restart. Chrome checks with two disposable accounts covered continuation, adoption, isolation, switching, linked sign-out across tabs and explicit reauthentication. Complete the browser matrix for interrupted bridge requests, token rotation, deferred sign-out and same-account replacement.
- [`P1-DEBT-01`](../../governance/conflicts.md#conflict-017-automatic-credential-free-linked-session-recovery-vs-publishable-key-boundary) — If the linked Extension is unavailable and the Web access token has expired, the stale shared refresh token is not reused independently. The user can explicitly sign in again on Web; this creates a separate session, and Web replaces the old same-account Extension session after reconnection and token validation. This recovery requires the user's credentials and is not automatic. If the access token has no parseable session ID or browser storage is unavailable, Web cannot queue a session-specific Extension sign-out and asks the user to sign out there separately. Closing this gap requires verified recovery after expiry, account isolation and sign-out on reopening Web.

## 20. Open Questions

- None.

## Extension workflow update

Account management now lives under Side Panel Settings, including confirmation, local vocabulary import or retention, sign out and sync diagnostics. The Popup can open that workspace in a tab when the panel API fails.

Account fields reserve horizontal space for the keyboard focus indicator in the Side Panel.
