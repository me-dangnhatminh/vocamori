# `@lingora/shared` — Cross-Platform Domain Library & Data Contracts

> Bản trong `packages/shared-candidate/` đang được kiểm chứng độc lập dưới tên `@lingora/shared-candidate`. Các ví dụ `@lingora/shared` bên dưới là đích tích hợp về sau; app hiện vẫn dùng `packages/shared/`.

Bản này đề xuất gom kiểu dữ liệu (Domain Models & Data Contracts), hằng số, hàm tiện ích thuần túy (Pure Utilities) và logic nghiệp vụ độc lập nền tảng để dùng chung giữa `apps/web` và `apps/extension` sau khi tích hợp.

---

## 1. Nguyên tắc Kiến trúc & Ranh giới Trách nhiệm

1. **100% Pure TypeScript & Isomorphic:**
   - **Zero runtime dependencies** (không phụ thuộc thư viện ngoài).
   - **Tuyệt đối không chứa** `chrome.*`, `window.*`, `document.*`, `localStorage`, `React`, hay `next/*`.
   - Chạy đồng nhất trên 4 môi trường: Node.js / Edge Runtime, Next.js Browser, Extension Service Worker, và Extension Content Script.
2. **Phân định ranh giới rõ ràng trong Monorepo:**
   - **`packages/shared` (`@lingora/shared`):** Domain models, data contracts, constants, SRS/SM-2 scheduling, Active Recall queue, CJK/English linguistics, Shadowing/Dictation evaluation, Preferences validation, và pure utilities.
   - **`packages/ui` (`@lingora/ui`):** Design tokens, CSS custom properties, brand SVG assets, và React UI components.
   - **`apps/extension/src/shared/` (Chrome Platform Adapters):** Chỉ giữ lại các adapter gọi trực tiếp Chrome Extension APIs (`chrome.storage`, `chrome.runtime.sendMessage`, `chrome.d.ts`, `api.ts`).
   - **`apps/web/src/features/`:** Next.js route handlers, Supabase server queries (`userClient`), và các màn hình React đặc thù của Web.

---

## 2. Cấu trúc Module

```text
packages/shared/
├── package.json
├── tsconfig.json
├── README.md
├── MIGRATION.md
├── src/
│   ├── index.ts                  # Barrel export toàn bộ public API (100% backward compatible)
│   ├── types/
│   │   └── index.ts              # Session, SavedWord, SavedSentence, WordReviewStats, SrsRecord,
│   │                             # PendingSentence, PendingDeletion, PendingReview, WordCache,
│   │                             # LearningSubtitleCue, LearningVideoLesson, PracticeTokenDiff...
│   ├── constants/
│   │   └── index.ts              # DEFAULT_DECK_NAME, SUPPORTED_LANGUAGES, SPEECH_LOCALES,
│   │                             # resolveSpeechLocale(), TRANSLATION_ENGINE_CATALOG,
│   │                             # normalizeTranslationEngine(), SUBTITLE_LANGUAGE_MODES...
│   ├── utils/
│   │   └── index.ts              # isRecord(), errorMessage(), escapeRegExp(), normalizeText()
│   ├── vocabulary/
│   │   └── index.ts              # wordKey(), deckOf(), libraryDecks(), normalizeLegacyDeckSettings(),
│   │                             # normalizeLegacyWordRecord(), migrateLegacyWords()
│   ├── linguistics/
│   │   └── index.ts              # CJK_CHAR, containsCjk(), deriveLemmaCandidates(),
│   │                             # lemmatizeEnglishWord(), segmentCaptionTokens(),
│   │                             # wordsOnPage(), analyzeSourceText()
│   ├── practice/
│   │   └── index.ts              # tokenSimilarity(), alignPracticeTokens(),
│   │                             # evaluateShadowingAttempt(), evaluateDictationAttempt(),
│   │                             # maskWordInContext() (Latin + CJK), maskDictationPrompt()
│   ├── srs/
│   │   └── index.ts              # computeSm2Review(), isWordDue(), wordCounts(),
│   │                             # DEFAULT_RECALL_SETTINGS, parseRecallSettings(), recallQueue()
│   └── preferences/
│       └── index.ts              # DEFAULT_HIGHLIGHT_STYLE, DEFAULT_HIGHLIGHT_COLOR,
│                                 # HIGHLIGHT_STYLE_LABELS, normalizeHighlightStyle(),
│                                 # normalizeHighlightColor(), normalizeDomain(), siteAllowed(),
│                                 # ALLOWED_PREFERENCE_KEYS, sanitizePreferenceSettings()
└── tests/
    └── shared.test.cjs           # Bộ unit tests toàn diện cho tất cả 8 domain modules
```

---

## 3. Hướng dẫn Sử dụng (Import)

### 3.1. Import từ Root Barrel (`@lingora/shared` — Khuyên dùng & Tương thích ngược)

```ts
import {
  SUPPORTED_LANGUAGES,
  resolveSpeechLocale,
  computeSm2Review,
  isWordDue,
  recallQueue,
  maskWordInContext,
  segmentCaptionTokens,
  sanitizePreferenceSettings,
  type SavedWord,
  type SavedSentence,
  type Session,
} from "@lingora/shared";
```

### 3.2. Import theo Subpath (Khi muốn chỉ rõ miền nghiệp vụ)

```ts
import { computeSm2Review, isWordDue, recallQueue } from "@lingora/shared/srs";
import { deriveLemmaCandidates, lemmatizeEnglishWord, segmentCaptionTokens } from "@lingora/shared/linguistics";
import { evaluateDictationAttempt, evaluateShadowingAttempt, maskWordInContext } from "@lingora/shared/practice";
import { deckOf, libraryDecks, wordKey } from "@lingora/shared/vocabulary";
import { sanitizePreferenceSettings, siteAllowed, normalizeHighlightStyle } from "@lingora/shared/preferences";
import { isRecord, errorMessage } from "@lingora/shared/utils";
```

---

## 4. Kiểm thử & Typecheck

```bash
# Chạy unit tests của package thử nghiệm
pnpm --filter @lingora/shared-candidate test

# Chạy kiểm tra kiểu TypeScript
pnpm --filter @lingora/shared-candidate typecheck
```
