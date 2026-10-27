# Hoàn thiện audit vòng 2

## Phạm vi

Báo cáo vòng 2 đối chiếu snapshot cũ. Những lỗi đồng bộ, thư viện câu, Deck, CJK, ngôn ngữ, route test và microphone đã được triển khai trong [audit completion](audit-completion.md); đợt này chỉ xử lý các mục còn hiện diện trong mã hiện tại.

## Hợp đồng

- Web và Extension dùng cùng quy tắc tạo ứng viên lemma cho từ điển và cùng kết quả phân tích câu khi chạy local fallback. Từ `running` và `stopped` có lemma lần lượt là `run` và `stop`; giữ thứ tự tra cứu hiện tại và giữ hình dạng kết quả API.
- Danh sách ngôn ngữ, engine dịch, locale đọc và chuyển trường settings cũ `book`/`desk` sang `deck` có một nguồn chung. Dữ liệu settings hợp lệ trước đây vẫn được đọc như cũ.
- Content script dùng stylesheet và các hàm tạo markup thuần túy ở module riêng; giao diện và thao tác của bubble giữ nguyên.
- Trang YouTube giữ việc hủy yêu cầu transcript và dọn microphone khi đổi cue/video hoặc unmount; trạng thái ghi âm được đóng gói trong hook riêng.
- CSS YouTube đang hoạt động được chuyển sang stylesheet của tính năng theo đúng thứ tự cascade. Chỉ xóa các selector của reader/SRS/inspector không còn nơi dùng.
- Giữ giới hạn tối đa 500 từ cho một request `/api/words`; chia dữ liệu gửi tới `ensure_lexemes` thành các lô tối đa 250 mục, rồi upsert vocab một lần sau khi mọi lô thành công. Không tăng giới hạn hay thay đổi schema trong đợt này.

## Tiêu chí chấp nhận

Kiểm thử tập trung chứng minh lemma/phân tích câu giống nhau giữa hai bề mặt, migration settings và import boundary; `pnpm typecheck`, test liên quan và bản dựng Web/Extension đạt. Việc chuyển CSS phải giữ nguyên nội dung và thứ tự rule; việc xóa selector phải xác minh không còn nơi sử dụng. Kiểm chứng trực quan với trình duyệt vẫn được theo dõi riêng trong `docs/STATES.md`.
