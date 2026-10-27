# QA trực quan web và extension

Ngày 27/10/2026, Chromium headless chạy web với API/session fixture và extension MV3 được nạp vào profile riêng. Ảnh và dữ liệu mẫu được liệt kê tại [docs/qa](../qa/README.md). Viewport web: desktop 1440 × 900, mobile 390 × 844; Popup 360 × 760; Side Panel 400 × 820. Có ảnh theme sáng và tối của extension.

## Lỗi quan sát và sửa

- Dashboard có năm chỉ số nhưng lưới desktop chỉ có bốn cột, làm chỉ số cuối rơi xuống hàng riêng. Sửa lưới thành năm cột; mobile vẫn hai cột, ô cuối trải cả hàng. Đo trong Chromium: năm ô desktop cùng tọa độ dọc; ô cuối mobile rộng 345 px trong khung 347 px. [Trước](../qa/web-home-desktop-before.png) · [sau](../qa/web-home-desktop.png) · [mobile](../qa/web-home-mobile.png).
- Logo trong Deck trên nền tối khó thấy. Điều chỉnh filter của logo; kiểm tra lại trong Chromium và [ảnh Deck](../qa/web-decks-desktop.png).
- Popup rộng 368 px trong viewport 360 px, tạo tràn ngang; giới hạn bề rộng theo viewport. Kiểm tra lại: `innerWidth`, `documentElement.scrollWidth` và `body.scrollWidth` đều 360 px. [Trước](../qa/extension-popup-360-before.png) · [sau](../qa/extension-popup-360.png).
- Chữ và số trong các điều khiển Side Panel dùng màu hồng nhạt, khó đọc; nhãn lọc và nút lật thẻ có nguy cơ bị cắt ở màn hẹp. Chuyển chữ sang token phù hợp theme, rút gọn nhãn lọc và cho nút lật co giãn; chỉnh bố cục lựa chọn Deck, thay glyph loa bằng icon sẵn có. Đo lại ô lọc đang chọn cao và chứa nội dung 32 px. [Library trước](../qa/extension-sidepanel-library-400-before.png) · [sau](../qa/extension-sidepanel-library-400.png) · [Practice trước](../qa/extension-sidepanel-practice-400-before.png) · [sau](../qa/extension-sidepanel-practice-400.png).
- Ở theme tối, logo extension gần như biến mất do SVG tối trên nền tối. Áp dụng filter theo theme ở Popup và Side Panel. [Trước](../qa/extension-sidepanel-dark-400-before.png) · [sau](../qa/extension-sidepanel-dark-400.png) · [Popup](../qa/extension-popup-dark-360.png).

## Kiểm chứng

- Chạy thực tế Chromium với fixture để chụp dashboard, Deck, học từ, câu đã lưu, trang YouTube, Popup và Side Panel; đo lại các lỗi dashboard và Popup đã nêu.
- `pnpm test`: đạt 99/99 test extension; bao gồm kiểm tra ranh giới workspace.
- `pnpm typecheck`, `pnpm build:web` và `pnpm package:extension`: đạt.

## Chưa kiểm chứng

Ảnh dùng dữ liệu giả, không chứng minh đăng nhập thật, đồng bộ nhiều thiết bị, phát video YouTube thật, thu microphone hay dịch vụ dịch/từ điển bên ngoài. Card tra từ trên trang, thao tác kéo card, mọi trạng thái Dictation/Shadowing và mọi kích thước màn hình chưa được QA runtime đầy đủ. Các mục liên quan vẫn mở trong [STATES.md](../STATES.md).
