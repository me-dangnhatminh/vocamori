# 15 — Proposed Roadmap, Delivery Epics & Backlog

**Mục tiêu:** xây sản phẩm có khả năng tương đương theo module, không tái sử dụng code/tài sản sản phẩm tham khảo. Thời lượng bên dưới là tương đối và cần planning theo đội ngũ.

## 1. MVP decision

**Option A — Extension-first:** nhanh nhất để chứng minh video → words → review và immersive translation.  
**Option B — Mobile-first:** nếu mục tiêu là "app sản phẩm tham khảo" trên iOS/Android: ưu tiên YouTube/podcast bilingual player + shadowing + wordbook, sau đó extension.  
**Khuyến nghị `[DESIGN]`:** Xây chung backend + learning model, phát hành MVP A trước nếu ít kỹ sư; chọn B nếu distribution/app-store là trọng tâm.

## 2. Phase map

| Phase | Dependencies | Deliverables | Exit gate |
|---|---|---|---|
| F0 Foundation | none | auth, language prefs, logging-safe infra, consent, owner ACL, entitlements, DB | security/permission tests pass |
| F1 Learning core | F0 | vocabulary/sentences, occurrences, sync, flashcards, review | offline duplicate and cross-device sync pass |
| F2 YouTube | F1 | lawful caption track, dual overlay, lookup, segment timing, save, seek, loop | caption sync + lookup E2E pass |
| F3 Web translation | F0/F1 | selection, hover, full-page bilingual, revert, domain rules | mixed-language DOM regression pass |
| F4 Mobile/player | F1/F2 APIs | discover, YouTube/podcast player, word sheets, shadowing | iOS+Android media + accessibility pass |
| F5 Advanced AI | F2/F4 | ASR jobs, summaries, grammar, speaking scoring, engine selection | eval quality/safety/usage pass |
| F6 Expansion | F1/F5 | Learning Center subscriptions, PDF Reader, AI Talk | modules pass privacy/quotas |
| F7 Desktop + provider expansion | F5/F6 | Air-like desktop, other permitted streaming adapters | OS permission + provider policy review |

## 3. Epics / implementation tickets

### EPIC-CORE
- **T-001** Auth/OIDC PKCE + device revoke (`PRD-06`, `SEC-004`) — API, web, QA.
- **T-002** Settings model languages/themes/engine per feature (`PRD-08`, `LEARN-060`).
- **T-003** Entitlement rules+quota ledger idempotent (`PRD-07`, `LEARN-061`).
- **T-004** Vocabulary upsert with occurrence snapshots (`LEARN-010`–`013`).
- **T-005** Saved sentences and source links (`LEARN-020`–`022`).
- **T-006** Offline sync batch and tombstone cursor (`LEARN-070`–`073`).
- **T-007** Flashcard scheduler + review event log (`LEARN-040`–`043`).

### EPIC-EXTENSION
- **T-101** Extension bootstrap, permissions and SPA lifecycle (`VID-001`–`005`).
- **T-102** YouTube adapter using permitted subtitles (`VID-010`, `VID-012`–`015`).
- **T-103** Dual subtitles overlay and player timer (`VID-020`–`022`).
- **T-104** Lookup/save popovers + settings (`WEB-010`–`014`).
- **T-105** Read/theater modes (`VID-030`–`042`).
- **T-106** Loop/autopause/shortcut remap (`VID-060`–`064`).
- **T-107** Export PDF/CSV with selectable options (`VID-080`–`083`).
- **T-108** Web selection translation → page translation (`WEB-001`–`024`).

### EPIC-MOBILE
- **T-201** App shell/onboarding/auth (`MOB-001`–`004`).
- **T-202** Discover/search/subscriptions (`MOB-010`–`013`).
- **T-203** Mobile subtitle player + settings (`MOB-020`–`026`).
- **T-204** Word sheet, collections sync/offline (`MOB-040`–`043`).
- **T-205** Practice shadowing/record/feedback (`MOB-030`–`034`).

### EPIC-AI
- **T-301** Provider registry+gateway+quota+cache (`AI-001`–`005`).
- **T-302** Context-aware translation and validator (`AI-010`–`015`).
- **T-303** Async ASR + word timings + tracking (`AI-020`–`025`).
- **T-304** AI definitions/grammar/summaries (`AI-030`–`043`).
- **T-305** Pronunciation assessment + uncertainty (`AI-050`–`053`).
- **T-306** Scenario-driven AI Talk (`AI-060`–`064`).

### EPIC-READING-DESKTOP
- **T-401** PDF upload/extraction/OCR/translation UI (`DOC-001`–`008`).
- **T-402** Reader imports/chapters/contextual wordbook (`DOC-009`–`010`).
- **T-403** Native selection lookup/translate in place safe commit (`AIR-001`–`005`).
- **T-404** OCR/voice + system permissions (`AIR-006`–`010`).

## 4. Dependencies / risk register

| Risk | Severity | Mitigation |
|---|---|---|
| Video platform changes DOM/captions/API | High | adapter per provider, feature flags, e2e smoke suite |
| Provider terms/DRM constraints | Critical | legal review, lawful access only, adapter capability degradation |
| AI hallucination/bad transcript | High | provenance, source refs, uncertain flags, user corrections |
| LLM/ASR unit cost | High | caching, batch, quota, fallback engines, usage ledger |
| Audio privacy | Critical | opt-in mic, data minimization, retention controls |
| Cross-device sync duplicates/conflicts | High | append-only events and idempotency |
| I18n segmentation CJK/RTL | Medium/High | corpus tests, language-specific tokenizer |
| Doc OCR quality | Medium | confidence, page preview, user correction |

## 5. Sprint-ready definition

Story ready khi có: acceptance case, UI screenshot/wireframe, request/response schema, permission model, errors + empty states, instrumentation constraints, sample fixture, owner.

PR template:

```
Story ID:
User value:
Observed source or design rationale:
Flow:
UI states:
Data entities / API:
Entitlement:
Security & privacy:
Localization/accessibility:
Happy-path + edge test:
Feature flag / rollback:
```

## 6. Audit gates before claiming close parity

- Hands-on inspect current iOS/Android + Chrome extension + Learning Center.
- Verify exact navigation, mode labels, mobile/podcast support parity per platform, latest keybinding map, PDF limits and ASR flow.
- Reconcile marketing pages vs manual vs in-app behavior; log every difference in `16`.
- Legal/security signoff for each streaming integration, OCR/OS permissions, account/data handling.
