# Báo cáo đồng bộ token giao diện extension

Ngày 2026-10-26. Hoàn tất theo phần [theme trong đặc tả extension](../specs/extension-surface.md).

## Kết quả

- Popup và Side Panel dùng palette, font stack và light/dark colors từ `packages/design-tokens/tokens.css`; bỏ các ghi đè tím cục bộ.
- Bổ sung semantic tokens cho chữ trên màu hành động chính và màu lỗi; ánh xạ rail Side Panel sang màu phụ của design system.
- Giữ nguyên markup, DOM, controller JavaScript, kích thước, khoảng cách, bố cục và luồng tương tác. Chỉ cập nhật token và giá trị màu/bóng trong CSS.

## Kiểm chứng

- `pnpm build:ext` — qua.
- `pnpm build:web` — qua; token package và Next.js compile thành công.
- `node --test --test-name-pattern='web and extension consume the shared design tokens' apps/extension/tests/src-architecture.test.cjs` — 1/1 test qua.
- `git diff --check` trên các tệp liên quan — qua.

## Giới hạn

Chưa chạy toàn bộ `pnpm test` hoặc kiểm tra screenshot trực quan: Playwright không khởi tạo được vì môi trường thiếu Chrome tại `/opt/google/chrome/chrome`. Thay đổi được giới hạn ở Popup và Side Panel; overlay dịch trên trang/video giữ palette tương phản riêng cho bối cảnh nội dung.
