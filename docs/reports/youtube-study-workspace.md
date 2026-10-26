# YouTube study workspace — báo cáo triển khai

Ngày: 2026-10-26. Đặc tả: [`../specs/youtube-study-workspace.md`](../specs/youtube-study-workspace.md).

## Nguồn tham khảo và phạm vi suy luận

Snapshot HTML người dùng gửi cho thấy cấu trúc màn Dictation của Trancy: header video, player, phụ đề đang học, thanh điều khiển câu, sidebar transcript với tab và hành động theo dòng. Nó không chứng minh logic của nút, nguồn transcript, API hay hành vi trên màn hẹp. Lingora triển khai lại những ý tưởng giao diện này bằng component, API và dữ liệu của mình; không đưa markup, class/icon hoặc nội dung transcript của Trancy vào app.

## Kết quả

- Header video gọn và ô đổi URL nằm trong menu; video TED được chọn theo ID trong iframe của snapshot. Player và transcript nằm cạnh nhau khi đủ rộng.
- Thanh điều khiển câu có previous/replay/next, loop, auto-pause, tốc độ, gợi ý Dictation và lưu câu. Cài đặt phụ đề nằm trong phần mở rộng. Nút ở ranh giới danh sách được vô hiệu hóa.
- Sidebar có mục Subtitles cùng liên kết rõ ràng đến kho Words và Sentences. Mỗi dòng transcript có timestamp để seek, nút copy và nút lưu riêng. Lưu dùng chính câu được chọn, URL video, timestamp và mutation ID giữ ổn định khi thử lại; thao tác copy/lưu không gọi seek.
- Transcript tự theo câu hiện tại. Cuộn tay tạm dừng việc tự theo và hiện nút trở về câu hiện tại. Bản dịch được tải cho câu hiện tại và hai câu kề, rồi hiển thị khi có kết quả.
- Dictation che các chữ của đáp án bằng ký hiệu theo độ dài từ, giữ dấu câu và có nút gợi ý chữ đầu; transcript không hiện đáp án trước khi chấm. Shadowing, word lookup và import SRT/VTT tiếp tục hoạt động theo luồng hiện có.

## Kiểm chứng

- `pnpm --filter @lingora/web typecheck`: đạt.
- `node tests/learning-center.test.cjs`: **16/16** đạt, gồm test mới cho mask Dictation và gợi ý một chữ đầu.
- Next.js production build: đạt trong bản sao web app tại `/tmp/lingora-web-snapshot-build-20261026/`; route `/learning/youtube` được tạo. Build trong workspace xung đột với một dev server khác đang ghi cùng `.next`, nên dùng bản sao tạm để kiểm tra mà không dừng server đó.
- `git diff --check`: đạt.

## Giới hạn

- Snapshot tĩnh không cho biết hành vi thực tế của Trancy; đây là thiết kế Lingora dựa trên cấu trúc quan sát được, chưa xác nhận tương đương Trancy.
- Môi trường Playwright không có Chrome/Chromium, nên chưa kiểm tra trực quan hoặc tương tác player thật. YouTube và API dịch/từ điển còn phụ thuộc mạng khi người dùng thao tác.
- Lingora không tự lấy phụ đề từ YouTube; người học vẫn nhập SRT/VTT được phép sử dụng. Words/Sentences trong sidebar dẫn đến kho đã lưu, chưa phải tab dữ liệu riêng cho video. Summary không xuất hiện khi chưa có nguồn tóm tắt thật.
