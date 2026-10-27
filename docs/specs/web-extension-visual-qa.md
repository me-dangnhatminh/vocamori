# QA trực quan web và extension

## Phạm vi

- Kiểm tra giao diện web (landing, dashboard, thư viện Deck, phiên học, danh mục và bài học YouTube) và extension (Popup, Side Panel, Practice, Settings, card tra từ) bằng Chromium với viewport desktop và màn hẹp phù hợp.
- Ghi ảnh vào `docs/qa/`, ghi rõ dữ liệu giả, trạng thái offline và các trường hợp chưa có bằng chứng runtime; không dùng tài khoản hoặc dữ liệu thực trong ảnh.
- Điều khiển chính có thể đọc và thao tác, không bị cắt hoặc tràn ngang ngoài chủ ý; nội dung, trạng thái và lỗi phải phù hợp với đặc tả hiện hành.
- Với lỗi tái hiện được, sửa theo phạm vi nhỏ nhất và chạy lại tình huống tái hiện, kiểm thử liên quan cùng typecheck hoặc build phù hợp. Không đánh dấu luồng tích hợp thật hoặc microphone là đã kiểm chứng nếu chỉ chạy fixture.
- Dashboard hiển thị năm chỉ số trên cùng một hàng desktop; ở màn hẹp, chỉ số cuối trải rộng hàng cuối và các hàng có đường phân cách. Logo Deck dễ nhìn trên nền tối giống navigation Learning Center.
- Popup không tràn ngang ở chiều rộng từ 360 px; nhãn tab, trạng thái và nút chữ trong Side Panel dùng màu chữ dễ đọc trên nền sáng/tối, thanh lọc không cắt nội dung khi xuống dòng.
