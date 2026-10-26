# Deck và bố cục học YouTube

Đây là đặc tả chuẩn cho surface YouTube của Learning Center: Deck vocabulary, danh mục/màn luyện, navigation menu và card tra từ. Trạng thái triển khai được ghi trong [STATES.md](../STATES.md); bằng chứng nằm ở các [báo cáo liên quan](../reports/README.md).

## Thuật ngữ và dữ liệu

- `Deck` là nhóm vocab có tên do người học đặt, tồn tại cả khi rỗng. Giao diện dùng Deck/Decks ở `/learning/vocab`, API `/api/decks` và tham số `deck` để lọc vocab. Page `/decks` trước đây đã gỡ theo [đặc tả route và token](web-route-and-ui-tokens.md).
- Hợp đồng dữ liệu dùng `deck`, `decks`, `deckCount`, `activeDeck`, `vocabularyDecks`; cơ sở dữ liệu dùng `decks`, `vocabs.deck`, `create_deck` và các trigger tương ứng.
- Hai migration hiện có khai báo schema với `decks` và `vocabs.deck`; không thêm migration mới. Extension chuyển Chrome Storage cũ khi đọc.

## Trang YouTube

- `/learning/youtube` là danh mục video gợi ý với tiêu đề “A PLACE TO START / Try one of these videos”. Mỗi video mở trang luyện tại `/learning/youtube/{id}`.
- `/learning/youtube/{id}` theo bố cục của [wireframe](../wireframe/youtube-learning.html): header 72px, vùng video và phụ đề bên trái, transcript độc lập bên phải khoảng 36%, thanh điều khiển ở đáy vùng trái. Trên màn hẹp transcript xếp sau player. Đây là trang luyện hiện tại, nhận video ID từ route.
- Trang danh mục và trang luyện dùng chung navigation Learning Center; đường quay lại từ trang luyện dẫn đến danh mục video. Video tự nhập trong trang luyện cũng cập nhật route sang ID tương ứng.
- Một menu trong thanh điều khiển chọn Video, Shadowing, Dictation. Video có điều khiển cue và tiến trình; hai chế độ luyện dùng điều khiển nghe/ghi hoặc gợi ý và vùng nhập/chấm gắn với phụ đề.
- Giữ chức năng thật hiện có: YouTube IFrame, nguồn transcript NASA hoặc nhập tay, dịch, lưu câu/từ, tra từ, ghi âm và chấm văn bản. Các nút wireframe chỉ là mô phỏng hoặc chưa có nguồn dữ liệu không được trình bày như chức năng thật.
- Sidebar cuộn riêng; có thể đổi rộng bằng kéo hoặc phím mũi tên. Các hành động copy/lưu không seek. Điều khiển có tên truy cập và không tràn màn hẹp.
- Dùng `lucide-react` cho các biểu tượng player, cue, transcript, lưu và điều khiển sidebar; icon trang trí được ẩn khỏi tên truy cập của nút.

### Hoàn thiện màn luyện theo wireframe

- Header giữ hai tầng tên video/kênh, nút quay lại và các thao tác thực có dạng gọn; video, phụ đề và thanh điều khiển nằm trong cùng cột trái. Trên desktop cột trái và sidebar chiếm khoảng 64/36; trên màn hẹp sidebar xếp dưới, không phát sinh cuộn ngang.
- Chế độ Video có thanh tiến trình trên hàng điều khiển. Hàng dưới đặt phát/tạm dừng, chuyển cue, tự tạm dừng và thời gian bên trái; tốc độ, cài đặt phụ đề và menu chế độ ở bên phải. Shadowing/Dictation dùng hàng ba vùng với loop và số cue, các thao tác luyện chính ở giữa, cài đặt và menu ở phải.
- Dictation nhập ngay tại vùng phụ đề bằng ô nhập phủ lên gợi ý ký tự, có thể hé lộ lần lượt các từ từ đầu câu và chấm bằng phép chấm văn bản hiện có; khi chưa chấm, câu gốc và bản dịch trong transcript được che. Shadowing giữ chức năng ghi âm, nghe lại và so khớp văn bản hiện có.
- Sidebar ưu tiên danh sách cue và cuộn độc lập. Hàng tab gồm Subtitles, Words, Sentences và nguồn transcript thực. Words/Sentences dẫn đến bộ sưu tập; tab nguồn mở phần nhập transcript. Không hiển thị Summary/AI transcribe giả của wireframe.
- Trong khoảng trống trước cue đầu hoặc giữa các cue, giữ cue đầu hoặc cue gần nhất phía trước trên màn học. Sau khi chấm Shadowing, kết quả tự cuộn vào vùng nhìn thấy.

### Navigation menu

- Header danh mục video và màn luyện giữ bố cục hiện tại; nút navigation mở menu dọc gọn thay cho navigation ngang. Menu vẫn dùng được trên màn hẹp và không làm thay đổi chiều cao header hoặc đẩy nội dung.
- Menu liệt kê Home, Learning, YouTube và Review bằng cùng route/icon với navigation Learning Center; trang hiện tại được đánh dấu. Tài khoản và Sign out nằm ở cuối menu, tách khỏi các đích điều hướng.
- Click ngoài, Escape, chọn đích và Sign out đều đóng menu; Escape trả focus về nút mở. Link và nút có focus rõ ràng, vùng bấm phù hợp cho cảm ứng.

### Card tra từ

- Bấm một từ ở phụ đề hoặc dòng transcript hiện hành mở card sát từ đó. Card luôn nằm trong viewport, không bị player/transcript cắt; khi thiếu chỗ bên dưới thì mở phía trên. Card cập nhật vị trí khi nội dung, viewport hoặc vùng cuộn thay đổi.
- Card ngắn ưu tiên từ gốc, phát âm nếu có, bản dịch theo ngôn ngữ đích và thao tác lưu. Phần chi tiết mở định nghĩa tiếng Anh, từ loại, ví dụ và câu ngữ cảnh khi có, theo thứ bậc của card tra từ extension nhưng dùng token tối của Learning Center.
- Trạng thái đang tra, rỗng, lỗi và đã lưu rõ ràng. Escape, nút đóng và bấm ngoài đóng card; nút đóng/Escape đưa focus về từ đã bấm. Bấm từ khác chuyển card sang từ mới. Không đổi hợp đồng API, đường dẫn lưu từ hoặc phát video.

## Kiểm chứng

- Typecheck, test extension và test SQL qua; route/API mới hoạt động và dữ liệu còn nguyên sau khi đổi schema trực tiếp trong database cục bộ, không thêm migration.
- Kiểm tra bố cục và thao tác chính ở desktop/mobile trong trình duyệt.
- `/learning/youtube` hiển thị danh mục; chọn video, mở trực tiếp `/learning/youtube/{id}`, đổi video và quay lại danh mục đều dùng đúng route.
- Kiểm tra menu ở desktop/mobile, gồm vị trí, trạng thái hiện tại, điều hướng, đóng bằng Escape/click ngoài và không tràn ngang.
- Kiểm tra card lookup ở desktop/mobile, hai vị trí phụ đề/transcript, chi tiết mở/đóng, viewport và cuộn.
