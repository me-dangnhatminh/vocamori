# Báo cáo chuẩn hóa tên asset thương hiệu

Ngày 2026-10-26. Hoàn tất theo phần [asset trong đặc tả extension](../specs/extension-surface.md).

## Kết quả

- Đổi tên logo xếp dọc có tagline thành `lingora-logo-stacked-with-tagline.svg`, logo ngang thành `lingora-logo-horizontal.svg`, và app icon thành `lingora-app-icon.svg` / `lingora-app-icon.png` trong thư mục public của web và extension.
- Đồng bộ tham chiếu trong trang web, metadata, popup, Side Panel, content script, manifest WXT, script package, và test.
- Giữ nguyên các thư mục public riêng và cách phục vụ asset của mỗi app.

## Kiểm chứng

- `pnpm build:ext` — qua; WXT output chứa cả bốn asset với tên mới.
- `node --test --test-name-pattern='Lingora branding|packaging keeps' apps/extension/tests/extension.test.cjs` — 2/2 test qua; ZIP chứa các asset mới.
- `pnpm build:web` — qua; build extension/package và Next.js hoàn tất.
- `node --test apps/extension/tests/workspace-boundaries.test.cjs` — 2/2 test qua.
- `rg` không tìm thấy basename cũ trong `apps/`, `docs/` hoặc `README.md`.

## Giới hạn

Chưa chạy toàn bộ `pnpm test`; phạm vi kiểm tra tập trung vào asset, package extension, build web và workspace boundary. Các bản sao asset trong hai thư mục public vẫn được giữ vì hai app phục vụ chúng từ vị trí riêng.
