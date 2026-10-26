# Trải nghiệm dịch trong extension — kết quả

Ngày kiểm chứng: 2026-10-26. Đối chiếu phần [trải nghiệm extension](../specs/extension-surface.md).

## Kết quả đã ghi nhận

- Chuẩn hóa `highlightStyle`/`highlightColor` trong `src/features/preferences/highlight-style.ts`; sáu kiểu Marker, Color, Soft, Underline, Bold, Text color dùng cùng quy tắc cho preview Settings và highlight trên trang. Giá trị settings cũ vẫn đọc được. Color picker hoạt động với mọi kiểu.
- Từ đơn kèm dấu câu như `word,` hoặc `(word)` chỉ hiện icon Lingora cho đến khi bấm; cụm nhiều từ tự dịch khi `autoTranslateSelection` bật, còn khi tắt thì chờ bấm. Setting popup giải thích hành vi này.
- Mọi lựa chọn nhiều từ dùng cùng card dịch câu rộng; từ đơn giữ card tra từ. Nút nổi và nút dịch trên card dùng icon Lingora, có tên truy cập “Translate selected text”.
- Sau khi dịch thành công, card câu cho lưu văn bản gốc, bản dịch, cặp ngôn ngữ và URL. Khi chưa đăng nhập/offline, câu nằm trong `pendingSentences`; hàng đợi thử đồng bộ sau đăng nhập, khi trang mở hoặc mạng trở lại. Mutation ID giữ qua retry, owner ID tách tài khoản và UI phân biệt “Saved locally”. URL/ngôn ngữ/độ dài được kiểm tra trước khi gửi.

## Kiểm chứng theo đợt

- Highlight: `highlight-style.test.cjs` **2/2**, ba test content script/đọc toàn bộ từ gốc **3/3**, extension typecheck và `pnpm build:ext` đạt.
- Lưu câu và hàng đợi: extension test **54/54**, extension typecheck và build đạt. Test bao gồm payload, đăng xuất, lỗi request, đồng bộ sau đăng nhập và cách ly tài khoản.
- Card/icon: regression test câu ngắn qua sau thay đổi; test content script xác nhận asset/nút dịch. Extension test **54/54** và build đạt. Các số test là kết quả tại từng đợt, không phải lần chạy mới nhất.

## Giới hạn

Chưa kiểm tra tương tác trực quan bằng Chrome/Chromium hoặc chạy toàn bộ `pnpm test`/`pnpm build:web` trong các đợt này. Các trường hợp Popup/Side Panel, kéo card và API fallback của đặc tả chưa có bằng chứng tập trung trong báo cáo; xem [việc còn mở](../STATES.md).
