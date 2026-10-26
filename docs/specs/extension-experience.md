# Trải nghiệm dịch và cài đặt extension

## Mục tiêu

Các trường hợp trong ảnh người dùng ngày 2026-10-25: highlight trên trang không khớp preview/cài đặt, bản Load unpacked báo “Translation unavailable”, card dịch không kéo được, popup và trang settings khó quét và quá dài. Các thay đổi giữ manifest/quyền MV3 và đường dẫn API; tính năng lưu câu offline thêm storage key `pendingSentences` và message đồng bộ riêng.

## Hành vi dự định

- Một lựa chọn `highlightStyle` và `highlightColor` áp dụng như nhau cho từ đã lưu và từ gợi ý trên trang; preview settings dùng cùng quy tắc hiển thị.
  - `annotation` (Marker): nền tint, gạch chân và dấu annotation theo màu đã chọn.
  - `color` (Color): chữ màu, nền tint và trọng lượng chữ vừa đậm.
  - `opacity` (Soft): nền wash nhẹ theo màu đã chọn, với độ mờ hiện tại.
  - `underline` (Underline): gạch chân theo màu đã chọn.
  - `bold` (Bold): chữ đậm theo màu đã chọn.
  - `text-color` (Text color): chỉ đổi màu chữ, không thêm nền hay độ đậm.
  - Color picker luôn khả dụng. Đổi kiểu hoặc màu cập nhật cùng giá trị trong preview và các highlight hiện có.
- Highlight của người đã đăng nhập lấy **toàn bộ từ gốc** từ API qua các lô chỉ chọn cột `word`, không lấy context hay nghĩa. Danh sách từ này có cache theo tài khoản và được cập nhật sau save/delete; khi hover/mở từ mới gọi dịch và từ điển. Tìm từ trên trang phải xét cả từ sau mốc 500. Danh sách chi tiết trong Side Panel vẫn dùng luồng riêng; thiết kế cursor, xóa offline và giải quyết xung đột thuộc đặc tả đồng bộ tin cậy.
- Xóa từ đã lưu trực tiếp trên trang gửi từ gốc đã chuẩn hóa tới API để xóa đúng bản ghi của người dùng, kể cả khi bản ghi nằm sau trang 500 của danh sách chi tiết.
- Nếu API origin không kết nối được, card dịch báo rõ origin cần chạy/kiểm tra thay vì thông báo lỗi provider chung. Lỗi provider giữ lời nhắc thử lại. Thời hạn request từ extension đủ cho hai provider chạy fallback theo timeout server; không thêm provider hoặc khóa API.
- Card dịch văn bản được chọn có vùng kéo trên header, bỏ qua nút thao tác, luôn nằm trong viewport; lần chọn văn bản mới vẫn đặt card cạnh vùng chọn. Nút dịch/đóng và nội dung vẫn hoạt động sau khi kéo.
- Khi `autoTranslateSelection` bật, cụm nhiều từ được dịch ngay sau khi chọn; một từ đơn, kể cả khi vùng chọn kèm dấu câu bao quanh, chỉ hiện icon Lingora và chỉ dịch sau khi người dùng bấm icon. Khi setting tắt, cả cụm lẫn từ đơn đều chờ thao tác bấm icon. Cập nhật setting trong popup phải có hiệu lực trên tab đang mở.
- Thao tác dịch câu dùng biểu tượng thương hiệu Lingora ở nút nổi cạnh vùng chọn và nút dịch trên card, với tên truy cập “Translate selected text”; nút toolbar card có nền/trạng thái tương tác đủ rõ. Sau khi dịch cụm/câu thành công, card có nút “Save sentence” lưu câu gốc, bản dịch, cặp ngôn ngữ và URL trang hiện tại. Việc lưu hoạt động khi chưa đăng nhập hoặc không có mạng: ghi vào hàng đợi local của extension, đồng bộ lên Learning Center `/sentences` sau đăng nhập và khi mạng trở lại. Hàng đợi gắn với tài khoản để không nhập dữ liệu giữa các tài khoản, giữ mutation ID để retry không tạo bản trùng, và UI phân biệt “Saved sentence” với “Saved locally”. Không hiện nút lưu câu với tra cứu từ đơn hoặc trước khi bản dịch sẵn sàng.
- Mọi lựa chọn nhiều từ dùng cùng card dịch câu rộng (header Lingora, toolbar, vùng câu gốc/bản dịch và lưu câu), bất kể độ dài; card tra từ đơn giữ bố cục từ vựng riêng. Setting `autoTranslateSelection` chỉ đổi thời điểm dịch, không đổi loại card.
- Popup Chrome có nhóm điều khiển chính nhìn thấy ngay; mục nâng cao và tài khoản có thể mở khi cần. Settings Side Panel nhóm Website access và Highlight appearance, có preview rõ ràng, nhãn dễ hiểu và focus state. Các input/ID hiện tại giữ nguyên để không đổi lưu trữ.
- Side Panel có ba đích rõ ràng: trang hiện tại, sổ từ và cài đặt. Thanh điều hướng biểu tượng nằm ở mép phải, mỗi nút có tên truy cập và trạng thái đang chọn; nút đóng tách khỏi nhóm tab. Trang hiện tại ưu tiên số từ, quyền dùng trên website và danh sách từ tìm thấy. Sổ từ giữ tìm kiếm/quản lý deck. Cài đặt hiển thị các nhóm dưới dạng hàng tóm tắt, mở chi tiết khi cần; trạng thái lưu hiện tại vẫn thấy được. Chuyển tab không làm mất nội dung hay giá trị biểu mẫu, và không đổi storage keys, message types hoặc API.
- Card tra một từ trên trang chỉ hiện từ gốc, phát âm, bản dịch và các thao tác chính. Nút **Chi tiết** mở chế độ xem riêng, rộng hơn, chứa định nghĩa tiếng Anh, nguồn từ điển và câu ngữ cảnh; nút quay lại đưa về card ngắn. Chế độ chi tiết không biến mất khi rời chuột khỏi card mở từ hover hoặc cuộn nội dung bên trong, và vẫn đóng được bằng nút đóng hoặc nhấp ngoài. Nút đánh dấu đã biết, lưu từ và đóng dùng cùng một kiểu icon và có nhãn truy cập. Card mở từ thao tác chọn và từ hover dùng cùng bố cục. Trạng thái tải/lỗi và nút thử lại phải còn rõ ràng.

