# Kiểm chứng promote shared và UI

Ngày kiểm chứng: 2026-10-27. [Đặc tả](../specs/monorepo-package-promotion.md).

## Thay đổi

- Đưa mã `shared-candidate` vào `packages/shared` dưới tên `@lingora/shared`; bỏ package thử nghiệm và package `design-tokens`. `@lingora/ui/tokens.css` là import CSS của web, popup, Side Panel và web content script. Workspace còn 5 project gồm root, 2 app và 2 package.
- Web import trực tiếp SRS/Recall và Practice từ shared; trang YouTube dùng `segmentCaptionTokens` cho từ bấm được, gồm tiếng Nhật/Trung. Handler Preferences giữ Supabase/HTTP ở web nhưng dùng `sanitizePreferenceSettings` từ shared.
- Extension import trực tiếp hợp đồng sync, SM-2, Deck, CJK, Highlight/Site Rules và tiện ích thuần túy từ shared. Chrome Storage, messaging/API, stylesheet Highlight và code kết nối nền tảng vẫn ở extension. Xóa các module bản sao trong `apps/web/src/features/learning-center/` và `apps/extension/src/features/` cùng `apps/extension/src/shared/types.ts`.
- Các import nội bộ của shared dùng đường dẫn `.ts` tường minh để Node nạp package trực tiếp; `next.config.ts` transpile cả shared và UI. Cập nhật test ranh giới workspace và test nguồn token.

## Bằng chứng

- GitNexus index hiện tại: commit `0e9a728` trên `develop`, 214 file, `status` báo khớp 212 file được bao phủ. Trước khi sửa, `packages/shared/src/index.ts` có 18 importer trực tiếp, rủi ro HIGH. Sau khi sửa, graph CLI ghi 23 cạnh import từ app tới `packages/shared/src/index.ts`. `detect-changes --scope all` báo 68 file, 25 symbol, 40 execution flow, rủi ro **critical** vì phạm vi thay đổi rộng.
- Truy vấn orphan của GitNexus sau reindex còn 9 file app không có cạnh `IMPORTS`; text search và convention xác nhận chúng là WXT/Next config, entrypoint JS, type declaration, HTML script hoặc JS consumer của messaging. Những file graph cũ từng báo như `highlight-style.ts`, `site-rules.ts`, `decks.ts`, `page-terms.ts`, `dictation-mask.ts` thực tế đã bị xóa. `containsCjk` có risk UNKNOWN/0 caller trong graph; text search xác nhận không có consumer nên đã xóa. Rà tiếp từng export của shared và gỡ 5 type cùng alias `sanitizeSettings` không có consumer.
- 106/106 biến CSS trong `:root` của token cũ giữ nguyên tên và giá trị trong `@lingora/ui`. `pnpm install --frozen-lockfile` và `git diff --check` đạt.
- `pnpm typecheck` đạt cho shared, UI, web, extension. `tsc --noUnusedLocals` đạt riêng cho shared, web, extension.
- `pnpm test` đạt 92/92 bài: shared 8, UI 7, extension 77 (gồm `workspace-boundaries.test.cjs`). `pnpm build` đạt: extension MV3 được đóng gói, Next.js production compile và hoàn tất bước tạo trang tĩnh (18/18).

## Giới hạn

- GitNexus MCP giữ handle graph cũ sau khi runner CLI thay index; phần rà orphan và `detect-changes` cuối dùng runner CLI trên checkout hiện tại. Graph không thấy một số import JS/TS, CSS và entrypoint do framework nạp; các trường hợp đó đã đối chiếu bằng text search và build.
- Chưa kiểm chứng trực quan Popup/Side Panel và màn YouTube trong Chrome ở đợt này; các mục kiểm chứng trực quan hiện có trong `STATES.md` vẫn mở.
