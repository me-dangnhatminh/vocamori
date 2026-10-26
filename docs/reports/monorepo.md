# pnpm workspace và dọn dẹp cấu trúc — kết quả

Ngày kiểm chứng: 2026-10-25, Linux, pnpm 12.5.1, nhánh `chore/monorepo`. [Đặc tả](../specs/monorepo.md).

## Kết quả

- Web ở `apps/web`, extension ở `apps/extension`; `supabase/`, tài liệu và script Supabase ở gốc. `packages/shared` chứa hợp đồng API dùng chung; kiểu Database ở web vì chỉ web sử dụng. `packages/design-tokens/tokens.css` là nguồn token CSS duy nhất.
- Giữ WXT đã có trong baseline, với manifest từ `wxt.config.ts`. Extension build vào `apps/extension/dist/`; script đóng gói giữ kiểm tra asset/credential và tạo ZIP cho web. Manifest, API/storage contract và các route không đổi khi di chuyển.
- Sau audit, xóa ba tệp WXT không còn được dùng (`static/manifest.json`, `static/popup.html`, `static/vocabulary.html`); chuyển nguyên nội dung ba CSS đang được entrypoint import sang `src/ui/` hoặc `src/content/`; bỏ hai type không dùng và `export` khỏi sáu ký hiệu nội bộ. Thêm test chặn package import app, app import app và dependency framework/browser trong shared.
- Giữ các controller `src/ui/*.js`, `src/content/*.js` vì entrypoint còn import; giữ `public/icons.js` và `lucide` vì HTML/build dùng; giữ `chrome.d.ts`, `dist/` và script copy/package vì typecheck, Load unpacked và ZIP cần. Hai bản asset trong public của hai app có cùng nội dung nhưng phục vụ hai đường dẫn riêng. `knip` đánh dấu một số mục này là thừa do không theo dõi HTML/import động.

## Audit và kiểm chứng

- Baseline trước dọn dẹp: `pnpm install`, `pnpm typecheck`, `pnpm test` **28/28**, `pnpm build:web`, `pnpm build:ext` đạt; 9 route và 17 tệp extension. `madge --circular` quét 44 tệp, không thấy vòng phụ thuộc; có 8 cảnh báo phân giải. Kết quả baseline được lưu tạm trong `.tmp/` và không commit.
- Sau chuyển workspace: cài sạch với `pnpm install --frozen-lockfile`, `pnpm -r typecheck`, `pnpm test` **28/28**, hai build đạt; 14 tài nguyên manifest/HTML đều có trong ZIP 17 tệp. Lệnh Supabase chạy từ gốc; credential, PEM, ZIP và output build không vào Git.
- Sau dọn dẹp: cài sạch, `pnpm typecheck`, `pnpm test` **30/30**, hai build, `tsc --noUnusedLocals --noUnusedParameters` của extension và `pnpm supabase:status` đạt. Manifest, danh sách 17 tệp extension và 9 route giữ nguyên so với baseline. Không còn import đường dẫn static đã xóa.

## Giới hạn

Các lượt này chưa kiểm tra tương tác extension trong Chrome, Supabase hosted hoặc dịch vụ dịch bên ngoài. Việc chuyển UI controller sang React và thay pipeline asset là công việc khác; báo cáo hiện tại chỉ ghi cấu trúc và bằng chứng của đợt 2026-10-25.
