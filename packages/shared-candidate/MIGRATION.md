# Hướng dẫn Chuẩn hóa & Tích hợp `@lingora/shared`

> Đây là kế hoạch tích hợp cho giai đoạn sau. Bản đang thử nghiệm nằm ở `packages/shared-candidate/`; chưa áp dụng những thay đổi dưới đây vào web hoặc extension.

Tài liệu này mô tả chi tiết những thay đổi khi tái cấu trúc `packages/shared/` (`@lingora/shared`) và cách tích hợp với `apps/web` và `apps/extension`.

---

## 1. Tóm tắt Keep / Move / Merge / Refactor / Remove

| Nhóm Module | File nguồn trước đây | Hành động | Vị trí chuẩn hóa trong `@lingora/shared` | Ghi chú tương thích |
| :--- | :--- | :---: | :--- | :--- |
| **Types & Sync Contracts** | `packages/shared/src/index.ts`<br>`apps/extension/src/shared/types.ts`<br>`apps/extension/src/shared/storage.ts` (`SrsRecord`) | **Merge & Move** | `packages/shared/src/types/index.ts` | Hợp nhất `SrsRecord` và `WordReviewStats`; chuyển `DataRecord`, `PendingSentence`, `PendingDeletion`, `PendingReview`, `WordCache` về `@lingora/shared`. |
| **Constants & Locales** | `packages/shared/src/index.ts`<br>`apps/extension/src/features/translation/background.ts` (`normalizeTranslationEngine`) | **Move & Refactor** | `packages/shared/src/constants/index.ts` | Bổ sung `DEFAULT_DECK_NAME`, `normalizeTranslationEngine`, `isSupportedLanguageCode`; nâng cấp `resolveSpeechLocale(lang, accent)` hỗ trợ giọng `"UK"` (`en-GB`). |
| **Pure Utilities** | `apps/extension/src/shared/types.ts` (`isRecord`, `errorMessage`)<br>`apps/extension/src/features/vocabulary/page-terms.ts` (`escapeRegExp`) | **Move** | `packages/shared/src/utils/index.ts` | Dùng chung cho cả Web API validation và Extension runtime. |
| **Vocabulary & Decks** | `packages/shared/src/index.ts` (`normalizeLegacyDeckSettings`)<br>`apps/extension/src/features/vocabulary/decks.ts` (`wordKey`, `deckOf`, `libraryDecks`)<br>`apps/extension/src/shared/storage.ts` (`migrateWords`) | **Merge & Move** | `packages/shared/src/vocabulary/index.ts` | Hợp nhất toàn bộ logic chuẩn hóa tên Deck (`"My words"`) và di trú dữ liệu từ cũ (`migrateLegacyWords`). |
| **Linguistics & CJK** | `packages/shared/src/index.ts` (`deriveLemmaCandidates`, `lemmatizeEnglishWord`, `analyzeSourceText`)<br>`apps/extension/src/features/vocabulary/page-terms.ts` (`CJK_CHAR`, `wordsOnPage`) | **Merge & Enhance** | `packages/shared/src/linguistics/index.ts` | Bổ sung `segmentCaptionTokens(text, lang)` dùng `Intl.Segmenter` cho tiếng Nhật/Trung trên phụ đề YouTube. |
| **Practice & Masking** | `packages/shared/src/index.ts` (`tokenSimilarity`, `evaluateShadowingAttempt`, `evaluateDictationAttempt`)<br>`apps/web/src/features/learning-center/recall.ts` (`maskWordInContext`)<br>`apps/web/src/features/learning-center/dictation-mask.ts` (`maskDictationPrompt`) | **Merge & Fix Bug** | `packages/shared/src/practice/index.ts` | Nâng cấp `maskWordInContext` kết hợp `CJK_CHAR` để từ tiếng Nhật/Trung không còn bị loại khỏi chế độ Active Recall. |
| **SRS & Recall Queue** | `apps/extension/src/features/vocabulary/srs.ts` (`computeSm2Review`)<br>`apps/web/src/features/learning-center/recall-deck.ts` (`isWordDue`, `wordCounts`, `recallQueue`, `parseRecallSettings`) | **Merge & Move** | `packages/shared/src/srs/index.ts` | Hợp nhất toàn bộ thuật toán SM-2 và hàng đợi ôn tập về một nơi duy nhất. |
| **Preferences & Rules** | `apps/web/src/features/preferences/server.ts` (`ALLOWED_KEYS`, `sanitizeSettings`)<br>`apps/extension/src/features/preferences/highlight-style.ts`<br>`apps/extension/src/features/preferences/site-rules.ts` | **Merge & Move** | `packages/shared/src/preferences/index.ts` | Dùng chung schema cài đặt, màu highlight và quy tắc Blacklist/Whitelist tên miền. |
| **Chrome Platform Adapters** | `apps/extension/src/shared/{api,messaging,storage,chrome.d,highlight.css}` | **Keep in Extension** | Giữ tại `apps/extension/src/shared/` | Các module gọi trực tiếp `chrome.storage` / `chrome.runtime` được giữ nguyên tại Extension để không vi phạm ranh giới kiến trúc. |

---

## 2. Khả năng tương thích ngược dự kiến (chưa kiểm chứng với app)

1. **Tất cả các lệnh `import { ... } from "@lingora/shared"` hiện có trong `apps/web` và `apps/extension` giữ nguyên 100%**, vì `packages/shared/src/index.ts` re-export đầy đủ mọi symbol cũ và mới.
2. **Các file module trung gian ở `apps/web` và `apps/extension` có thể chuyển thành re-export mỏng (1–5 dòng)** để không phải sửa đường dẫn import ở hàng chục file UI/Tests:
   - `apps/web/src/features/learning-center/recall.ts` → `export { maskWordInContext } from "@lingora/shared";`
   - `apps/web/src/features/learning-center/recall-deck.ts` → `export { ... } from "@lingora/shared";`
   - `apps/web/src/features/learning-center/dictation-mask.ts` → `export { maskDictationPrompt } from "@lingora/shared";`
   - `apps/web/src/features/preferences/server.ts` → Gọi `sanitizePreferenceSettings` từ `@lingora/shared`.
   - `apps/extension/src/shared/types.ts` → `export { ... } from "@lingora/shared";`
   - `apps/extension/src/features/vocabulary/{srs,decks,page-terms}.ts` → `export { ... } from "@lingora/shared";`
   - `apps/extension/src/features/preferences/{highlight-style,site-rules}.ts` → `export { ... } from "@lingora/shared";`
