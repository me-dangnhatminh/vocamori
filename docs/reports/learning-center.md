# Learning Center — kết quả triển khai

Ngày kiểm chứng: 2026-10-26. [Đặc tả](../specs/learning-center.md).

## Kết quả tại thời điểm kiểm chứng

Các page `/vocabs`, `/sentences` và `/decks` trong phần ghi nhận dưới đây là kết quả của đợt kiểm chứng này, không phải route hiện tại. Chúng đã được gỡ trong đợt tinh gọn route; xem [báo cáo route và token](web-route-and-ui-tokens.md) và [kiến trúc hiện tại](../ARCHITECTURE.md).

- Navigation khi đó nối `/home`, `/learning`, `/learning/vocab`, danh mục `/learning/youtube`, màn luyện `/learning/youtube/{id}`, cùng các page collection cũ. `/home` dùng overview API để hiển thị số liệu và hoạt động thật của tài khoản, đồng thời ưu tiên hành động tiếp theo theo số thẻ đến hạn.
- `/learning/vocab` cấu hình Deck, phạm vi từ, cách luyện và phiên 5/10/20 từ. Phiên cố định theo ID, không lặp từ; review dùng mutation ID bền qua retry. Kho từ, Deck và active recall hiện đều nằm trong `/learning/vocab`.
- `/learning/youtube` liệt kê video biên tập; `/learning/youtube/{id}` có player, URL tùy chọn, transcript theo cue, tra/lưu từ, lưu câu, Shadowing và Dictation. Nguồn transcript và điều khiển luyện tập có [báo cáo riêng](youtube-transcript-readiness.md) và [báo cáo luyện YouTube](youtube-practice.md).
- API `/api/sentences` lưu/xóa câu và `/api/decks` giữ cả Deck rỗng. Hai migration hiện có thiết lập `user_preferences`, `vocabs`, `decks`, `sentences`, `reviews`, RLS, review idempotent và nâng cấp schema cũ tại chỗ. API `/api/words` vẫn phục vụ extension.

## Bằng chứng đã ghi nhận

- Đợt nền tảng: `pnpm -r typecheck`, `pnpm build:ext`, `pnpm build:web` đạt; extension test **53/53**. `supabase/tests/learning_center.sql` đạt trên database mới và cục bộ, bao gồm RLS, review gửi lặp, thống kê, deck rỗng và nâng cấp v2. HTTP smoke: năm route trả 200, API thiếu token trả 401. Database cục bộ vẫn có **2 tài khoản, 4 vocab** sau nâng cấp.
- Đợt thêm `/learning` và `/learning/vocab`: web typecheck và Next production build đạt; extension test **55/55**, gồm phiên ôn không lặp và lọc due. HTTP smoke cho `/home`, `/learning`, `/learning/vocab`, `/learning/youtube` trả 200. Đây là kết quả tại thời điểm kiểm chứng, không phải số test hiện tại.

## Giới hạn

Chưa kiểm tra tương tác bằng Chrome/Chromium trong các đợt trên. Cần xác minh player, import transcript, tra từ và màn hẹp với video thật. Web không tự lấy transcript cho URL YouTube tùy ý; extension chưa đồng bộ lịch SRS lên web. Shadowing chấm văn bản, chưa chấm phát âm; podcast chưa triển khai. Database đã áp dụng migration cũ `20261025000001`/`20261025000002` cần xử lý lịch sử trước `db push` theo [README](../../README.md).
