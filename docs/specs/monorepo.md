# Chuyển cấu trúc sang pnpm workspace

## Mục tiêu

Tách ứng dụng Next.js vào `apps/web`, extension Chrome MV3 vào `apps/extension`, và mã dùng chung thật sự vào `packages/`. Giữ nguyên các route API, giao diện, quyền extension, hợp đồng lưu trữ và bản dựng hiện có.

`packages/shared` chứa type hợp đồng API dùng bởi hai app; `packages/design-tokens` chứa CSS token. Package không import app, app không import app khác. WXT dùng `entrypoints/` để nối tới logic trong `src/`; manifest được sinh từ `wxt.config.ts`.

## Ràng buộc tương thích

- Bản baseline ngày 2026-10-25 đã dùng WXT; việc chuyển thư mục không thay đổi công cụ build extension hay logic runtime.
- Manifest MV3, quyền, entrypoint, message type, storage key, `/api/*` và quy trình session của extension được giữ nguyên. WXT tạo manifest từ `wxt.config.ts`; feature modules trong `apps/extension/src/features/` phục vụ entrypoint và controller.
- `supabase/migrations/` giữ nguyên nội dung và ở gốc repo.
- Khóa bí mật và `extension.pem` không vào Git hay gói extension.
- Gói extension tải từ `/lingora-extension.zip` và có đủ tài nguyên MV3.

## Tiêu chí chấp nhận

- Cài đặt workspace sạch; typecheck, test, Next build và extension build thành công.
- Manifest bản dựng chỉ trỏ tới tệp tồn tại; gói ZIP không chứa mã nguồn hay credential.
- Script Supabase chạy từ gốc repo; tài liệu chỉ đường dẫn mới và cấu hình Vercel.
- Các lệnh `pnpm typecheck`, `pnpm test`, `pnpm build:web`, `pnpm build:ext` chạy từ gốc workspace; Vercel Root Directory là `apps/web`.
