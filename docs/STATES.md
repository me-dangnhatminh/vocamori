# Trạng thái Lingora

Cập nhật: 2026-10-26. `[ ]` chưa làm · `[-]` đang làm · `[x]` đã kiểm chứng.

## Đã kiểm chứng

- [x] Tách extension MV3 thành feature modules và các adapter dùng chung, giữ nguyên manifest, khóa lưu trữ và hợp đồng API.
- [x] Mở rộng hệ thống Translate Engine (`google`, `siliconflow`, `mymemory` chunking, `libretranslate`, `microsoft`) kèm cơ chế tự động fallback trực tiếp trong background worker khi chạy extension độc lập (`Load unpacked`).
- [x] Nâng cấp các tính năng cốt lõi theo chiều sâu:
  - Phân tích hình thái từ (Morphological Lemma), từ đồng nghĩa, độ khó CEFR và cấu trúc ngữ pháp trong `/api/translate`, `/api/dictionary` và `web.js`.
  - Bổ sung thanh điều khiển học phụ đề YouTube (`A/S/D/Q/R/B`, Auto-pause, Loop câu, Blur bản dịch luyện nghe, Transcript History Drawer) trong `youtube.js`.
  - Bổ sung thuật toán ôn tập ngắt quãng **SM-2 Spaced Repetition** (`Flashcard`, `Cloze Context`, `Audio Dictation`) và xuất CSV trong Side Panel (`vocabulary.js`) và Web Studio (`apps/web`).
- [x] Cải thiện UI/UX theo hướng Progressive Disclosure (hiển thị đúng mục đích, không dàn trải): tách tab trong Popup (`Controls`, `Quick Lookup`, `Saved`), tách phạm vi trong Side Panel (`All Library`, `On This Page`, `Due SRS`, `Active Recall`, `Settings`), và thiết kế `Contextual Inspector Drawer` trên Web App.
- [x] Đồng bộ hoàn toàn quy tắc hiển thị highlight giữa DOM trang web và hộp Live Preview trong Settings (`highlight.css` & `vocabulary.css`).
- [x] Đóng gói bản build MV3 vào `apps/extension/dist/` và `apps/web/public/lingora-extension.zip`, vượt qua toàn bộ bộ test (`40/40` tests pass). Xem phân tích chi tiết tại [`docs/DEEP-FEATURE-ANALYSIS.md`](DEEP-FEATURE-ANALYSIS.md).
- [x] Kết nối nút đăng nhập Learning Center với `/api/auth/session`, hiển thị lỗi xác thực và bổ sung route `/home` sau khi đăng nhập.
- [x] Chuẩn hóa tên asset thương hiệu theo bố cục và mục đích sử dụng; đồng bộ tham chiếu web, extension và ZIP. Xem [đặc tả](specs/brand-assets.md) và [báo cáo](reports/brand-assets.md).
- [x] Đồng bộ token giao diện Popup và Side Panel với Next.js; giữ nguyên cấu trúc và wireframe. Xem [đặc tả](specs/extension-theme.md) và [báo cáo](reports/extension-theme.md).
- [x] Hoàn thiện Learning Center: `/home` activity/progress, `/learning/youtube` Shadowing/Dictation, `/vocabs` ôn cách quãng, `/sentences`, `/books`, navigation, schema hai phiên bản và sửa lỗi diff. Xem [đặc tả](specs/learning-center.md) và [báo cáo](reports/learning-center.md).
- [x] Chuẩn hóa Word highlights: `highlightColor` dùng được với mọi kiểu, thêm kiểu chỉ đổi màu chữ và đồng bộ preview với trang. Xem [đặc tả](specs/extension-experience.md) và [báo cáo](reports/extension-experience.md).

- [x] Tách auto-translate cụm khỏi tra cứu từ đơn, nhận diện từ đơn có dấu câu và làm rõ hành vi setting. Xem [đặc tả](specs/extension-experience.md) và [báo cáo](reports/extension-experience.md).
- [x] Làm rõ biểu tượng dịch câu và thêm nút lưu câu đã dịch vào `/sentences`. Xem [đặc tả](specs/extension-experience.md) và [báo cáo](reports/extension-experience.md).
- [x] Dùng một kiểu card rộng cho mọi câu nhiều từ, không phụ thuộc độ dài lựa chọn. Xem [đặc tả](specs/extension-experience.md) và [báo cáo](reports/extension-experience.md).
- [x] Cho phép lưu câu vào hàng đợi local khi chưa đăng nhập/offline và đồng bộ an toàn sau đó. Xem [đặc tả](specs/extension-experience.md) và [báo cáo](reports/extension-experience.md).
- [x] Dùng icon thương hiệu Lingora cho thao tác dịch và làm rõ nút dịch trong toolbar card. Xem [đặc tả](specs/extension-experience.md) và [báo cáo](reports/extension-experience.md).

## Tiếp theo

- [ ] Kiểm tra tương tác player YouTube trên Chrome/Chromium với video và transcript thật.
- [ ] Thêm podcast và nguồn học khác; đồng bộ lịch ôn SRS extension/web và chấm phát âm bằng audio nếu có nguồn đo tin cậy.
