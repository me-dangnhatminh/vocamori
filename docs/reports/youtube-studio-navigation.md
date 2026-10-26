# Báo cáo: điều hướng YouTube Studio

Ngày kiểm chứng: 2026-10-26. Đối chiếu phần [navigation menu trong đặc tả YouTube hợp nhất](../specs/deck-and-youtube-wireframe.md) trên bản Next.js production và Chromium.

## Kết quả

- Header danh mục và màn luyện dùng `LearningCenterMenu`: nút Menu mở popover dọc rộng 264px gồm Home, Learning, YouTube, Review và khu tài khoản/Sign out. Trang YouTube hiện tại có dấu `Current`. Menu không đẩy nội dung hoặc làm cao header.
- Trong Chromium tại 320px, 390px và 1680px, menu của cả hai trang nằm trọn trong viewport, không tạo tràn ngang; header giữ cao 64px trên mobile và 72px trên desktop. Không ghi nhận lỗi JavaScript.
- Escape đóng menu và trả focus về nút mở; click ngoài đóng menu. Chọn Review chuyển đến `/learning/vocab`; Sign out chuyển về `/`.

## Phép kiểm tra

- `pnpm --filter @lingora/web typecheck`: đạt.
- `node node_modules/next/dist/bin/next build` trong `apps/web`: đạt.
- `node --test apps/extension/tests/workspace-boundaries.test.cjs`: 2/2 đạt.
- `git diff --check`: đạt.

Kiểm tra trình duyệt dùng phiên đăng nhập và API mô phỏng để tập trung vào navigation; không kiểm chứng phát video thật.
