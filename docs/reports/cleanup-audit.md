# Audit dọn dẹp monorepo

Ngày 2026-10-25. Baseline trên nhánh `chore/monorepo`, working tree sạch: `pnpm install`, `pnpm typecheck`, `pnpm test` (28/28), `pnpm build:web`, `pnpm build:ext` đều qua. Manifest, 9 route và danh sách 17 tệp extension được lưu cục bộ trong `.tmp/cleanup-baseline-*` để đối chiếu; `.tmp/` không được commit.

`pnpm dlx knip` tìm 1 tệp, 1 devDependency, 3 export và 4 exported type có vẻ thừa. `pnpm dlx madge --circular --extensions ts,tsx,js` quét 44 tệp, không thấy vòng phụ thuộc (8 cảnh báo phân giải). One-off `tsc --noUnusedLocals --noUnusedParameters`: web và shared qua; extension báo một type không dùng tại `src/background/index.ts:25`.

| Đường dẫn | Phân loại | Bằng chứng và giới hạn |
| --- | --- | --- |
| `apps/extension/static/manifest.json`, `static/popup.html`, `static/vocabulary.html` | Delete | Không được WXT entrypoints, script build/package hay test đọc; manifest phát hành lấy từ `wxt.config.ts`; hai HTML phát hành lấy từ `entrypoints/*/index.html`. Tài liệu cũ chỉ nhắc chúng như lịch sử. Chỉ xóa sau khi so manifest và file list. |
| `apps/extension/static/{popup,vocabulary,web-content}.css` | Move | Cả ba được `entrypoints/` import trực tiếp; chuyển về `src/ui/` để `static/` chỉ còn đồ cũ cần xóa. Giữ nguyên byte nội dung CSS. |
| `apps/extension/src/content/*.js`, `src/ui/*.js`, `src/ui/*-markup.html` | Keep | WXT entrypoints import toàn bộ; test cũng thực thi controller. Việc chuyển UI JS sang React là giai đoạn sau. |
| `apps/extension/public/icons.js`, `scripts/generate-extension-icons.mjs`, `lucide` | Keep | Hai HTML entrypoint tải `/icons.js`; `prebuild` sinh file này từ `lucide`. Knip không theo dõi tham chiếu HTML và import động nên kết quả unused là false positive. |
| `apps/extension/src/shared/chrome.d.ts` | Keep | Khai báo `chrome` và hàm icon toàn cục cho TS/JS hiện tại; chưa có `@types/chrome` trong package. Xóa sẽ làm typecheck lỗi. |
| `apps/extension/dist/`, `scripts/copy-output.mjs`, `scripts/package_extension.py` | Keep | `dist/` là đường dẫn Load unpacked trong README, nguồn ZIP có kiểm tra credential và được test đọc. Thay bằng `wxt zip` cần giữ được xác thực gói và đường dẫn tiêu thụ; chưa có bằng chứng tương đương. `dist/` đã bị ignore, không được track. |
| `apps/web/public/lingora-extension.zip`, `.output/`, `.wxt/`, `dist/`, `*.tsbuildinfo` | Keep ignore | Tất cả đã có rule trong `.gitignore` và không được Git track. ZIP là sản phẩm của web prebuild. |
| Logo và app icon trong `apps/web/public/assets/` cùng bản trong `apps/extension/public/` | Keep | Các tệp dùng chung có SHA-256 giống hệt nhưng hai app phục vụ bằng đường dẫn riêng; đổi tên theo bố cục/mục đích mà vẫn giữ cả hai bản runtime. Có thể xét pipeline copy khi cần. |
| `packages/shared/src/index.ts` | Keep | Đã chứa `Session` và `SavedWord`; cả web và extension nhập type này, nên không phải stub. Chưa thấy DB row type được extension dùng; giữ `apps/web/src/types/database.ts` tại web. |
| `apps/extension/src/features/vocabulary/background.ts` export `pendingWords`, `queueWord`, `updateWordCache`; exported types trong dictionary, site-rules, shared/types | Merge | Knip báo không có import ngoài module. Giữ hàm/type vì được dùng nội bộ, chỉ bỏ `export` sau khi kiểm tra import toàn repo. |
| `apps/extension/src/background/index.ts` `ResponseCallback` | Delete | One-off tsc xác nhận type không được dùng. |
| `apps/web/src/features/*/server.ts`, `src/app/api/*/route.ts`, `src/lib/supabase/server.ts` | Keep | Route đã mỏng và delegate; chỉ một module đọc biến môi trường Supabase. Không có cấu trúc trùng đáng chuyển. |
| `apps/extension/tests/src-architecture.test.cjs` | Keep | Test hiện kiểm hợp đồng route, quyền truy cập DB và token CSS hiện tại; tên gây hiểu nhầm nhưng assertion không kiểm layout pre-WXT. Nên bổ sung boundary test thay vì xóa intent. |

Các mục xóa/di chuyển trong bảng là ứng viên theo audit, chưa được coi là đã kiểm chứng cho tới khi install, typecheck, test và hai build qua sau thay đổi. Không đọc tệp môi trường hoặc migration.
