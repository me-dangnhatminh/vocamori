# Learning Center — báo cáo kiểm chứng

Ngày: 2026-10-26. Đặc tả: [`../specs/learning-center.md`](../specs/learning-center.md).

## Kết quả

- Navigation dùng chung cho `/home`, `/learning/youtube`, `/vocabs`, `/sentences`, `/books`; liên kết Learning Center trên landing mở đăng nhập và đưa người dùng đến đúng trang đã chọn. Home lấy số từ, câu, sách, thẻ đến hạn, lượt ôn và hoạt động từ database.
- YouTube web dùng IFrame player với transcript SRT/VTT do người học cung cấp, chọn/phát lại/loop/auto-pause cue, tốc độ player hỗ trợ, phụ đề một/đa ngôn ngữ, Shadowing bằng transcript và Dictation che đáp án. Extension thêm lưu câu và sửa đồng bộ ngôn ngữ, tốc độ, che đáp án.
- `/vocabs` có flashcard, active recall, chấm `Again/Hard/Good/Easy`, lưu lịch ôn và cho retry cùng mutation ID khi request lỗi. `/sentences` lưu/xóa câu; `/books` giữ cả sách rỗng.
- Schema chuẩn gồm `user_preferences`, `vocabs`, `books`, `sentences`, `reviews` trong hai migration v1/v2. V2 đổi tên bảng cũ, giữ dữ liệu, chuyển danh sách sách cũ và áp dụng RLS. API tiếp tục giữ hợp đồng `/api/words` cho extension hiện tại.

## Kiểm chứng

- `pnpm -r typecheck`: đạt.
- `pnpm build:ext`: đạt; `pnpm --filter @lingora/extension test`: **53/53** đạt.
- `pnpm build:web`: đạt sau khi bỏ cache Next.js lỗi; route build có đủ 5 màn Learning Center và API mới.
- `supabase/tests/learning_center.sql`: đạt trên database mới và database cục bộ; kiểm tra RLS đọc/ghi, review idempotent, thống kê, sách rỗng, sách tự sinh và xóa sách qua preferences. V1 + V2 cũng chạy trên database tạm; V2 chạy trên schema cũ có vocab/preferences và giữ dữ liệu.
- Database Supabase cục bộ nâng cấp tại chỗ; trước/sau vẫn có **2 tài khoản, 4 vocab**. HTTP smoke production: 5 route trả 200; API không có token trả 401.

## Giới hạn đã xác minh

- Không chạy được kiểm tra tương tác bằng trình duyệt vì môi trường không có Chrome/Chromium. Build, test logic và HTTP smoke đã chạy; thao tác player thực tế với video YouTube vẫn cần kiểm tra trong trình duyệt.
- Trang web không tự tải transcript YouTube; người học nhập SRT/VTT. Shadowing so khớp transcript, chưa chấm phát âm từ audio. YouTube CC do người xem bật có thể hiện trong iframe khi Dictation; giao diện nhắc tắt CC.
- Lịch SRS trong extension còn cục bộ, chưa đồng bộ với lịch ôn web. Podcast và nguồn học khác chưa triển khai.
- Database đã áp dụng migration cũ `20261025000001`/`20261025000002` cần sửa lịch sử migration trước `db push` theo [`README.md`](../../README.md); V2 nâng cấp dữ liệu tại chỗ.
