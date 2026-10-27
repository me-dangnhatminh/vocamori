# Kết quả triển khai audit ISS-01–ISS-10

Ngày kiểm chứng: 2026-10-27. Đối chiếu [đặc tả](../specs/audit-completion.md) và báo cáo audit do người dùng cung cấp.

## Kết quả

| Mục | Thay đổi đã triển khai |
| --- | --- |
| ISS-01, ISS-04 | Extension tải mọi trang vocab; lưu lượt ôn với mutation ID, retry qua `/api/reviews`, giữ tiến độ mới nhất khi còn review chờ; xóa offline bằng tombstone và cô lập hàng đợi/cache theo tài khoản. Chuyển Deck offline giữ từ trong hàng đợi lưu. |
| ISS-02 | Thẻ câu tại `/home` mở `/learning/vocab?tab=sentences`; thư viện câu cho tìm, nghe, mở nguồn tại timestamp và xóa. |
| ISS-03 | Test kiến trúc phản ánh sáu route web hiện hành và methods của words/Decks; bỏ hai module không còn dùng. Test cũ thực tế vẫn xanh trước đợt sửa. |
| ISS-05 | Popup/Side Panel có đủ 11 ngôn ngữ; khôi phục nút đóng, tài khoản cập nhật theo session và lưới bốn chế độ luyện cân đối. |
| ISS-06 | Form từ và phiên ôn dùng ngôn ngữ nguồn/đích đã chọn, hướng thẻ và locale đọc theo từng từ. |
| ISS-07 | Sidebar YouTube có bốn tab nội bộ; từ/câu của video được tải và hiển thị trạng thái lưu tại chỗ. |
| ISS-08 | `/api/decks` PATCH/DELETE gọi RPC giao dịch đổi tên/xóa Deck theo chủ tài khoản; web cho đổi/xóa Deck và chuyển từ, extension gửi một request thay vì vòng lặp từng từ. |
| ISS-09 | Highlight nhận diện từ Nhật/Trung liền chữ và terms API trả thêm forms của lexeme đã lưu. |
| ISS-10 | Dictation hiển thị caret để sửa giữa câu; landing có theme toggle lưu lựa chọn; Shadow DOM extension theo theme; dọn CSS của route đã xóa và gộp các quy tắc YouTube trùng. |

## Bằng chứng

- `pnpm test`: **69/69** đạt, gồm test mới cho phân trang 1001 từ, xóa offline theo tài khoản, review retry và lô review dở, API Deck và terms/forms.
- `pnpm typecheck` và `pnpm build:web` đạt; bản dựng gồm extension MV3 và 18 trang Next.js.
- Migration `20261027000000_deck_management.sql` đã chạy thử trong transaction `BEGIN`/`ROLLBACK` trên Postgres Supabase cục bộ: cú pháp, rename và delete đạt, không lưu thay đổi thử nghiệm.
- HTTP smoke trên Next production server: `/`, `/home`, `/learning`, `/learning/vocab`, `/learning/youtube`, `/learning/youtube/{id}` đều trả 200.
- `git diff --check` đạt.

## Giới hạn còn mở

- Không kiểm chứng giao diện bằng trình duyệt trong môi trường này: Playwright không tìm thấy Chrome tại `/opt/google/chrome/chrome`; không có Chromium hệ thống. Vì vậy chưa xác nhận trực quan bố cục mobile, player YouTube thật và theme/caret bằng tương tác người dùng.
- Hợp đồng đồng bộ tổng quát trong [đặc tả đồng bộ](../specs/vocabulary-sync-reliability.md) vẫn mở: offset chưa bảo đảm snapshot khi dữ liệu thay đổi giữa trang; chưa có chính sách đầy đủ cho các chỉnh sửa vocab đồng thời. Đợt này kiểm chứng các luồng cụ thể của ISS-01/ISS-04.
- SQL RPC đã được thử trên DB cục bộ trong transaction, chưa áp dụng migration lên môi trường triển khai hoặc thử end-to-end với tài khoản Supabase thật.
