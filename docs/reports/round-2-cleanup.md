# Kết quả audit vòng 2

Ngày kiểm chứng: 2026-10-27. Đối chiếu [đặc tả](../specs/round-2-cleanup.md) với mã hiện tại và báo cáo vòng 2 do người dùng cung cấp. Báo cáo đầu vào mô tả snapshot cũ, nên không coi mọi nhận định trong đó là lỗi hiện tại.

## Kết quả

| Mục báo cáo | Kết quả trong mã hiện tại |
| --- | --- |
| #1–#6 | Đã giải quyết trong [audit ISS-01–ISS-10](audit-completion.md): review/offline queue, câu đã lưu, route tests, phân trang/Deck, CJK và UI đa ngôn ngữ. Test kiến trúc không còn trỏ đến route cũ. |
| #7–#8 | Di chuyển ứng viên lemma và phân tích câu vào `@lingora/shared`. Web/Extension cùng dùng một hàm; bổ sung ứng viên cho số nhiều bốn chữ như `cars`. |
| #9–#10 | Một helper chuyển settings `book`/`desk` sang `deck`; validation ngôn ngữ và engine lấy từ constants chung. Locale TTS cho 11 ngôn ngữ lấy từ helper chung. |
| #11 | Hai tệp dead code đã không còn trong repo trước đợt này. |
| #12–#13 | Chuyển nguyên thứ tự 347 dòng CSS YouTube sang stylesheet tính năng; xóa khối reader/SRS/inspector không có JSX sử dụng. Chuyển 18.105 ký tự CSS Shadow DOM sang module riêng, không thay nội dung khai báo. |
| #14–#15 | Abort/cleanup transcript và microphone đã có trước đợt này; tách phần ghi âm thành `useShadowingRecorder`. Tách stylesheet và các helper thuần túy của bubble khỏi closure `web.js`; controller DOM giữ tại chỗ. |
| #16 | Recall TTS đã dùng locale theo ngôn ngữ và cập nhật `words` sau từng review trước đợt này; nay dùng helper chung, cùng Saved Sentences và web bubble. |
| #17 | Giữ giới hạn 500 từ/request, chia `ensure_lexemes` thành lô tối đa 250 mục và chỉ upsert vocab sau khi mọi lô thành công. |

## Bằng chứng

- `pnpm test`: **75/75** đạt, gồm test mới cho lemma, phân tích câu đồng nhất giữa Web/Extension, settings migration, 11 locale, lô 500 từ và lỗi ở lô RPC thứ hai.
- `pnpm typecheck`, `pnpm build:web` và bản dựng Next sau khi dọn CSS đều đạt; bản dựng gồm extension MV3 và 18 route Next.
- Đối chiếu stylesheet Shadow DOM sau khi tách với nội dung trước sửa: **18.105 ký tự giống hệt** khi bỏ newline định dạng. CSS YouTube giữ nguyên mọi rule và thứ tự; các class reader/SRS/inspector bị xóa không còn trong TSX.
- `git diff --check` đạt.

## Giới hạn

Playwright trong môi trường hiện tại không khởi động được vì thiếu Chrome tại `/opt/google/chrome/chrome`; chưa kiểm chứng trực quan player, microphone thực và bố cục sau chuyển CSS. Các mục này vẫn mở trong [STATES.md](../STATES.md). Không có migration dữ liệu hay thay đổi API trong đợt này.
Các rule Shadow DOM ghi đè nhau vẫn giữ nguyên thứ tự để bảo toàn cascade; đợt này loại bỏ thao tác nối chuỗi tại runtime và chuyển CSS sang module riêng, chưa xóa các declaration trùng khi không có kiểm chứng trình duyệt.
