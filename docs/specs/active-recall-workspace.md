# Không gian Deck và ôn từ

## Mục tiêu

Thay giao diện `/learning/vocab` theo bố cục [active recall wireframe](../wireframe/active-recall.html): thanh đầu trang, thư viện Deck, chi tiết Deck và từ, sidebar cấu hình/hoạt động, phiên ôn tập tập trung; sidebar xếp dưới nội dung trên màn hẹp. Dữ liệu đến từ tài khoản Lingora, không dùng dữ liệu mẫu của wireframe.

## Hợp đồng

- Danh sách Deck gồm cả Deck rỗng từ `/api/decks`; từ vựng và SRS lấy theo các trang 500 bản ghi của `/api/words?offset=`. Có tìm kiếm, sắp xếp và phân trang tại giao diện. Liên kết `?deck=` mở chi tiết Deck tương ứng.
- Người học có thể tạo Deck, thêm từ, xóa từ qua API hiện có. Những thao tác wireframe chưa có hợp đồng lưu trữ an toàn (mô tả/chủ đề, sửa hoặc xóa Deck) không hiện như thao tác khả dụng.
- Cấu hình phiên học theo Deck được lưu cục bộ, gồm thứ tự, phạm vi due/new/all, Flashcard, Active Recall, Dictation hoặc Quick Quiz, số từ và hướng hỏi. Active Recall chỉ đưa vào phiên những từ có ngữ cảnh chứa từ được lưu. Dictation dùng giọng đọc trình duyệt nếu có. Quick Quiz chỉ khả dụng khi Deck có ít nhất hai từ cùng ngôn ngữ đích; nghĩa của câu hỏi và lựa chọn lấy từ API dịch, không dựng nghĩa mẫu.
- Phiên học chốt danh sách ID không trùng, đánh giá Again/Hard/Good/Easy qua `/api/reviews`. Lỗi lưu giữ nguyên từ, điểm đánh giá và mutation ID để retry; chỉ tiến sau khi server xác nhận. Nghĩa của flashcard lấy từ bản dịch có sẵn hoặc API dịch hiện tại. Không tự tạo nghĩa hay dữ liệu lịch sử.
- Activity hiển thị dữ liệu review thật nếu có nguồn; nếu không, chỉ hiển thị số lượt/đợt đã có từ dữ liệu SRS và giải thích giới hạn. Sidebar có thể ẩn/hiện, đổi rộng trên desktop bằng kéo hoặc phím và không tạo cuộn ngang trên mobile.

## Kiểm chứng

Typecheck, test luồng chọn phiên và API liên quan; kiểm tra giao diện desktop/mobile và các trạng thái thư viện, Deck rỗng, cấu hình, phiên học, lỗi/retry trong trình duyệt nếu môi trường xác thực sẵn có.
