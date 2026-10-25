# Dọn dẹp monorepo không đổi hành vi

Ngày 2026-10-25, nhánh `chore/monorepo`. Đối chiếu [audit](cleanup-audit.md) và [đặc tả monorepo](../specs/monorepo.md). Baseline trước sửa: 28 test, 9 route, 17 tệp bản dựng extension.

- Xóa 3 tệp WXT không dùng: `static/manifest.json`, `static/popup.html`, `static/vocabulary.html`. Chuyển nguyên byte 3 CSS đang dùng vào `src/ui/` hoặc `src/content/`; cập nhật 3 import.
- Xóa 2 type declaration không dùng và bỏ `export` khỏi 6 ký hiệu chỉ được dùng nội bộ. Web dùng `import type` rõ ràng cho hai hợp đồng đã có trong `@lingora/shared`.
- Không chuyển thêm code vào packages: `Session` và `SavedWord` đã là type chung; DB type chỉ có consumer web. Thêm 2 test chặn package→app, app→app và framework/browser dependency trong shared.
- Giữ `src/ui/*.js` và `src/content/*.js` do WXT gọi trực tiếp; giữ `public/icons.js` cùng `lucide` do HTML và bước build sử dụng. Knip chỉ còn 2 false positive này.
- Giữ `dist/`, script copy và script đóng gói vì Chrome Load unpacked, test và ZIP web đang dùng; bộ đóng gói kiểm tra asset/credential. Giữ hai cặp SVG trùng byte vì hai app phục vụ URL riêng. Giữ `chrome.d.ts` vì typecheck cần.
- `pnpm install --frozen-lockfile` sau khi tạm chuyển `node_modules`, `pnpm typecheck`, `pnpm test` (30/30), `pnpm build:web`, `pnpm build:ext` đều qua. One-off `tsc --noUnusedLocals --noUnusedParameters` của extension qua. `madge --circular` quét 44 tệp, không thấy vòng phụ thuộc.
- Manifest bản dựng giống hệt baseline, gồm permissions, host_permissions, content_scripts, web_accessible_resources. Danh sách 17 tệp extension và cả 9 dòng Next route table giống hệt baseline. Không có generated output/ZIP nào được Git track; không còn import tới các đường dẫn static đã xóa.
- `pnpm supabase:status` từ gốc repo trả exit code 0; không in cấu hình. Chưa kiểm thử tương tác extension với Chrome, Supabase hosted hoặc dịch vụ dịch ngoài trong lượt dọn dẹp này.
- Theo sau: chuyển controller UI vanilla JS (485 dòng) sang React và bổ sung test tương tác, ước lượng 3–5 ngày; cân nhắc schema runtime cho API, lint/CI, và dedupe asset khi có pipeline giữ nguyên URL/ZIP validation.
