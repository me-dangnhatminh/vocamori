# Chuyển mã nguồn extension sang TypeScript

## Mục tiêu

Ưu tiên `.ts` và `.tsx` cho mã nguồn runtime của `apps/extension`, giữ nguyên hợp đồng API/Chrome Storage, manifest, giao diện và cơ chế content script hiện có.

## Phạm vi

- Chuyển helper, content script và controller Popup/Side Panel trong `src/` từ `.js` sang `.ts`; dùng kiểu DOM, message và hợp đồng từ `@lingora/shared` ở các ranh giới phù hợp. Các React markup hiện có tiếp tục dùng `.tsx`.
- Thay icon global `public/icons.js` bằng module TypeScript được controller Popup/Side Panel import; hai file HTML giữ vai trò mount React.
- Cập nhật import, test, script đóng gói, cấu hình TypeScript và tài liệu hiện trạng. Script build `.mjs` chạy trực tiếp bằng Node có thể giữ `.mjs` nếu cần cho tooling.
- Không đưa React DOM vào content script web chỉ để thay thao tác quét và highlight DOM.

## Tiêu chí chấp nhận

- `apps/extension/src/` không còn file `.js` và package không cần `allowJs` để typecheck mã nguồn runtime.
- Popup, Side Panel, web content script, YouTube content script và icon vẫn được build/đóng gói; không còn dependency vào `/icons.js` global.
- Test ranh giới workspace, `pnpm typecheck`, `pnpm test` và `pnpm build` đạt; GitNexus `detect_changes(scope: all)` được chạy và đối chiếu các reference mà graph không phân giải.
