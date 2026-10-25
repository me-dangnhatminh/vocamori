# Chuyển extension sang WXT + React + TypeScript

## Mục tiêu

`apps/extension/` là dự án build riêng trong pnpm workspace. WXT tạo extension Chrome MV3 và gói ZIP dùng trên trang sản phẩm; React dựng popup và Side Panel; TypeScript quản lý config và entrypoints. Module tính năng hiện có được dùng lại để giữ hành vi.

## Hợp đồng tương thích

- Manifest phát hành giữ tên, phiên bản, minimum Chrome, biểu tượng, quyền `storage`, `tabs`, `sidePanel`, host permissions và đường dẫn popup/Side Panel. Không thêm `key` hay thay đổi cách định danh extension đã phát hành.
- Giữ mọi message type, storage key, đường dẫn `/api/*`, quy trình đăng nhập/refresh Supabase, và semantics hàng đợi đồng bộ hiện có.
- UI markup/CSS và tính năng content script được giữ nguyên trong bước migration. React được dùng làm lớp dựng UI, controller cũ có thể được chuyển dần về sau.
- API origin chỉ là cấu hình build công khai; gói không chứa credential bí mật hoặc source files. Bản Vercel phải dùng HTTPS origin triển khai.

## Tiêu chí chấp nhận

- `pnpm build:ext` dùng WXT, tạo manifest MV3 và đủ background, hai content scripts, popup, Side Panel trong `apps/extension/dist/`.
- `pnpm package:extension` đóng gói từ WXT output; kiểm tra manifest, quyền, API origin, không chứa source/secret.
- Test chức năng cốt lõi và test hợp đồng WXT output chạy; typecheck extension và `pnpm build` thành công.
