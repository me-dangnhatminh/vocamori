# Bố cục Side Panel — kết quả sửa lỗi

Ngày kiểm chứng: 2026-10-27. Đối chiếu [đặc tả extension](../specs/extension-surface.md).

## Nguyên nhân và thay đổi

Nút đóng là phần tử con trực tiếp đầu tiên của `.panel-shell`, một grid hai cột. Nó chiếm cột nội dung, đẩy `<main>` vào cột rail rộng 54 px và `<aside>` xuống hàng tiếp theo. Chuyển nút đóng vào đầu `<aside>` để grid chỉ còn hai phần tử con: `<main>` và `<aside>`. Selector và hành vi đóng của controller không đổi.

## Kiểm chứng

- `node --test tests/sidepanel-layout.test.cjs`: thất bại trước sửa với `main must occupy the first grid column`; đạt sau sửa.
- `pnpm --filter @lingora/extension typecheck` và `pnpm build:ext`: đạt.
- Chromium headless render markup React cùng CSS nguồn: tại viewport 360 px, `<main>` rộng 312 px và rail bắt đầu ở x=312; tại 500 px, `<main>` rộng 446 px và rail bắt đầu ở x=446; tại 850 px, `<main>` rộng 560 px và rail bắt đầu ở x=796. Rail luôn bắt đầu ở y=0, nút đóng nằm trong rail, và `scrollWidth` bằng viewport trong cả ba trường hợp.

## Giới hạn

Kiểm chứng trực quan dùng markup React và CSS nguồn trong harness tạm, chưa chạy controller trong ngữ cảnh Chrome extension với dữ liệu người dùng. Các phần kiểm chứng Popup/Side Panel khác trong `STATES.md` vẫn mở.
