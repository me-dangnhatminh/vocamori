# Kiểm chứng `@lingora/ui` độc lập

Ngày kiểm chứng: 2026-10-27, Linux, pnpm 12.5.1. [Đặc tả](../specs/ui-package-staging.md).

## Kết quả

- Giải nén `.tmp/packages-ui.zip` vào `packages/ui/` (29 tệp, 160.960 byte dữ liệu; SHA-256 `53eac2a0f9793d63ba6892c53ccf2dfa3876b0f193c7f6669866ab630d36fa3d`). ZIP qua kiểm tra CRC, không có đường dẫn ra ngoài `packages/ui/` hoặc symlink.
- pnpm nhận package thứ sáu trong workspace; lockfile đã cập nhật. `pnpm install --frozen-lockfile --offline` đạt.
- `pnpm --filter @lingora/ui typecheck` và `pnpm --filter @lingora/ui test` đạt: 7/7 test. Test tương thích token được tăng cường để so cả giá trị; 106 biến `:root` cũ đều có cùng giá trị trong package mới.
- `pnpm typecheck` đạt cho shared, UI, web và extension. Test `apps/extension/tests/workspace-boundaries.test.cjs` đạt 2/2.
- esbuild bundle `src/styles/index.css` và `src/index.ts` cho browser thành công (React/React DOM để external ở bước thử JS).
- Chỉnh ví dụ trong `packages/ui/README.md` cho đúng API hiện có. Hai app vẫn khai báo và import `@lingora/design-tokens`; không thay đổi file trong `apps/`.

## Giới hạn

Test package hiện kiểm tra kiểu, token, SSR/markup và bundle; chưa kiểm tra thao tác tương tác hoặc hiển thị trong trình duyệt. Hướng dẫn `packages/ui/MIGRATION.md` chưa được áp dụng. ZIP nguồn trong `.tmp/` bị Git ignore; mã nguồn được đưa vào repo qua `packages/ui/`.
