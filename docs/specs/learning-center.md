# Learning Center — ổn định phần đang triển khai

## Phạm vi

Lingora cho học từ phụ đề YouTube qua extension và ôn từ đã lưu. Tài liệu Trancy là nguồn tham khảo chỉ đọc: `VID-050`–`VID-064` và `LEARN-010`, `LEARN-014`, `LEARN-030` trong `docs/trancy-rea/` là thiết kế/quan sát có nhãn riêng, không phải hành vi Lingora đã kiểm chứng.

## Hành vi dự định

- Navigation dùng chung cho `/home`, `/learning/youtube`, `/vocabs`, `/sentences`, `/books`; đánh dấu route hiện tại, dùng được trên màn hẹp và bàn phím. `/learning/podcast` và nguồn khác chưa xuất hiện như route đã hoàn thành.
- `/home` đọc thống kê thật của tài khoản: số từ, số câu, số sách, thẻ đến hạn, số lần ôn gần đây và hoạt động lưu/ôn gần đây. Không tạo streak hoặc biểu đồ giả khi chưa có dữ liệu.
- `/learning/youtube` nhúng player chính thức, đồng bộ thời gian với cue phụ đề người dùng nhập/dán ở định dạng SRT/VTT được phép dùng. Có chọn cue, phát lại, tốc độ được player hỗ trợ, chế độ gốc/dịch/song ngữ/đa ngôn ngữ; Shadowing kiểm tra transcript nhập hoặc speech transcript, Dictation che đáp án và chấm diff. Có thể lưu câu hiện tại. Không tự lấy caption của video nếu không có quyền/API hợp lệ.
- `/vocabs` hiển thị từ đã lưu, lọc theo sách, flashcard, active recall và đánh giá SM-2 với `Again/Hard/Good/Easy`. Review được lưu theo tài khoản, chống gửi lặp, và `/home` phản ánh due/activity.
- `/sentences` liệt kê, thêm và xóa câu riêng của tài khoản; giữ URL/time của nguồn nếu có. `/books` liệt kê các sách từ vựng và số từ, cho mở danh sách từ lọc theo sách. Sách rỗng vẫn được giữ trong preferences.
- API và migration mới phải xác thực người dùng qua token, RLS theo `user_id`, kiểm tra payload, và bảo vệ review idempotency theo mutation ID.
- Schema dùng tên bảng nhất quán với domain: `user_preferences`, `vocabs`, `books`, `sentences`, `reviews`. `books` là thực thể riêng để giữ sách rỗng; thao tác lưu/chuyển từ vẫn tạo sách tương ứng. Hai migration v1/v2 phải tạo được database mới và v2 phải nâng cấp được bảng tên cũ mà không xóa dữ liệu.

- Phụ đề YouTube đổi được giữa gốc, dịch, song ngữ, đa ngôn ngữ và làm mờ. Đổi chế độ hoặc ngôn ngữ khi câu đang hiện phải lấy đúng bản dịch cần thiết; kết quả cũ không được ghi đè. Tốc độ hợp lệ áp dụng cho media và không ghi lặp vô hạn vào Chrome Storage.
- Dictation che đáp án trước khi nộp, bỏ qua dấu câu và phân biệt từ thiếu, sai, thừa. Shadowing chỉ chấm độ khớp của transcript; không gọi đó là điểm phát âm/độ lưu loát nếu chưa có audio và phép đo tương ứng. Không tự điền đáp án khi người học để trống.
- Flashcard và Active Recall chỉ cho chấm một lần mỗi lần hiện thẻ. Chế độ ngược cần nghĩa thực có sẵn; khi chưa có nghĩa phải tải trước hoặc báo chưa sẵn sàng, không dùng chính từ cần đoán làm gợi ý.
- Phiên web phải khôi phục trước khi `/home` quyết định điều hướng. Đăng xuất xóa dữ liệu cục bộ kể cả khi phiên server đã hết hạn. Không để email/mật khẩu mẫu trong biểu mẫu đăng nhập.
- Liên kết ở landing chỉ dẫn đến route có thật và mô tả đúng khả năng hiện có. Asset đổi tên phải có trong bản dựng và gói extension.

## Giới hạn của MVP này

Chưa có ASR/đánh giá phát âm bằng audio, transcript tự động từ YouTube, hoặc đồng bộ lịch ôn SRS extension sang web. Trang YouTube dùng SRT/VTT do người dùng cung cấp; extension vẫn đọc caption hiện có trên trang YouTube. Podcast và nguồn khác thuộc giai đoạn sau.

## Tiêu chí chấp nhận

1. Test bắt được trường hợp dictation thêm từ thừa và đáp án trống, shadowing transcript thừa, và thay đổi ngôn ngữ khi cue không đổi.
2. Test bảo vệ asset đóng gói, route/link và hành vi phiên đăng nhập liên quan.
3. `pnpm typecheck`, `pnpm build:ext`, test extension và `pnpm build:web` chạy qua; ghi giới hạn môi trường vào báo cáo.
4. API/SQL test chứng minh tài khoản không đọc/sửa dữ liệu của tài khoản khác, review gửi lặp không tăng số lần, dashboard dùng số liệu được lưu, sách rỗng được giữ và các route/nav hoạt động.
5. YouTube cue parser test timestamp, overlap/invalid rows; player test logic cue hiện tại và câu luyện tập khi đổi chế độ. Build và HTTP smoke chứng minh các route tồn tại.
