# Đồng bộ từ vựng tin cậy

## Mục tiêu

Đồng bộ toàn bộ từ vựng của người dùng và giữ thao tác chưa được server xác nhận qua mất mạng, khởi động lại service worker và đổi tài khoản. Trạng thái triển khai và giới hạn hiện tại nằm trong [`STATES.md`](../STATES.md).

## Hợp đồng cần chốt trước khi triển khai

Đợt audit đã triển khai phân trang offset ổn định, tombstone xóa offline và hàng đợi review có mutation ID theo tài khoản. Các mục dưới đây vẫn là hợp đồng cần chốt cho pha đồng bộ tổng quát; offset hiện tại chưa thay thế cursor khi dữ liệu đổi giữa các trang.

1. Đọc từ vựng theo cursor, có thứ tự ổn định và đường chuyển tiếp cho client hiện tại.
2. Ghi thao tác xóa từ cloud thành tombstone gắn với chủ sở hữu khi offline; chỉ bỏ sau xác nhận của server.
3. Gán ID ổn định cho thao tác đang chờ để gửi lại không tạo hiệu ứng trùng.
4. Quy định cách giải quyết chỉnh sửa đồng thời, gồm chuyển sổ từ và sửa ngữ cảnh.
5. Lưu tiến độ hàng đợi bền vững, tách dữ liệu giữa các tài khoản.

Giữ khả năng đọc `savedWords` và `pendingPreferences` đã lưu trong Chrome Storage; migration phải chỉ rõ cách chuyển đổi, không tự xóa hoặc diễn giải lại dữ liệu cũ.

## Tiêu chí chấp nhận

- Đọc đủ dữ liệu qua nhiều trang, không bỏ sót hoặc lặp tại ranh giới cursor.
- Thao tác xóa offline và gửi lại sau lỗi hoặc khởi động lại chỉ có một kết quả trên server.
- Đổi tài khoản không gửi hàng đợi hoặc hiển thị cache của tài khoản khác.
- Xung đột chỉnh sửa được xử lý theo chính sách đã chốt và có phép kiểm tra cho lô xử lý dở, gửi trùng và sửa đồng thời.
