# Báo cáo cải thiện theo kiểm toán kỹ thuật

Ngày: 2026-10-27. [Đặc tả](../specs/technical-audit-improvements.md).

## Kết quả triển khai

- Shadowing được cấp microphone cùng origin; refresh phân biệt phiên hết hạn với lỗi mạng/dịch vụ. Practice chốt hàng đợi theo Deck, đi hết phiên và dùng Cloze theo ngữ cảnh thực.
- Migration thêm nghĩa và phiên âm, RPC upsert theo chủ tài khoản và thời gian, cursor ổn định, chỉ số due/new, cùng cơ chế giữ Deck rỗng khi preferences cũ đồng bộ. API và các màn lưu, tìm, sửa, xuất từ đã nối với dữ liệu này; câu cũng được tải qua nhiều trang.
- Extension đồng bộ Deck, cách ly bản ghi lỗi 400 trong `rejectedSyncItems`, giữ hàng đợi lỗi tạm thời và tách chỉnh sửa theo tài khoản. Web đọc/ghi preferences theo user; phụ đề extension tách từ CJK, lưu tự dừng và áp dụng cỡ chữ.
- Sidebar YouTube có bốn cột và thao tác nghe/xóa; header Deck dùng logo và menu đóng bằng Escape/click ngoài. Highlight gom mutation trong frame và nối text node tại các phần tử cha bị ảnh hưởng. Bộ giới hạn theo tiến trình bảo vệ các route; khóa SiliconFlow của server cần token hợp lệ. Giới hạn transcript được hiển thị khi có thay thế.

## Bằng chứng

- `pnpm test`, `pnpm typecheck`, `pnpm build:web` và kiểm tra ranh giới workspace đạt. Bộ kiểm thử bổ sung bao gồm phân trang, sửa từ giữ SRS, lỗi auth, rate limit, khóa SiliconFlow, CJK, preferences, review, cách ly lỗi 400, retry offline và đổi tài khoản.
- Tất cả migration chạy trên container PostgreSQL riêng; `supabase/tests/learning_center.sql` chạy với rollback thành công, gồm RLS, review idempotent, due/new, từ cũ không ghi đè dữ liệu mới, Deck rỗng và RPC không ghi sang tài khoản khác. Không dừng container của dự án khác đang chiếm cổng Supabase mặc định.
- Chromium headless với API giả: refresh 503 vẫn giữ phiên; mở Deck và gửi PATCH chỉnh nghĩa; sidebar YouTube có bốn cột. Extension load unpacked với dữ liệu cục bộ: chọn Deck A, chấm lần lượt `alpha`, `beta`, `gamma`, kết thúc phiên và không lấy thẻ Deck B. Gọi route auth cục bộ quá 30 lần trả 429 và `Retry-After`.
- GitNexus `explain` với PDG không báo finding ở module dịch; kết quả graph có giới hạn và không chứng minh không có lỗ hổng. `git diff --check` đạt.

## Giới hạn còn mở

- Chưa áp dụng migration lên Supabase của môi trường triển khai; cần áp dụng migration trước khi triển khai API phụ thuộc các cột/RPC mới.
- Chưa kiểm chứng microphone trên Vercel, video YouTube thật, đồng bộ giữa hai thiết bị với Supabase thật, và các tương tác giao diện còn lại trong trình duyệt thật. Kiểm chứng Chromium ở trên dùng dữ liệu/API giả và extension offline.
- Rate limit trong bộ nhớ chỉ có hiệu lực trên từng tiến trình; không phải quota tập trung giữa các instance và phụ thuộc header IP từ hạ tầng. Cần limiter phân tán/trusted proxy nếu triển khai nhiều instance hoặc yêu cầu chống lạm dụng mạnh.
- Bản ghi lỗi được giữ riêng và báo số lượng trong Side Panel; chưa có giao diện chỉnh sửa/khôi phục bản ghi trong vùng cách ly. Các test API mới bao phủ các tình huống chính, không khẳng định bao phủ 100% mọi nhánh.
