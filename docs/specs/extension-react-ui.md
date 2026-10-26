# Giao diện React cho Popup và Side Panel

## Mục tiêu

Dựng markup của Popup và Side Panel bằng JSX trong WXT React entrypoint, giữ hành vi và hợp đồng giao diện hiện có.

## Ràng buộc tương thích

- Cả hai giao diện render từ JSX; entrypoint không import HTML thô hoặc dùng `dangerouslySetInnerHTML`.
- Giữ nhãn, nội dung, class, ID, `data-*`, thuộc tính truy cập và giá trị biểu mẫu mặc định để controller/CSS tiếp tục hoạt động.
- Giữ Chrome API, storage key, message type, API contract, quyền manifest và tên trang output.
- Controller khởi tạo sau khi React mount; các cập nhật DOM trực tiếp vẫn nằm trong bề mặt đã mount ở giai đoạn chuyển này.
- Dependency React chỉ nằm trong `apps/extension`; không đổi ranh giới package.

## Tiêu chí chấp nhận

- Typecheck và WXT build biên dịch được cả hai bề mặt JSX.
- Không entrypoint nào import `*-markup.html?raw` hoặc render bằng `dangerouslySetInnerHTML`.
- Test selector/hành vi đọc markup React đã render và giữ ID/hợp đồng settings hiện có.
- Entry point, CSS, manifest và asset đóng gói không đổi.
