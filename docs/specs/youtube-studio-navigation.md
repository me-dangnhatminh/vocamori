# Điều hướng trong YouTube Studio

## Hành vi

- Header danh mục video và màn luyện giữ bố cục hiện tại, nhưng nút điều hướng mở một menu dọc gọn thay cho toàn bộ navigation ngang. Nút có icon menu và tên rõ nghĩa; trên màn hẹp vẫn truy cập được.
- Menu liệt kê Home, Learning, YouTube, Review bằng cùng route và icon với navigation Learning Center; trang hiện tại được đánh dấu. Tài khoản và Sign out nằm ở cuối menu, tách khỏi các đích điều hướng.
- Menu nằm sát nút mở, không làm thay đổi chiều cao header hoặc đẩy nội dung. Click ngoài, Escape, chọn một đích và Sign out đều đóng menu; Escape trả focus về nút. Link và nút có focus rõ ràng, vùng bấm đủ dùng bằng cảm ứng.

## Kiểm chứng

Typecheck, build và test ranh giới import. Trong Chromium, mở menu ở cả hai trang YouTube trên desktop và mobile, kiểm tra kích thước/vị trí menu, trạng thái hiện tại, điều hướng, đóng bằng Escape/click ngoài và không tràn ngang.
