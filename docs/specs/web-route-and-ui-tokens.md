# Tinh gọn route và đồng bộ giao diện web

## Phạm vi

- Xóa page `/vocabs`, `/sentences`, `/decks`; truy cập trực tiếp ba URL này trả 404. Giữ API và dữ liệu từ/câu/Deck. Các link nội bộ, menu, CTA và điểm quay lại dẫn tới route còn tồn tại. Kho Deck và từ nằm ở `/learning/vocab`.
- Rà soát các page còn lại: `/`, `/home`, `/learning`, `/learning/youtube`, `/learning/youtube/{id}`, `/learning/vocab`. Giữ bố cục và chức năng hiện có. Phần Learning Center dùng chung token nền, surface, text, border, accent, typography, focus và trạng thái tương tác; landing dùng biến thể sáng của cùng hệ token.
- Biểu tượng chức năng dùng `lucide-react` đã có trong web với nét và kích thước nhất quán; bỏ ký tự Unicode dùng làm icon chính. Icon trang trí có `aria-hidden`; điều khiển chỉ có icon vẫn có tên truy cập.
- Trên các page còn lại, không có link chết, không mất chức năng review, xem video, lưu từ/câu, xem số liệu. Số câu đã lưu vẫn hiện ở dashboard; trang danh sách câu riêng được gỡ theo yêu cầu.

## Kiểm chứng

Typecheck, build web, kiểm tra link nội bộ và route HTTP (route còn lại 200; ba route đã xóa 404). Kiểm tra desktop/mobile trong trình duyệt với dữ liệu tài khoản hoặc API mô phỏng: header, nút chính, card, sidebar, tab, focus và không tràn ngang.
