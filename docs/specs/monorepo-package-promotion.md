# Promote shared và UI thành package chính thức

## Mục tiêu

Đưa bản `shared-candidate` vào `packages/shared` dưới tên `@lingora/shared` và dùng `@lingora/ui` làm nguồn token giao diện duy nhất cho web và extension. Xóa `packages/shared-candidate` và `packages/design-tokens` sau khi chuyển.

## Hợp đồng và ranh giới

- API, dữ liệu lưu trong Chrome Storage/Supabase, route và hành vi hiện có của hai app tiếp tục hoạt động. Các hợp đồng thuần túy về SRS, Recall, Deck, ngôn ngữ/CJK, Practice và Preferences nằm trong `@lingora/shared`; app import trực tiếp, không duy trì bản sao hoặc module re-export mồ côi.
- `@lingora/shared` không phụ thuộc `chrome.*`, Next hoặc React DOM. Adapter dùng `chrome.*` giữ trong extension; handler Supabase/API và kiểu cơ sở dữ liệu giữ trong web.
- `@lingora/ui` cung cấp token CSS được cả hai app dùng, cùng các component React và asset cho màn hình cần dùng. Tên và giá trị token CSS đã dùng được bảo toàn khi bỏ `@lingora/design-tokens`.
- Xóa file, hàm và type không có consumer sau migration, nhưng kiểm chứng cả graph và text search vì graph không chứng minh được mọi dynamic import, entrypoint hoặc CSS reference.
- Cập nhật dependency workspace, lockfile, cấu hình transpile/path, test biên kiến trúc, README và tài liệu hiện trạng. Báo cáo kết quả nằm trong `docs/reports/monorepo-package-promotion.md`.

## Tiêu chí chấp nhận

- Không còn package/thư mục `shared-candidate` và `design-tokens`; các app không import package cũ hay logic bản sao.
- `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build` và `apps/extension/tests/workspace-boundaries.test.cjs` đều đạt.
- GitNexus `detect_changes(scope: "all")` được chạy; mọi cảnh báo HIGH/CRITICAL hoặc UNKNOWN liên quan xóa mã được đối chiếu với reference thực tế.
