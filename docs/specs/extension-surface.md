# Extension surface

Đây là đặc tả chuẩn cho asset, theme, React UI và trải nghiệm Popup/Side Panel/content script của extension. Trạng thái kiểm chứng nằm trong [STATES.md](../STATES.md); bằng chứng chi tiết nằm ở các [báo cáo extension](../reports/README.md).

## Asset thương hiệu

Tên file logo thể hiện bố cục hoặc mục đích sử dụng. Việc đổi tên không đổi nội dung hình, cách phục vụ asset hay giao diện sản phẩm.

| Tên | Nội dung / mục đích |
| --- | --- |
| `lingora-logo-stacked-with-tagline.svg` | Lockup xếp dọc gồm biểu tượng, wordmark và tagline |
| `lingora-logo-horizontal.svg` | Lockup ngang gồm biểu tượng và wordmark |
| `lingora-app-icon.svg` | App icon dạng vector |
| `lingora-app-icon.png` | App icon dạng raster dùng ở metadata và manifest extension |

Asset web tiếp tục được phục vụ dưới `/assets/`; asset extension tiếp tục được chép vào gốc gói extension bởi WXT. Hai thư mục `public` vẫn độc lập.

### Ràng buộc asset

- Cập nhật mọi tham chiếu runtime, manifest, HTML, metadata, kiểm tra và script đóng gói cùng tên file.
- Giữ nguyên đường dẫn tương đối của asset trong từng ứng dụng ngoài basename được đổi.
- ZIP extension và output MV3 phải chứa tên app icon và logo ngang mới.

## Theme và UI

### Theme

- Đồng bộ màu nền, chữ, viền, màu hành động và font của Popup cùng Side Panel với token từ `packages/design-tokens/tokens.css`.
- Chỉ thay token và giá trị màu/font liên quan; giữ markup, thứ tự điều khiển, kích thước, khoảng cách, bố cục, trạng thái và luồng tương tác.
- Popup và Side Panel dùng chung palette light/dark; token riêng của rail được ánh xạ sang màu nền phụ trong design system.
- Màu trạng thái có ý nghĩa (lỗi, cảnh báo, mức độ) giữ riêng với màu thương hiệu.

### React UI

- Cả Popup và Side Panel render từ JSX trong WXT React entrypoint; entrypoint không import HTML thô hoặc dùng `dangerouslySetInnerHTML`.
- Giữ nhãn, nội dung, class, ID, `data-*`, thuộc tính truy cập và giá trị biểu mẫu mặc định để controller/CSS tiếp tục hoạt động.
- Giữ Chrome API, storage key, message type, API contract, quyền manifest và tên trang output.
- Controller khởi tạo sau khi React mount; các cập nhật DOM trực tiếp vẫn nằm trong bề mặt đã mount ở giai đoạn chuyển tiếp.
- Dependency React chỉ nằm trong `apps/extension`; không đổi ranh giới package.

## Trải nghiệm và hành vi

Các thay đổi giữ manifest/quyền MV3 và đường dẫn API. Storage key `pendingSentences` và message đồng bộ riêng phục vụ lưu câu offline.

- Một lựa chọn `highlightStyle` và `highlightColor` áp dụng như nhau cho từ đã lưu và từ gợi ý trên trang; preview settings dùng cùng quy tắc hiển thị. Các kiểu gồm `annotation`, `color`, `opacity`, `underline`, `bold` và `text-color`.
- Highlight của người đã đăng nhập lấy toàn bộ từ gốc từ API qua các lô chỉ chọn cột `word`; cache theo tài khoản được cập nhật sau save/delete. Tìm từ trên trang xét cả từ sau mốc 500.
- Xóa từ đã lưu trên trang gửi từ gốc đã chuẩn hóa tới API để xóa đúng bản ghi của người dùng.
- Nếu API origin không kết nối được, card dịch báo rõ origin cần chạy/kiểm tra; lỗi provider giữ lời nhắc thử lại. Timeout cho phép provider fallback hoạt động.
- Card dịch văn bản được chọn có vùng kéo trên header, bỏ qua nút thao tác, luôn nằm trong viewport. Lần chọn mới đặt card cạnh vùng chọn.
- Khi `autoTranslateSelection` bật, cụm nhiều từ dịch ngay sau khi chọn; từ đơn chờ người dùng bấm icon. Khi tắt, cả hai đều chờ thao tác.
- Lưu câu dùng `/api/sentences`, hỗ trợ hàng đợi local khi chưa đăng nhập hoặc offline, retry sau sign-in/network online, cách ly theo tài khoản và mutation ID chống trùng.
- Lựa chọn nhiều từ dùng card dịch câu rộng; card tra từ đơn giữ bố cục từ vựng riêng. Card tra từ có trạng thái tải/lỗi, chi tiết, phát âm, lưu và đánh dấu đã biết.
- Popup có nhóm điều khiển chính nhìn thấy ngay; mục nâng cao và tài khoản mở khi cần. Side Panel nhóm Website access và Highlight appearance, có preview, focus state và ba đích: trang hiện tại, sổ từ, cài đặt.
- Side Panel đặt nội dung chính ở cột đầu của lưới hai cột; rail điều hướng, kể cả nút đóng, nằm trọn trong cột thứ hai.
- Chuyển tab không làm mất nội dung hoặc giá trị biểu mẫu; không đổi storage keys, message types hoặc API.

## Tiêu chí chấp nhận

- Mọi tham chiếu runtime dùng tên asset chuẩn; output MV3/ZIP chứa asset đúng.
- Token extension lấy từ design tokens, không định nghĩa lại palette cục bộ.
- Typecheck và WXT build biên dịch được hai bề mặt JSX; không import markup raw hoặc render `dangerouslySetInnerHTML`.
- Test selector/hành vi giữ ID, settings contract, manifest, quyền và output hiện có.
- `pnpm build:ext`, `pnpm build:web` và test liên quan qua.
- Kiểm tra API origin lỗi, timeout fallback, truy xuất hơn 500 từ, highlight, kéo card, lưu câu offline/retry và cách ly tài khoản.
- Kiểm tra Popup/Side Panel ở chiều rộng 360–500 px: tab, focus, danh sách dài, hàng cài đặt, không tràn ngang.
