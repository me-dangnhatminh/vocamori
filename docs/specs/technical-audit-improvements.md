# Cải thiện theo kiểm toán kỹ thuật

## Phạm vi

Triển khai theo kế hoạch kiểm toán: bảo vệ phiên và microphone; hàng đợi Practice; lưu nghĩa và phiên âm; thống nhất chỉ số SRS; CRUD từ/Deck; đồng bộ tin cậy; preferences và phụ đề; giao diện YouTube; highlight DOM; bảo vệ API và kiểm thử. Các mục chưa triển khai phải tiếp tục được ghi là còn mở trong trạng thái và báo cáo.

## Hợp đồng cho đợt đầu

- Shadowing được yêu cầu microphone từ origin hiện tại. Phiên lưu cục bộ chỉ bị xóa khi refresh trả 400 hoặc 401; lỗi mạng và lỗi server giữ phiên để thử lại. Phiên không có thời hạn phải được refresh trước khi dùng.
- Practice chốt danh sách trong Deck được chọn khi bắt đầu phiên hoặc đổi chế độ/Deck, ưu tiên từ đến hạn, nếu không có thì dùng các từ trong Deck. Mỗi lượt chấm đi tới thẻ kế tiếp trong danh sách đã chốt và kết thúc sau thẻ cuối; thay đổi storage không được làm thay đổi thứ tự phiên. Cloze chỉ che từ trong ngữ cảnh thực bằng `maskWordInContext`; khi không có ngữ cảnh hợp lệ phải thông báo rõ.
- Sidebar YouTube có bốn cột tab.
- Lỗi refresh từ dịch vụ xác thực chỉ được coi là phiên hết hạn khi phản hồi là lỗi xác thực; lỗi dịch vụ hoặc mạng phải trả lỗi tạm thời.
- Phụ đề extension dùng phân đoạn chung cho ngôn ngữ CJK, lưu lựa chọn tự dừng từ nút và phím tắt, và áp dụng cỡ chữ `sm`, `md`, `lg` từ storage.

Các hợp đồng còn lại cần được đối chiếu với mã, đặc tả đồng bộ hiện có và dữ liệu cũ trước khi triển khai; không coi đề xuất trong báo cáo là bằng chứng runtime.

## Từ vựng và đồng bộ

- `translation` và `phonetic` thuộc bản ghi từ theo tài khoản, giới hạn lần lượt 500 và 120 ký tự; các client cũ không gửi trường này vẫn hoạt động. Chỉnh sửa từng phần giữ ID và trạng thái SRS.
- Ghi đồng bộ theo `(user_id, lexeme_id, target_language_code)` bằng RPC có xác thực; dữ liệu cũ không ghi đè dữ liệu mới hơn, và dữ liệu rỗng không xóa trường có nội dung. Các chỉnh sửa chủ ý dùng PATCH.
- Phân trang từ và câu theo `saved_at` giảm dần, `id` tăng dần, với cursor chứa nguyên timestamp database và UUID; offset cũ vẫn được hỗ trợ. Không làm tròn timestamp vì độ chính xác dưới mili giây có thể gây sót bản ghi.
- Preference Deck cũ có thể thêm Deck nhưng không tự xóa Deck; thao tác xóa phải đi qua API Deck.
- Hàng đợi chỉ cô lập bản ghi sau HTTP 400; bản ghi bị từ chối được lưu riêng kèm chủ sở hữu để tránh mất dữ liệu. Lỗi mạng, 401, 429, 5xx và đổi tài khoản giữ hàng đợi để thử lại.
- Từ chờ lưu được đối chiếu theo danh tính lexeme/ngôn ngữ đích; xóa theo ID không được ẩn từ cùng mặt chữ nhưng khác bản ghi.
- Preference lưu offline trước đăng nhập được tài khoản đăng nhập đầu tiên nhận; thay đổi khi đã đăng nhập nằm trong hàng đợi riêng của tài khoản đó, được ghi trước khi gửi và không chuyển sang tài khoản khác.

## Bảo vệ API

- Giới hạn yêu cầu theo IP và route trong từng tiến trình: auth 30/phút, dịch và từ điển 120/phút; vượt ngưỡng trả 429 cùng Retry-After. Đây là giới hạn best effort theo instance, không thay thế bộ giới hạn phân tán tại hạ tầng.
- Khóa SiliconFlow của server chỉ được dùng khi token người dùng hợp lệ; client vẫn có thể cung cấp khóa riêng và request khác dùng các provider miễn phí.

## Preferences

- Web tải preferences theo tài khoản, lưu cache riêng từng user và dùng mặc định khi offline. Thay đổi được gửi tuần tự qua PATCH; lỗi được báo cho người dùng và không làm lộ cache tài khoản khác. Ngôn ngữ transcript đã lưu hoặc biên tập được ưu tiên hơn ngôn ngữ mặc định.
- Lưu transcript cho biết số slot đã dùng và cảnh báo khi bản cũ nhất bị thay thế tại giới hạn tám bản.
- Highlight gom các mutation trong cùng frame; khi gỡ highlight, chỉ nối các text node trong phần tử cha bị ảnh hưởng, tránh thay đổi toàn bộ DOM của trang chủ.
- Sidebar bài học cho phép nghe và xóa từ/câu thuộc video, cập nhật giao diện sau khi server xác nhận.
