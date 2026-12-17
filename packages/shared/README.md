# `@vocamori/shared` — Cross-Platform Domain Library & Data Contracts

Package này gom kiểu dữ liệu, hằng số, hàm tiện ích thuần túy và logic nghiệp vụ độc lập nền tảng dùng chung giữa `apps/web` và `apps/ext`.

---

## 1. Nguyên tắc Kiến trúc & Ranh giới Trách nhiệm

1. **100% Pure TypeScript & Isomorphic:**
   - **Zero runtime dependencies** (không phụ thuộc thư viện ngoài).
   - **Tuyệt đối không chứa** `chrome.*`, `window.*`, `document.*`, `localStorage`, `React`, hay `next/*`.
   - Chạy đồng nhất trên 4 môi trường: Node.js / Edge Runtime, Next.js Browser, Extension Service Worker, và Extension Content Script.
2. **Phân định ranh giới rõ ràng trong Monorepo:**
   - **`packages/shared` (`@vocamori/shared`):** Domain models, data contracts, constants, SRS/SM-2 scheduling, Active Recall queue, CJK/English linguistics, Shadowing/Dictation evaluation, Preferences validation, và pure utilities.
   - **`packages/ui` (`@vocamori/ui`):** Design tokens, CSS custom properties, brand SVG assets, và React UI components.
   - **`apps/ext/src/platform/` (Chrome Platform Adapters):** Chỉ giữ lại các adapter gọi trực tiếp Chrome Extension APIs (`chrome.storage`, `chrome.runtime.sendMessage`, `chrome.d.ts`, HTTP transport).
   - **`apps/web/src/features/`:** Next.js route handlers, Supabase server queries (`userClient`), và các màn hình React đặc thù của Web.

---

## 2. Cấu trúc Module

```text
packages/shared/
├── package.json
├── tsconfig.json
├── README.md
├── src/
│   ├── index.ts                  # Barrel export toàn bộ public API (100% backward compatible)
│   ├── types/
│   │   └── index.ts              # Session, SavedWord, SavedSentence, WordReviewStats, SrsRecord,
│   │                             # PendingSentence, PendingDeletion, PendingReview, WordCache,
│   │                             # LearningSubtitleCue, PracticeTokenDiff...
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
│   │   └── index.ts              # CJK_CHAR, deriveLemmaCandidates(),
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
    └── shared.test.ts           # Bộ unit tests toàn diện cho tất cả 8 domain modules
```

---

## 3. Hướng dẫn Sử dụng (Import)

### 3.1. Import từ Root Barrel (`@vocamori/shared` — Khuyên dùng & Tương thích ngược)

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
} from "@vocamori/shared";
```

### 3.2. Import theo Subpath (Khi muốn chỉ rõ miền nghiệp vụ)

```ts
import { computeSm2Review, isWordDue, recallQueue } from "@vocamori/shared/srs";
import { deriveLemmaCandidates, lemmatizeEnglishWord, segmentCaptionTokens } from "@vocamori/shared/linguistics";
import { evaluateDictationAttempt, evaluateShadowingAttempt, maskWordInContext } from "@vocamori/shared/practice";
import { deckOf, libraryDecks, wordKey } from "@vocamori/shared/vocabulary";
import { sanitizePreferenceSettings, siteAllowed, normalizeHighlightStyle } from "@vocamori/shared/preferences";
import { isRecord, errorMessage } from "@vocamori/shared/utils";
```

---

## 4. Kiểm thử & Typecheck

```bash
# Chạy unit tests của package
bun run --filter @vocamori/shared test

# Chạy kiểm tra kiểu TypeScript
bun run --filter @vocamori/shared typecheck
```
