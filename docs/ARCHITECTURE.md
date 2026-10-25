# Kiến trúc hiện tại

## Ranh giới

| Thành phần | Trách nhiệm |
| --- | --- |
| `apps/web/src/app/` | Trang Next.js và các route `/api/*` |
| `apps/web/src/features/*/server.ts` | Xác thực đầu vào, quy tắc nghiệp vụ, provider và dữ liệu của từng tính năng |
| `apps/web/src/lib/supabase/server.ts` | Tạo Supabase client phía server và xác thực người dùng |
| `apps/extension/entrypoints/` | Khai báo WXT cho background, hai content scripts, popup và Side Panel; chỉ nối vào logic |
| `apps/extension/src/features/` | Logic extension theo tính năng; `src/content/` và `src/ui/` chứa controller/stylesheet đang được entrypoint dùng |
| `apps/extension/src/shared/` | Adapter API, Chrome Storage, messaging và type riêng của extension |
| `packages/shared/` | Kiểu dữ liệu hợp đồng API được cả web và extension dùng |
| `packages/design-tokens/` | Nguồn token CSS dùng chung |
| `supabase/migrations/` | Lược đồ Postgres và chính sách RLS |

Route API gọi feature module; feature module dùng `apps/web/src/lib/` và `apps/web/src/types/`. `packages/shared` chứa hợp đồng `Session`, `SavedWord`, `SavedSentence` và kiểu cue luyện tập được cả hai app dùng, không phụ thuộc Chrome, Next hoặc React DOM. Package không import app; app không import app khác. `apps/web/src/types/database.ts` chỉ phục vụ web và phản ánh migrations; migration là nguồn chuẩn của lược đồ. Test `workspace-boundaries.test.cjs` kiểm ranh giới import.

## Dữ liệu và quyền truy cập

Extension gọi `/api/*` qua background service worker. API dùng token người dùng với Supabase và RLS; lời gọi provider cũng đi qua API. Extension giữ cài đặt, cache và hàng đợi offline trong Chrome Storage. Vocab chờ đồng bộ nằm trong `savedWords`; câu chờ đồng bộ nằm trong `pendingSentences`, gắn owner ID và giữ mutation ID để retry idempotent. Hàng đợi được thử đồng bộ sau đăng nhập, khi trang tải và khi kết nối mạng trở lại. Trang preview dùng dữ liệu mẫu riêng trong trình duyệt, không đọc từ vựng của extension.

Hai migration v1/v2 tạo `user_preferences`, `vocabs`, `books`, `sentences`, `reviews`. V2 đổi tên các bảng cũ tại chỗ và đưa sách từ vocab/preferences sang `books`; trigger đồng bộ tên sách khi lưu/chuyển vocab và khi extension sửa danh sách sách trong preferences. `review_vocab` lưu lịch ôn có mutation ID chống gửi lặp; `learning_overview` tổng hợp dữ liệu tài khoản cho `/home`. Cả bảng và RPC đều ràng buộc người dùng hiện tại. Thuật ngữ domain nằm trong [`../GLOSSARY.md`](../GLOSSARY.md).

Navigation Learning Center dùng chung cho `/home`, `/learning/youtube`, `/vocabs`, `/sentences`, `/books`. Trang YouTube điều khiển IFrame player và đồng bộ với cue SRT/VTT người dùng cung cấp; extension đọc cue hiện hữu trên trang YouTube. Hai luồng dùng chung các kiểu hợp đồng và phép chấm trong `packages/shared`, không dùng chung DOM controller.

## Bản dựng extension

`pnpm build:ext` chạy WXT để tạo `.output/chrome-mv3/`, rồi copy sang `apps/extension/dist/` cho Chrome Load unpacked và bộ đóng gói có kiểm tra asset/credential. `pnpm package:extension` tạo ZIP tải về tại `apps/web/public/`; `pnpm build:web` gọi bước đóng gói trước Next build. Manifest phát hành do `wxt.config.ts` tạo. Token CSS được import trực tiếp từ `packages/design-tokens/tokens.css`. Vercel dùng Root Directory `apps/web`; `supabase/` và script Supabase ở gốc repo.
