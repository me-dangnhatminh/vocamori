# Hoàn thiện luồng Lingora sau audit

## Phạm vi

Khép kín các luồng đã có trong báo cáo audit ISS-01–ISS-10 mà không thêm loại nội dung học mới. Kết quả triển khai và phần chưa kiểm chứng được ghi tại `docs/reports/audit-completion.md`.

## Hợp đồng hành vi

- Extension tải mọi trang vocab, giữ cache theo chủ tài khoản và không cho hàng đợi của tài khoản khác tác động dữ liệu đang xem. Xóa offline tạo tombstone bền vững; gửi lại đến khi API xác nhận. Review offline có mutation ID cố định và gửi vào `/api/reviews`; khi đồng bộ, SRS mới hơn được ưu tiên.
- `/learning/vocab?tab=sentences` hiển thị câu đã lưu, cho tìm, nghe, mở nguồn và xóa. Từ và câu đã lưu của một video xuất hiện ngay trong sidebar bài học mà không rời player.
- Deck được đổi tên/xóa bằng một RPC giao dịch trên server; `My words` được bảo vệ. Client có thể chuyển vocab sang Deck khác. Dữ liệu preferences có danh sách Deck được cập nhật cùng giao dịch.
- Ngôn ngữ của vocab điều khiển nhãn ôn, giọng đọc và yêu cầu dịch. Form thêm vocab cho chọn ngôn ngữ nguồn/đích trong danh sách hỗ trợ chung.
- Từ CJK được tìm khi nằm liền trong câu; từ Latin cần ranh giới chữ. Terms API gồm form của lexeme liên quan tới vocab đã lưu.
- Popup và Side Panel có đủ ngôn ngữ hỗ trợ, điều khiển đóng/đăng nhập hoạt động, và bốn chế độ luyện có bố cục cân đối. Dictation có con trỏ nhìn thấy khi sửa giữa câu. Theme được lưu và áp dụng trên web, Shadow DOM tuân theo lựa chọn hệ thống hoặc theme tường minh.

## Kiểm chứng

Test tập trung cho API, hàng đợi offline, phân trang, thuật toán khớp từ và route; typecheck và build của hai ứng dụng. Kiểm tra trình duyệt nếu môi trường cung cấp player/API thực tế, ghi rõ giới hạn nếu không.
