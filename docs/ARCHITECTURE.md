# Kiến trúc hiện tại

## Ranh giới

| Thành phần | Trách nhiệm |
| --- | --- |
| `src/app/` | Trang Next.js và các route `/api/*` |
| `src/features/*/server.ts` | Xác thực đầu vào, quy tắc nghiệp vụ, provider và dữ liệu của từng tính năng |
| `src/lib/supabase/server.ts` | Tạo Supabase client phía server và xác thực người dùng |
| `extension/src/` | Ứng dụng Chrome MV3: background, content scripts, popup, Side Panel |
| `supabase/migrations/` | Lược đồ Postgres và chính sách RLS |

Route API gọi feature module; feature module dùng `src/lib/` và `src/types/`. Module dùng chung không phụ thuộc ngược vào feature hoặc route. `src/types/database.ts` phản ánh migrations; migration là nguồn chuẩn của lược đồ.

## Dữ liệu và quyền truy cập

Extension gọi `/api/*` qua background service worker. API dùng token người dùng với Supabase và RLS; lời gọi provider cũng đi qua API. Extension giữ cài đặt, cache và hàng đợi offline trong Chrome Storage. Trang preview dùng dữ liệu mẫu riêng trong trình duyệt, không đọc từ vựng của extension.

## Bản dựng extension

Mã nguồn nằm ở `extension/src/`; các tệp JavaScript tại gốc `extension/` là bundle sinh ra cho manifest, popup và Side Panel. Chạy `pnpm build:extension` sau khi sửa nguồn. `pnpm package:extension` đồng bộ token và icon rồi tạo gói; nguồn token là `src/styles/tokens.css`.
