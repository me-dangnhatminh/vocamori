# Card tra từ trong YouTube Studio

## Hành vi

- Bấm một từ ở phụ đề đang học hoặc dòng transcript hiện hành mở card sát chính từ đó. Card luôn nằm trong viewport, không bị cột transcript hay vùng player cắt; khi thiếu chỗ bên dưới thì mở phía trên. Card cập nhật vị trí khi nội dung đổi kích thước, viewport đổi kích thước hoặc vùng cuộn di chuyển.
- Card ngắn ưu tiên từ gốc, phát âm nếu từ điển có, bản dịch theo ngôn ngữ đích và thao tác lưu. Phần Chi tiết mở định nghĩa tiếng Anh, từ loại, ví dụ và câu ngữ cảnh khi có, theo thứ bậc của card tra từ extension nhưng dùng token tối của Learning Center.
- Trạng thái đang tra, rỗng, lỗi và đã lưu rõ ràng. Escape, nút đóng và bấm ngoài đóng card; nút đóng/Escape đưa focus về từ đã bấm. Bấm từ khác chuyển card sang từ mới. Không đổi hợp đồng API, đường dẫn lưu từ hoặc phát video.

## Kiểm chứng

Phép tái hiện trong Chromium đo khoảng hở giữa từ bấm và card, kiểm tra desktop/mobile, hai vị trí phụ đề và transcript, chi tiết mở/đóng, viewport và cuộn. Typecheck, build và test ranh giới import qua.
