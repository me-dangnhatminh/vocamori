# Báo cáo chuyển runtime extension sang TypeScript

Ngày kiểm chứng: 2026-10-27. [Đặc tả](../specs/extension-typescript-migration.md).

## Kết quả

- Năm module trong `src/content/` và hai controller trong `src/ui/` đã chuyển từ `.js` sang `.ts`; toàn bộ `apps/extension/src/` không còn file `.js`. Hai view React tiếp tục dùng `.tsx`.
- Icon của Popup và Side Panel được import từ `src/ui/icons.ts`. Đã bỏ script global `/icons.js`, file sinh trong `public/`, script sinh icon và dependency Lucide chỉ phục vụ bước sinh đó. Hai HTML entrypoint chỉ mount React.
- TypeScript kiểm tra mã runtime theo cấu hình workspace mà không cần `allowJs`. Các dữ liệu Chrome Storage/message được kiểm tra hoặc chuyển kiểu tại ranh giới nhận; các controller DOM hiện hữu giữ hành vi cũ.
- Bài test kiến trúc kiểm tra nguồn TypeScript và icon trong module. Bài test đóng gói kiểm tra ZIP không chứa hoặc tham chiếu `icons.js`.

## Bằng chứng

- GitNexus `query` và `impact(upstream)` dùng để rà consumer trước khi đổi; các file entrypoint/runtime từng có risk `UNKNOWN` do graph không thấy tham chiếu HTML/WXT, nên đã đối chiếu bằng tìm kiếm đường dẫn và test fixture. Sau khi index lại, `detect_changes(scope: all)` báo 34 symbol, 29 execution flows, mức `CRITICAL`; phạm vi này còn gồm các thay đổi monorepo đã có sẵn trong worktree. Không có kết quả `partial` hoặc `truncated` trong phản hồi. Graph vẫn ghi nhận giới hạn truy vết luồng, vì vậy kết quả test/build là bằng chứng chính cho entrypoint.
- `pnpm typecheck`: đạt cho toàn workspace.
- `pnpm test`: đạt, riêng extension 78/78 bài; `apps/extension/tests/workspace-boundaries.test.cjs` đạt 3/3.
- `pnpm build`: đạt cho web và bước đóng gói extension. `apps/extension/dist/` sau build không có `icons.js`; Popup và Side Panel không tham chiếu file đó.

## Giới hạn

Chưa kiểm tra trực quan Popup, Side Panel và content scripts trong Chrome thật. Mục kiểm chứng trực quan vẫn mở trong [STATES.md](../STATES.md). Script Node `.mjs`, test `.cjs` và mã JavaScript do WXT tạo trong `dist/` không thuộc phạm vi chuyển nguồn runtime.
