# Báo cáo chuyển pnpm workspace

Ngày kiểm chứng: 2026-10-25, máy phát triển Linux, pnpm 12.5.1.

Đặc tả: [monorepo.md](../specs/monorepo.md).

## Kết quả

- Web ở `apps/web`, extension ở `apps/extension`; `supabase/`, tài liệu và script Supabase ở gốc repo. Lệnh điều phối nằm trong `package.json` gốc.
- `packages/shared` chứa hình dạng Session và SavedWord được cả API web và extension dùng; kiểu Database vẫn ở web vì chỉ web dùng. `packages/design-tokens/tokens.css` là nguồn CSS duy nhất; script đồng bộ bản sao đã bỏ.
- Extension WXT hiện có được giữ nguyên, đóng gói runtime vào `apps/extension/dist/` và tạo `apps/web/public/lingora-extension.zip` trước web build. Các tệp `static/manifest.json` và HTML cũ là tham chiếu giai đoạn esbuild; manifest phát hành do WXT sinh ra.
- Hai SVG brand trong web/public và extension/public có nội dung giống nhau nhưng vẫn đặt ở hai thư mục public do hai bộ build yêu cầu; việc gộp cần thêm bước sao chép tài sản. Chưa thêm zod schema cho hợp đồng API.
- Trước khi di chuyển, gần như toàn bộ mã nguồn chưa được Git theo dõi; đã tạo một commit baseline trên nhánh `chore/monorepo` để các bước sau dùng `git mv`. Yêu cầu cũ giả định extension build bằng esbuild, nhưng baseline đã dùng WXT; giữ WXT để không đổi hành vi.

## Bằng chứng

- Xóa các thư mục `node_modules` của workspace, rồi `pnpm install --frozen-lockfile`: đạt.
- `pnpm -r typecheck`: đạt cho shared, web và extension.
- `pnpm test`: 28/28 bài đạt.
- `pnpm build:web` và `pnpm build:ext`: đạt.
- Kiểm tra manifest cùng HTML của `apps/extension/dist`: 14 tài nguyên tham chiếu đều tồn tại; cả 14 đều có trong ZIP 17 tệp.
- `pnpm exec supabase --version`, `pnpm supabase:status` và `pnpm supabase:env` chạy thành công từ gốc repo. Không in giá trị cấu hình.
- `extension.pem` được Git bỏ qua; không có PEM, CRX, ZIP, môi trường cục bộ hay `node_modules` trong tệp Git theo dõi.
