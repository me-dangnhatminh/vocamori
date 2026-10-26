# Learning experience — báo cáo triển khai

Ngày: 2026-10-26. Đặc tả: [`../specs/learning-experience.md`](../specs/learning-experience.md).

## Kết quả

- `/home` có phân cấp rõ hơn cho hành động tiếp theo, số liệu account thật, tiến độ và hoạt động gần đây. `/learning` là hub chọn hình thức học, liên kết đến YouTube và phiên ôn từ.
- `/learning/vocab` dùng chung dữ liệu và review API với `/vocabs`, nhưng thêm bước cấu hình sách, từ đến hạn, cách luyện và độ dài phiên 5/10/20 từ. Danh sách phiên cố định theo ID, không lặp một từ trong cùng phiên. Kết quả được chấm và lưu bằng mutation ID như luồng cũ.
- `/learning/youtube` mở sẵn video TED trong snapshot tham khảo, có thêm hai video BBC Learning English với thumbnail YouTube và ô nhập URL khác. Khu học gồm player, phụ đề song ngữ và bảng transcript có timestamp, tự cuộn theo câu hiện tại trừ khi người dùng đang cuộn tay. Khi chưa nhập SRT/VTT, giao diện hiển thị trạng thái rỗng và hướng dẫn import. Từ trong câu hiện tại tra nghĩa qua API hiện có và có thể lưu vào sách “YouTube”; hộp từ đóng bằng Escape và trả focus. Shadowing, Dictation, lưu câu và các điều khiển cue cũ được giữ lại.
- Navigation, README và kiến trúc được cập nhật cho các route mới. Danh sách gợi ý là danh sách biên tập nhỏ, không phải gợi ý cá nhân hóa hoặc transcript tự tải từ YouTube.
- Bố cục tham khảo ảnh người dùng và các mục `[OBS]`/`[DESIGN]` trong `docs/trancy-rea/`; đây là thiết kế Lingora, chưa xác nhận tương đương hành vi Trancy đang chạy.

## Kiểm chứng

- `pnpm --filter @lingora/web typecheck`: đạt.
- `pnpm --filter @lingora/web exec next build`: đạt sau khi chuyển cache `.next` cũ ra `/tmp`; bước đóng gói extension của `pnpm build:web` đã đạt trước đó.
- `pnpm --filter @lingora/extension test`: **55/55** đạt, gồm test mới cho danh sách phiên ôn không lặp và lọc đúng từ đến hạn.
- HTTP smoke bản build cuối: `/home`, `/learning`, `/learning/vocab`, `/learning/youtube` đều trả **200**.
- `git diff --check`: đạt.

## Giới hạn

- Môi trường không có Chrome/Chromium nên chưa chạy được kiểm tra tương tác và chụp ảnh trực quan bằng Playwright. Cần kiểm tra player YouTube thật, click từ, import transcript và bố cục màn hẹp trong trình duyệt.
- Nội dung video và thumbnail phụ thuộc YouTube; không có phụ đề tự động. Người học cần cung cấp SRT/VTT được phép dùng.
