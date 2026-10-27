# Lingora

Lingora là nguyên mẫu học ngoại ngữ gồm trang Next.js và tiện ích Chrome Manifest V3. Tiện ích hiển thị phụ đề song ngữ trên YouTube, dịch văn bản được chọn, tra từ và lưu từ vựng theo ngữ cảnh. Người dùng đăng nhập có thể đồng bộ từ vựng và tùy chọn qua API Next.js và Supabase.

Learning Center có `/home` với số liệu thật, `/learning` để chọn hình thức học, `/learning/vocab` để quản lý Deck và phiên ôn cách quãng, `/learning/youtube` để chọn video, và `/learning/youtube/{id}` để luyện từ transcript. API `/api/words`, `/api/sentences` và `/api/decks` vẫn phục vụ dữ liệu; các page cũ `/vocabs`, `/sentences` và `/decks` đã bị gỡ. Trang YouTube mở sẵn hai video NASA có transcript VTT được biên tập kèm theo; các video khác cần người học nhập SRT/VTT hoặc văn bản có mốc thời gian. Có thể xem, sửa và lưu transcript trong trình duyệt theo tài khoản trước khi luyện. Ứng dụng không tự tải phụ đề từ YouTube cho URL bất kỳ. Phạm vi nguồn học hiện tại chỉ gồm YouTube và dịch phần văn bản được chọn trên trang HTTP(S). Trang giới thiệu dùng dữ liệu mẫu riêng trong trình duyệt. Xem [trạng thái và giới hạn](docs/STATES.md) để biết việc chưa hoàn tất.

Workspace gồm `apps/web` (Next.js), `apps/extension` (WXT), `packages/shared` (type hợp đồng API đang được app dùng), `packages/shared-candidate` (bản shared mới để kiểm chứng riêng), `packages/design-tokens` (CSS token đang được app dùng) và `packages/ui` (package UI đang được kiểm chứng độc lập, chưa được app import). Extension khai báo các entrypoint mỏng trong `entrypoints/`; logic nằm trong `src/features/`, helper dùng chung trong `src/shared/`, controller và stylesheet giao diện trong `src/ui/`. Package không import từ app, app không import trực tiếp từ app khác.

## Chạy tại máy

Cần Node.js 20.9+, phiên bản pnpm khai báo trong [`package.json`](package.json), Docker và Chrome.

```sh
pnpm install --frozen-lockfile
pnpm supabase:start
pnpm dev:web
```

`pnpm dev:web` ghi URL và khóa publishable của Supabase cục bộ vào `apps/web/.env.local`. Để thử tiện ích:

1. Chạy `pnpm build:ext` (WXT tạo `.output/chrome-mv3/` rồi copy sang `dist/` cho Chrome và bước đóng gói).
2. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** và trỏ tới [`apps/extension/dist/`](apps/extension/dist/).
3. Bật phụ đề của YouTube để xem bản dịch; dùng popup hoặc Side Panel để tra cứu và quản lý từ.

## Kiểm tra và đóng gói

```sh
pnpm typecheck         # Kiểm tra kiểu toàn workspace
pnpm test              # Kiểm tra web, extension và các package có test
pnpm build:web         # Đóng gói extension và build Next.js
pnpm build:ext         # Chỉ build extension
pnpm package:extension  # Chỉ tạo gói extension
pnpm --filter @lingora/ui typecheck  # Kiểm tra kiểu package UI
pnpm --filter @lingora/ui test       # Chạy test package UI
pnpm --filter @lingora/shared-candidate typecheck  # Kiểm tra kiểu shared thử nghiệm
pnpm --filter @lingora/shared-candidate test       # Chạy test shared thử nghiệm
```

Các lệnh Supabase khác nằm trong [`package.json`](package.json). `pnpm supabase:reset` xóa dữ liệu cục bộ.

## Triển khai

1. Áp dụng các migration trong [`supabase/migrations/`](supabase/migrations/) theo thứ tự tên tệp và bật đăng nhập email/password trong dự án Supabase.
2. Đặt `SUPABASE_URL` và `SUPABASE_PUBLISHABLE_KEY` cho ứng dụng Next.js theo [`.env.example`](.env.example).
3. Khi đóng gói cho domain riêng, đặt `EXTENSION_API_ORIGIN` thành origin HTTPS của API rồi chạy `pnpm build:web`. Gói extension tải từ trang sản phẩm.

Trên Vercel, đặt **Root Directory** là `apps/web`. Bản build web gọi lệnh ở gốc workspace để tạo `apps/web/public/lingora-extension.zip` trước khi chạy Next.js.

Lệnh build trên Vercel sẽ từ chối gói extension nếu API vẫn trỏ về localhost. Mã extension không chứa khóa service role. Dịch thuật dùng Google Translate hoặc MyMemory qua API Next.js; tra nghĩa tiếng Anh dùng Free Dictionary API. Chất lượng và khả dụng phụ thuộc các dịch vụ này.

Schema mới có hai phiên bản: `20261025000000_core_v1.sql` và `20261026000000_learning_center.sql`. Khi nâng cấp database đã ghi lịch sử các migration cũ `20261025000001` hoặc `20261025000002`, đánh dấu **chỉ những phiên bản đã áp dụng** là `reverted` trong bảng lịch sử bằng `supabase migration repair` trước `db push`; thao tác này chỉ sửa lịch sử migration. V2 đổi tên bảng và chuyển dữ liệu tại chỗ. Database cục bộ của repo đã được nâng cấp và kiểm tra giữ nguyên dữ liệu. Không chạy `supabase:reset` để nâng cấp database có dữ liệu.

## Tài liệu

Xem [bản đồ tài liệu và quy ước](docs/README.md). Lingora là dự án độc lập, không liên kết với Trancy hoặc các nhà cung cấp dịch vụ nêu trên.
