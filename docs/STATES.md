# Trạng thái Lingora

Cập nhật: 2026-10-26. `[ ]` chưa làm · `[-]` đang làm · `[x]` đã kiểm chứng. Số test trong báo cáo là kết quả tại ngày ghi, không phải trạng thái CI hiện tại.

## Bảo trì tài liệu

- [x] Chuẩn hóa bản đồ tài liệu, gộp đặc tả/báo cáo chồng lấn và kiểm tra liên kết nội bộ.

## Đã kiểm chứng

- [x] Chuyển sang pnpm workspace, giữ WXT/MV3 và dọn tệp build cũ mà không đổi manifest, route, API/storage contract. [Đặc tả](specs/monorepo.md) · [Báo cáo](reports/monorepo.md).
- [x] Chuẩn hóa tên asset thương hiệu trong web, extension và ZIP. [Đặc tả](specs/brand-assets.md) · [Báo cáo](reports/brand-assets.md).
- [x] Dùng chung token giao diện cho Popup và Side Panel. [Đặc tả](specs/extension-theme.md) · [Báo cáo](reports/extension-theme.md).
- [x] Chuyển markup Popup/Side Panel sang JSX, giữ selector và controller hiện có. [Đặc tả](specs/extension-react-ui.md) · [Báo cáo](reports/extension-react-ui.md).
- [x] Đồng bộ kiểu highlight/preview, sửa thời điểm tự dịch vùng chọn, thống nhất card câu và thêm lưu câu offline có retry. [Đặc tả](specs/extension-experience.md) · [Báo cáo](reports/extension-experience.md).
- [x] Learning Center có dashboard dữ liệu thật, phiên ôn từ, kho câu/deck và schema có RLS/review idempotent. [Đặc tả](specs/learning-center.md) · [Báo cáo](reports/learning-center.md).
- [x] Màn luyện YouTube có điều khiển cue, transcript, Dictation và Shadowing bằng văn bản/ghi âm có chủ ý. [Đặc tả](specs/youtube-practice.md) · [Báo cáo](reports/youtube-practice.md).
- [x] Hai bài NASA có VTT biên tập; video khác nhập transcript qua preview và lưu theo user/video trong trình duyệt. [Khảo sát nguồn](research/youtube-transcript-options.md) · [Đặc tả](specs/youtube-transcript-readiness.md) · [Báo cáo](reports/youtube-transcript-readiness.md).
- [x] Tách danh mục video khỏi màn luyện YouTube: `/learning/youtube` liệt kê video và `/learning/youtube/{id}` hiển thị màn luyện. [Đặc tả](specs/deck-and-youtube-wireframe.md) · [Báo cáo](reports/deck-and-youtube-wireframe.md).
- [x] Thay `/learning/vocab` bằng không gian Deck và ôn tập theo [wireframe active recall](wireframe/active-recall.html), dùng dữ liệu tài khoản và review idempotent. [Đặc tả](specs/active-recall-workspace.md) · [Báo cáo](reports/active-recall-workspace.md).
- [x] Gỡ ba trang `/vocabs`, `/sentences`, `/decks`; rà soát mọi route web còn lại để thống nhất token giao diện và icon, giữ bố cục. [Đặc tả](specs/web-route-and-ui-tokens.md) · [Báo cáo](reports/web-route-and-ui-tokens.md).
- [x] Cải thiện menu điều hướng trong YouTube Studio trên desktop/mobile, tránh popover ngang quá rộng. [Đặc tả](specs/youtube-studio-navigation.md) · [Báo cáo](reports/youtube-studio-navigation.md).
- [x] Neo card tra từ YouTube sát chữ bấm và cải thiện bố cục theo popup extension. [Đặc tả](specs/youtube-word-lookup.md) · [Báo cáo](reports/youtube-word-lookup.md).

## Còn mở

- [x] Chuẩn hóa dictionary theo OntoLex-Lemon, gắn vocab với lexeme/ngôn ngữ đích và giữ dữ liệu cũ. [Đặc tả](specs/ontolex-dictionary.md) · [Báo cáo](reports/ontolex-dictionary.md).
- [x] Chuẩn hóa thuật ngữ thành Deck trong giao diện, hợp đồng và cơ sở dữ liệu; hoàn thiện trang YouTube theo [wireframe](wireframe/youtube-learning.html), dùng icon Lucide phù hợp. [Đặc tả](specs/deck-and-youtube-wireframe.md) · [Báo cáo](reports/deck-and-youtube-wireframe.md).
- [-] Kiểm tra player YouTube, cue/transcript, micro Shadowing, tra từ và bố cục màn hẹp bằng Chrome/Chromium với video thật. [Báo cáo hiện tại](reports/deck-and-youtube-wireframe.md).
- [ ] Kiểm chứng trực quan Popup/Side Panel và các trường hợp card, kéo card, API fallback còn thiếu trong [đặc tả trải nghiệm extension](specs/extension-experience.md).
- [ ] Chốt và triển khai [hợp đồng đồng bộ từ vựng tin cậy](specs/vocabulary-sync-reliability.md), gồm cursor, xóa offline và giải quyết xung đột.
- [ ] Thêm podcast/nguồn học khác; đồng bộ lịch ôn SRS extension/web và chấm phát âm bằng audio nếu có nguồn đo tin cậy.
