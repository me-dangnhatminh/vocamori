# Lingora

Lingora là nguyên mẫu học ngoại ngữ gồm trang Next.js và tiện ích Chrome Manifest V3. Tiện ích hiển thị phụ đề song ngữ trên YouTube, dịch văn bản được chọn, tra từ và lưu từ vựng theo ngữ cảnh. Người dùng đăng nhập có thể đồng bộ từ vựng và tùy chọn qua API Next.js và Supabase.

Learning Center có `/home` với số liệu thật, `/learning` để chọn hình thức học, `/learning/vocab` để quản lý Deck và phiên ôn cách quãng, `/learning/youtube` để chọn video, và `/learning/youtube/{id}` để luyện từ transcript. API `/api/words`, `/api/sentences` và `/api/decks` vẫn phục vụ dữ liệu; các page cũ `/vocabs`, `/sentences` và `/decks` đã bị gỡ. Trang YouTube mở sẵn hai video NASA có transcript VTT được biên tập kèm theo; các video khác cần người học nhập SRT/VTT hoặc văn bản có mốc thời gian. Có thể xem, sửa và lưu transcript trong trình duyệt theo tài khoản trước khi luyện. Ứng dụng không tự tải phụ đề từ YouTube cho URL bất kỳ. Phạm vi nguồn học hiện tại chỉ gồm YouTube và dịch phần văn bản được chọn trên trang HTTP(S). Trang giới thiệu dùng dữ liệu mẫu riêng trong trình duyệt. Xem [trạng thái và giới hạn](docs/STATES.md) để biết việc chưa hoàn tất.

Workspace gồm `apps/web` (Next.js), `apps/ext` (WXT), `packages/shared` (hợp đồng dữ liệu và logic thuần túy dùng chung) `packages/ui` (token CSS, asset và component React cơ bản) và `packages/learning-ui` (giao diện học tập dùng chung). Extension khai báo các entrypoint mỏng trong `entrypoints/`; logic nằm trong `src/features/`, adapter Chrome/API trong `src/platform/`, controller và stylesheet giao diện trong `src/ui/`. Package không import từ app, app không import trực tiếp từ app khác.

## Chạy tại máy

Cần phiên bản Bun khai báo trong [`package.json`](package.json), Docker và Chrome. Bộ test Web dùng Vitest trên Node.js 22.18 trở lên trong dòng 22 hoặc Node.js 24.11 trở lên.

```sh
bun install --frozen-lockfile
bun run supabase:start
bun run dev
```

`bun run dev` ghi URL và khóa publishable của Supabase cục bộ vào `apps/web/.env.local` rồi khởi động Web. Để thử tiện ích:

1. Chạy `bun run build:ext` để WXT tạo bản Extension, hoặc `bun run dev:ext` để WXT theo dõi thay đổi.
2. Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** và trỏ tới `apps/ext/.output/chrome-mv3/`.
3. Bật phụ đề của YouTube để xem bản dịch; dùng popup hoặc Side Panel để tra cứu và quản lý từ.

## Kiểm tra và đóng gói

```sh
bun run check                     # Kiểm tra tài liệu, cấu hình Vercel và kiểu toàn workspace
bun run test                      # Build Extension và chạy test toàn workspace
bun run build                     # Build Web và đóng gói Extension với API origin HTTPS
bun run build:ext                 # Build Extension để nạp vào Chrome
bun run package:ext --dev         # Tạo ZIP thử nghiệm dùng API cục bộ
bun run format:check package.json # Kiểm tra định dạng file được chỉ định
bun run format package.json       # Định dạng file được chỉ định
```

Để chạy riêng một workspace, dùng `bun run --filter @lingora/ui test` hoặc thay `test` bằng `typecheck`.

Dùng `bun run typecheck:tests` để kiểm tra kiểu cho test và script trình duyệt. Chạy `bun run test:browser:layout` để kiểm tra layout Chromium hoặc `bun run test:browser:phase2a` để chạy smoke test với Supabase cục bộ.

Gulp điều phối `check`, `test` và `test:browser:phase2a`. Dùng `bun run gulp --tasks` để xem các bước của từng lệnh.

Các lệnh Supabase khác nằm trong [`package.json`](package.json). `bun run supabase:reset` xóa dữ liệu cục bộ.

## Triển khai

