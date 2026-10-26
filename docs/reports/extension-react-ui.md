# Giao diện React cho Popup và Side Panel — kết quả

Ngày kiểm chứng: 2026-10-26. Đối chiếu phần [React UI trong đặc tả extension](../specs/extension-surface.md).

## Kết quả

Popup và Side Panel render từ JSX trong `apps/extension/src/ui/react/`. Controller cũ khởi tạo sau khi React mount, giữ selector, storage, message và Chrome API hiện có. Hai template HTML thô đã được bỏ; test giao diện đọc component React đã render.

## Kiểm chứng

- `pnpm --filter @lingora/extension typecheck` và `pnpm build:ext`: đạt; WXT tạo cả trang Popup và Side Panel với React chunks.
- `node tests/highlight-style.test.cjs`: đạt trên markup React đã render.
- `node tests/extension.test.cjs`: **21/23** check đạt, bao gồm selector UI. Hai check đóng gói không spawn được `python3` từ Node (`spawnSync python3 EPERM`) trong môi trường kiểm chứng.

## Giới hạn

Chưa kiểm tra trực quan hoặc thao tác Chrome. Build và test nguồn chưa chứng minh toàn bộ hành vi trình duyệt của controller cũ.
