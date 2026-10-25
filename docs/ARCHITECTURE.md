# Kiến trúc hiện tại

## Ranh giới

| Thành phần | Trách nhiệm |
| --- | --- |
| `apps/web/src/app/` | Trang Next.js và các route `/api/*` |
| `apps/web/src/features/*/server.ts` | Xác thực đầu vào, quy tắc nghiệp vụ, provider và dữ liệu của từng tính năng |
| `apps/web/src/lib/supabase/server.ts` | Tạo Supabase client phía server và xác thực người dùng |
| `apps/extension/src/` | Ứng dụng Chrome MV3: background, content scripts, popup, Side Panel |
| `packages/shared/` | Kiểu dữ liệu hợp đồng API được cả web và extension dùng |
| `packages/design-tokens/` | Nguồn token CSS dùng chung |
| `supabase/migrations/` | Lược đồ Postgres và chính sách RLS |

Route API gọi feature module; feature module dùng `apps/web/src/lib/` và `apps/web/src/types/`. Module dùng chung không phụ thuộc ngược vào feature hoặc route. `apps/web/src/types/database.ts` phản ánh migrations; migration là nguồn chuẩn của lược đồ.

## Dữ liệu và quyền truy cập

Extension gọi `/api/*` qua background service worker. API dùng token người dùng với Supabase và RLS; lời gọi provider cũng đi qua API. Extension giữ cài đặt, cache và hàng đợi offline trong Chrome Storage. Trang preview dùng dữ liệu mẫu riêng trong trình duyệt, không đọc từ vựng của extension.

## Bản dựng extension

Mã nguồn nằm ở `apps/extension/src/` và `entrypoints/`. Bản WXT hiện có tạo Chrome MV3 trong `apps/extension/dist/`; `pnpm build:ext` tạo bản này, còn `pnpm package:extension` tạo ZIP tải về tại `apps/web/public/`. Token CSS được import trực tiếp từ `packages/design-tokens/tokens.css`. Vercel dùng Root Directory `apps/web`; `supabase/` và script Supabase ở gốc repo.