Vercel build Preview từ nhánh PR và deploy Production từ `main`. GitHub Actions kiểm tra tài liệu, kiểu dữ liệu, test, gói Chrome extension và schema trên Supabase cục bộ. Tích hợp Supabase Marketplace cấp biến kết nối cho web. Sau khi bật tích hợp GitHub ở Supabase, `main` cũng là nguồn cho các migration production.

Cấu hình project Vercel nằm trong [`infra/vercel/project.json`](infra/vercel/project.json), cấu hình build trong [`apps/web/vercel.json`](apps/web/vercel.json). Đặt **Root Directory** là `apps/web`; bản build Web tạo `artifacts/lingora-extension.zip` trước khi chạy Next.js. Đường dẫn tải trên Web vẫn là `/lingora-extension.zip`. Chạy `bun infra/vercel/sync.ts` để xem chênh lệch cấu hình khi cần. Xem [runbook triển khai](docs/operations/runbook.md#4-packaging--production-deployment-vercel--supabase) để thiết lập kết nối lần đầu và kiểm tra sau deploy.

Lệnh đóng gói phát hành yêu cầu API HTTPS trong mọi môi trường. Khi build cục bộ, đặt `EXTENSION_API_ORIGIN` thành origin HTTPS của API. ZIP thử nghiệm từ `bun run package:ext --dev` nằm trong `apps/ext/.output/`. Mã extension không chứa khóa service role. Dịch thuật dùng Google Translate hoặc MyMemory qua API Next.js; tra nghĩa tiếng Anh dùng Free Dictionary API. Chất lượng và khả dụng phụ thuộc các dịch vụ này.

Schema được quản lý bằng các migration theo thứ tự trong [`supabase/migrations/`](supabase/migrations/). Với tính năng cần schema mới, merge migration tương thích trước, đợi Supabase báo đã áp dụng rồi mới merge mã ứng dụng. Khi nâng cấp database đã ghi lịch sử các migration cũ `20261025000001` hoặc `20261025000002`, đánh dấu **chỉ những phiên bản đã áp dụng** là `reverted` trong bảng lịch sử bằng `supabase migration repair` trước `db push`; thao tác này chỉ sửa lịch sử migration. V2 đổi tên bảng và chuyển dữ liệu tại chỗ. Không chạy `supabase:reset` để nâng cấp database có dữ liệu.

## Tài liệu & Quản trị AI-First

Xem [bản đồ tài liệu và quy ước](docs/README.md) hoặc truy cập trực tiếp [Trung tâm Đăng ký Tài liệu (`docs/INDEX.md`)](docs/INDEX.md):

- **Hướng dẫn cho AI Agent**: [`AGENTS.md`](AGENTS.md) và [`CLAUDE.md`](CLAUDE.md)
- **Hiến chương Kỹ thuật & Quản trị AI**: [`docs/constitution.md`](docs/constitution.md)
- **Trạng thái hiện tại & Giới hạn**: [`docs/STATES.md`](docs/STATES.md)
- **Sản phẩm & Yêu cầu**: [`docs/product/vision.md`](docs/product/vision.md), [`docs/product/glossary.md`](docs/product/glossary.md), [`docs/product/requirements.md`](docs/product/requirements.md)
- **Kiến trúc & Dữ liệu**: [`docs/architecture/overview.md`](docs/architecture/overview.md), [`docs/architecture/data-model.md`](docs/architecture/data-model.md), [`docs/architecture/decisions/`](docs/architecture/decisions/ADR-000-template.md)
- **Hợp đồng Giao tiếp (OpenAPI & Schemas)**: [`docs/contracts/README.md`](docs/contracts/README.md)
- **Đặc tả Tính năng (`FEAT-001`..`FEAT-007`)**: [`docs/INDEX.md#4-feature-specification-index`](docs/INDEX.md#4-feature-specification-index)
- **Vận hành, Truy vết & Xung đột**: [`docs/operations/runbook.md`](docs/operations/runbook.md), [`docs/operations/ai-workflow.md`](docs/operations/ai-workflow.md), [`docs/operations/traceability.md`](docs/operations/traceability.md), [`docs/operations/conflicts.md`](docs/operations/conflicts.md)

Lingora là dự án độc lập, không liên kết với sản phẩm tham khảo hoặc các nhà cung cấp dịch vụ nêu trên.
