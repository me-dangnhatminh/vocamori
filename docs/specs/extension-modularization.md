# Củng cố kiến trúc extension

## Mục tiêu

Tách quy tắc dùng chung của content script và Side Panel thành feature modules nhỏ, giữ nguyên các entrypoint classic script cho Chrome MV3. Mã nguồn nằm trong `extension/src/`; các tệp ở gốc `extension/` là đầu ra build. TypeScript được dùng từng phần, không buộc chuyển toàn bộ UI/content script cùng lúc.

## Hợp đồng tương thích

- Giữ nguyên manifest, đường dẫn entrypoint, quyền, giao diện HTML/CSS, storage keys, message types và đường dẫn `/api/*`. Không thay đổi cơ chế đăng nhập Supabase qua API và lưu session trong Chrome Storage.
- Không thay đổi semantics hiện tại của hàng đợi `savedWords` hoặc `pendingPreferences`. Các khả năng cursor, tombstone, idempotency và giải quyết xung đột vẫn thuộc [đặc tả đồng bộ](vocabulary-sync-reliability.md) chưa triển khai.
- Gói ZIP chỉ chứa tệp runtime cần thiết; API origin được gắn vào background bundle khi đóng gói. Không đưa mã nguồn, tệp môi trường hoặc thông tin bí mật vào gói.
- Token CSS của extension được đồng bộ từ nguồn của website trước khi đóng gói; script phải báo lỗi rõ nếu nguồn không có.

## Tiêu chí chấp nhận

- Build tạo đủ năm entrypoint MV3 và kiểm tra tệp mà manifest/HTML tham chiếu.
- Kiểm tra tự động bao phủ quy tắc domain, tìm từ trên trang, danh sách sổ từ, xác thực gói và từ chối credential trong gói.
- `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build` chạy thành công; manifest và hợp đồng lưu trữ/API giữ nguyên.
