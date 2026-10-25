# Chuyển cấu trúc sang pnpm workspace

## Mục tiêu

Tách ứng dụng Next.js vào `apps/web`, extension Chrome MV3 vào `apps/extension`, và mã dùng chung thật sự vào `packages/`. Giữ nguyên các route API, giao diện, quyền extension, hợp đồng lưu trữ và bản dựng hiện có.

## Ràng buộc tương thích

- Bản baseline ngày 2026-10-25 đã dùng WXT; việc chuyển thư mục không thay đổi công cụ build extension hay logic runtime.
- `supabase/migrations/` giữ nguyên nội dung và ở gốc repo.
- Khóa bí mật và `extension.pem` không vào Git hay gói extension.
- Gói extension tải từ `/lingora-extension.zip` và có đủ tài nguyên MV3.

## Tiêu chí chấp nhận

- Cài đặt workspace sạch; typecheck, test, Next build và extension build thành công.
- Manifest bản dựng chỉ trỏ tới tệp tồn tại; gói ZIP không chứa mã nguồn hay credential.
- Script Supabase chạy từ gốc repo; tài liệu chỉ đường dẫn mới và cấu hình Vercel.
