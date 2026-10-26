# Báo cáo: route và token giao diện web

Ngày kiểm chứng: 2026-10-26. Đối chiếu [đặc tả](../specs/web-route-and-ui-tokens.md) trên bản Next.js production tại máy cục bộ.

## Kết quả

- Đã xóa page `/vocabs`, `/sentences`, `/decks`; ba URL trả HTTP 404. Các API `/api/words`, `/api/sentences`, `/api/decks` vẫn có trong build. Link và menu trong web chỉ dẫn tới route còn lại. Home hiển thị số câu đã lưu và dẫn từ/Deck tới `/learning/vocab`.
- Landing, Home, Learning, YouTube catalog, YouTube lesson và Review giữ bố cục riêng. Home/Learning dùng cùng token nền, surface, border, chữ và accent với YouTube/Review. Landing dùng biến thể sáng với cùng accent cho CTA, font và focus. Navigation, feature card, CTA và các điều khiển chính dùng Lucide thay icon ký tự.
- Browser Chromium ở 1440×900 và 390×844, dữ liệu API mô phỏng: sáu page render không lỗi JavaScript, không tràn ngang và không có link đến ba route đã xóa. Kiểm tra trực quan header, card, transcript sidebar, nút và trang Review. Mobile nav hiển thị đủ bốn mục; click Review đi tới `/learning/vocab`. Khách chưa đăng nhập mở được modal từ landing.

## Phép kiểm tra

- `pnpm --filter @lingora/web typecheck`: đạt.
- `node node_modules/next/dist/bin/next build` trong `apps/web`: đạt, sáu page nêu trên nằm trong route table; không còn ba page đã xóa.
- HTTP production: `/`, `/home`, `/learning`, `/learning/youtube`, `/learning/youtube/l_hKP_WhKi4`, `/learning/vocab` trả 200; `/vocabs`, `/sentences`, `/decks` trả 404.
- `node --test apps/extension/tests/workspace-boundaries.test.cjs apps/extension/tests/learning-center.test.cjs apps/extension/tests/vocabulary-api.test.cjs`: 27/27 đạt.
- `git diff --check`: đạt.

YouTube iframe phụ thuộc kết nối và chính sách nhúng của YouTube; phép kiểm tra này chỉ xác nhận layout, transcript nội bộ và route. Kiểm tra phát video/micro với nguồn thật vẫn được theo dõi riêng trong [STATES](../STATES.md).
