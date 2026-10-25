# Đồng bộ token giao diện extension

## Mục tiêu

Đồng bộ màu nền, chữ, viền, màu hành động và font của Popup cùng Side Panel với hệ token mà Next.js dùng từ `packages/design-tokens/tokens.css`.

## Phạm vi

- Chỉ thay token và giá trị màu/font liên quan trong stylesheet của Popup và Side Panel.
- Giữ nguyên markup, thứ tự điều khiển, kích thước, khoảng cách, bố cục, trạng thái và luồng tương tác.
- Popup và Side Panel dùng chung palette light/dark; token riêng của rail được ánh xạ sang màu nền phụ trong design system.
- Giữ màu trạng thái có ý nghĩa (lỗi, cảnh báo, mức độ) riêng với màu thương hiệu.

## Tiêu chí chấp nhận

- Token cơ bản trong extension lấy từ `packages/design-tokens/tokens.css`, không định nghĩa lại palette tím cục bộ.
- Nút hành động dùng màu thương hiệu và màu chữ có tương phản phù hợp.
- Không đổi HTML, JavaScript điều khiển, cấu trúc DOM, geometry hoặc hành vi.
- `pnpm build:ext` và test liên quan đến UI/architecture qua.