## Tiêu chí chấp nhận

- Test tái hiện lỗi API không kết nối, ngân sách timeout fallback, truy xuất >500 từ gốc, style highlight và kéo card qua; `pnpm typecheck`, `pnpm test`, `pnpm build:ext`, `pnpm build:web` qua.
- Color picker luôn khả dụng với sáu kiểu; preview Settings và highlight DOM hiển thị cùng một kết quả cho từng kiểu.
- Kiểm tra trực quan popup và Side Panel ở kích thước hẹp; manifest và quyền không đổi.
- Kiểm tra Side Panel ở chiều rộng 360–500 px: ba tab, thanh biểu tượng, nút đóng, danh sách từ dài, hàng cài đặt mở/đóng và điều hướng bàn phím; không có tràn ngang hoặc điều khiển bị che.
- Kiểm tra card tra từ ở viewport hẹp với bản dịch, nhiều định nghĩa và ngữ cảnh dài; card ngắn không chứa định nghĩa/ngữ cảnh; bấm Chi tiết, quay lại, phát âm, lưu/đánh dấu từ và kéo card vẫn hoạt động.
- Kiểm tra lựa chọn `word`, `word,`, `(word)` và cụm nhiều từ với `autoTranslateSelection` bật/tắt; từ đơn không gửi request trước khi bấm icon, setting đổi khi tab mở áp dụng ngay.
- Kiểm tra icon/nhãn dịch ở card cụm ngắn và dài; sau khi dịch thành công, lưu câu gửi đúng text/ngôn ngữ/URL và xử lý lỗi đăng nhập/API có thể thử lại.
- Kiểm tra lưu câu khi chưa đăng nhập, retry đồng bộ sau sign-in/network online và cách ly hàng đợi giữa hai tài khoản.
- Kiểm tra câu ngắn và dài đều mở card dịch rộng; từ đơn vẫn mở card tra từ và setting tự dịch chỉ đổi thời điểm gửi request.
