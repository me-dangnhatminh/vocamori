# Không gian Deck và ôn từ — kết quả triển khai

Ngày kiểm chứng: 2026-10-26. Đối chiếu phần [Deck và active recall](../specs/learning-center.md) · [Wireframe](../wireframe/active-recall.html).

## Kết quả

- `/learning/vocab` có bố cục desktop hai cột và sidebar xếp dưới trên màn hẹp: thư viện Deck, chi tiết Deck và bảng từ, Setup, Activity, Details, màn ôn và màn hoàn tất. Đây là không gian hiện tại cho kho từ, Deck và active recall; page `/vocabs` đã được gỡ trong đợt tinh gọn route.
- Trang dùng Deck và vocab của tài khoản, gồm Deck rỗng. Tìm kiếm, sắp xếp, phân trang, tạo Deck, thêm và xóa vocab nối API hiện có. `/api/words` trả từng trang 500 bản ghi với `nextOffset`; client tải hết các trang cho số đếm và hàng bảng.
- Setup lưu theo Deck trên thiết bị. Phiên ôn có thứ tự SRS/tuần tự/ngẫu nhiên, phạm vi due/new/all, Flashcard, Active Recall theo câu đã lưu, Dictation bằng giọng đọc trình duyệt, Quick Quiz dùng nghĩa thật từ API dịch, giới hạn 5/10/20/tất cả và hướng EN→VI/VI→EN cho Flashcard. Danh sách ID cố định không lặp từ; review chỉ tiến khi API xác nhận, retry giữ mutation ID.
- Activity dùng `reps` và `lastReviewedAt` thật. Nghĩa Flashcard lấy qua API dịch khi cần; không có biểu đồ, lịch sử chấm chi tiết hoặc dữ liệu demo của wireframe.

## Kiểm chứng

- `pnpm --filter @lingora/web typecheck` đạt. `node --test apps/extension/tests/learning-center.test.cjs apps/extension/tests/vocabulary-api.test.cjs`: **25/25** đạt, gồm chọn hàng đợi, lọc scope, khử ID trùng và phân trang API. `node --test apps/extension/tests/workspace-boundaries.test.cjs`: **2/2** đạt. `git diff --check` đạt.
- Chromium headless với API mô phỏng: thư viện, Deck, Setup, Flashcard, Quick Quiz và bố cục mobile hiển thị không có lỗi JavaScript; mobile rộng 390 px không cuộn ngang. Tạo Deck và thêm vocab cập nhật bảng sau khi API xác nhận. Quick Quiz đưa ra nghĩa trả về từ API mô phỏng, chọn sai hiện đáp án đúng và nút đánh giá. Thử lỗi review 503 rồi retry: hai lần gửi dùng cùng mutation ID, chỉ chuyển sang màn hoàn tất sau lần lưu thành công; sidebar hiện lại khi về Deck.
- HTTP smoke dev route `/learning/vocab` trả 200. Production build `next build` trong bản sao riêng của `apps/web` (cùng mã nguồn, cấu hình và dependency, thư mục `.next` độc lập) đạt; route `/learning/vocab` có trong danh sách build. Build trực tiếp trong workspace ban đầu bị xung đột `.next` với tiến trình `next dev` đang chạy, nên đã kiểm chứng lại bằng bản sao độc lập.

## Giới hạn

Kiểm tra trình duyệt dùng API mô phỏng, chưa xác nhận thao tác với một tài khoản Supabase thật. Wireframe có sửa/xóa Deck và biểu đồ lịch sử minh họa; trang chỉ hiển thị những thao tác có API an toàn. Quick Quiz cần ít nhất hai nghĩa khác nhau và kết nối tới API dịch. Cấu hình Study Setup là cục bộ theo trình duyệt.
