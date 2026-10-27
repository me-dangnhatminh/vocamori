# Trạng thái Lingora

Cập nhật: 2026-10-27. `[ ]` chưa làm · `[-]` đang làm · `[x]` đã kiểm chứng. Số test trong báo cáo là kết quả tại ngày ghi, không phải trạng thái CI hiện tại.

## Bảo trì tài liệu

- [x] Đồng bộ tên dự án, selector extension và tài liệu với Lingora. [Đặc tả](specs/project-name.md) · [Báo cáo](reports/project-name.md).
- [x] Chuẩn hóa bản đồ tài liệu, gộp đặc tả/báo cáo chồng lấn và kiểm tra liên kết nội bộ.
- [x] Audit và chuẩn hóa mô tả hiện trạng theo codebase, phân biệt route hiện tại với bằng chứng lịch sử.

## Đã kiểm chứng

- [x] Chuyển sang pnpm workspace, giữ WXT/MV3 và dọn tệp build cũ mà không đổi manifest, route, API/storage contract. [Đặc tả](specs/monorepo.md) · [Báo cáo](reports/monorepo.md).
- [x] Chuẩn hóa asset, token, React UI và trải nghiệm Popup/Side Panel/selection của extension. [Đặc tả hợp nhất](specs/extension-surface.md) · [Báo cáo asset](reports/brand-assets.md) · [Báo cáo theme](reports/extension-theme.md) · [Báo cáo React UI](reports/extension-react-ui.md) · [Báo cáo trải nghiệm](reports/extension-experience.md).
- [x] Sửa Side Panel bị ép nội dung vào cột rail do nút đóng đứng sai vị trí trong grid; kiểm chứng markup, build và Chromium headless tại 360, 500, 850 px. [Đặc tả](specs/extension-surface.md) · [Báo cáo](reports/sidepanel-layout.md).
- [x] Learning Center có dashboard dữ liệu thật, phiên ôn từ, kho câu/deck và schema có RLS/review idempotent. [Đặc tả](specs/learning-center.md) · [Báo cáo](reports/learning-center.md).
- [x] Màn luyện YouTube có điều khiển cue, transcript, Dictation và Shadowing bằng văn bản/ghi âm có chủ ý. [Đặc tả](specs/youtube-practice.md) · [Báo cáo](reports/youtube-practice.md).
- [x] Hai bài NASA có VTT biên tập; video khác nhập transcript qua preview và lưu theo user/video trong trình duyệt. [Khảo sát nguồn](research/youtube-transcript-options.md) · [Đặc tả](specs/youtube-transcript-readiness.md) · [Báo cáo](reports/youtube-transcript-readiness.md).
- [x] Tách danh mục video khỏi màn luyện YouTube: `/learning/youtube` liệt kê video và `/learning/youtube/{id}` hiển thị màn luyện. [Đặc tả](specs/deck-and-youtube-wireframe.md) · [Báo cáo](reports/deck-and-youtube-wireframe.md).
- [x] Thay `/learning/vocab` bằng không gian Deck và ôn tập theo [wireframe active recall](wireframe/active-recall.html), dùng dữ liệu tài khoản và review idempotent. [Đặc tả hợp nhất](specs/learning-center.md) · [Báo cáo](reports/active-recall-workspace.md).
- [x] Gỡ ba trang `/vocabs`, `/sentences`, `/decks`; rà soát mọi route web còn lại để thống nhất token giao diện và icon, giữ bố cục. [Đặc tả](specs/web-route-and-ui-tokens.md) · [Báo cáo](reports/web-route-and-ui-tokens.md).
- [x] Cải thiện menu điều hướng và card tra từ YouTube trên desktop/mobile. [Đặc tả hợp nhất](specs/deck-and-youtube-wireframe.md) · [Báo cáo menu](reports/youtube-studio-navigation.md) · [Báo cáo card](reports/youtube-word-lookup.md).
- [x] Promote `@lingora/shared` và `@lingora/ui`, chuyển hai app và dọn module mồ côi; typecheck, test và build đạt. [Đặc tả](specs/monorepo-package-promotion.md) · [Báo cáo](reports/monorepo-package-promotion.md).
- [x] Chuyển mã nguồn runtime của extension sang TypeScript, gồm content scripts, controller và icon; kiểm chứng workspace và bản đóng gói đạt. [Đặc tả](specs/extension-typescript-migration.md) · [Báo cáo](reports/extension-typescript-migration.md).

## Còn mở

- [-] QA trực quan web và extension bằng Chromium: đã chụp các màn hình chính và sửa lỗi có thể tái hiện; card tra từ trên trang và các tương tác tích hợp thực còn mở. [Đặc tả](specs/web-extension-visual-qa.md) · [Báo cáo](reports/web-extension-visual-qa.md) · [Ảnh](qa/README.md).

- [-] Triển khai kế hoạch cải thiện từ kiểm toán kỹ thuật: [đặc tả](specs/technical-audit-improvements.md) · [báo cáo kiểm chứng](reports/technical-audit-improvements.md). Kiểm thử tự động, SQL cô lập và Chromium với dữ liệu giả đã đạt; kiểm chứng microphone/video thực và triển khai migration còn mở.

- [x] Đưa bản shared mới từ `.tmp/packages-shared.zip` vào package thử nghiệm riêng, kiểm chứng trước khi tích hợp với app. [Đặc tả](specs/shared-package-staging.md) · [Báo cáo](reports/shared-package-staging.md).

- [x] Thêm `@lingora/ui` từ `.tmp/packages-ui.zip` vào workspace và kiểm chứng package độc lập, chưa chuyển ứng dụng sang dùng package. [Đặc tả](specs/ui-package-staging.md) · [Báo cáo](reports/ui-package-staging.md).

- [x] Triển khai phần logic/kiến trúc còn thiếu của audit vòng 2: dùng chung logic từ điển/phân tích câu, chuẩn hóa settings/ngôn ngữ, chia lô lexeme, tách hook ghi âm và CSS/helper của content script; kiểm chứng tự động đạt. [Đặc tả](specs/round-2-cleanup.md) · [Báo cáo](reports/round-2-cleanup.md).

- [x] Triển khai các luồng trong báo cáo audit ISS-01–ISS-10: đồng bộ extension, kho câu, Deck, đa ngôn ngữ, sidebar YouTube, highlight và UX. Kiểm chứng tự động đạt; kiểm chứng trực quan còn mở ở các mục bên dưới. [Đặc tả](specs/audit-completion.md) · [Báo cáo](reports/audit-completion.md).

- [x] Chuẩn hóa dictionary theo OntoLex-Lemon, gắn vocab với lexeme/ngôn ngữ đích và giữ dữ liệu cũ. [Đặc tả](specs/ontolex-dictionary.md) · [Báo cáo](reports/ontolex-dictionary.md).
- [x] Chuẩn hóa thuật ngữ thành Deck trong giao diện, hợp đồng và cơ sở dữ liệu; hoàn thiện trang YouTube theo [wireframe](wireframe/youtube-learning.html), dùng icon Lucide phù hợp. [Đặc tả](specs/deck-and-youtube-wireframe.md) · [Báo cáo](reports/deck-and-youtube-wireframe.md).
- [-] Kiểm tra player YouTube, cue/transcript, micro Shadowing, tra từ và bố cục màn hẹp bằng Chrome/Chromium với video thật. [Báo cáo hiện tại](reports/deck-and-youtube-wireframe.md).
- [ ] Kiểm chứng trực quan Popup/Side Panel, lưới Practice, theme, caret Dictation/mobile và các trường hợp card, kéo card, API fallback còn thiếu trong [đặc tả extension](specs/extension-surface.md) và [báo cáo audit](reports/audit-completion.md).
- [ ] Sau khi có Chrome, đối chiếu Web bubble trước khi bỏ các declaration Shadow DOM chồng lấn; thứ tự cascade hiện được giữ nguyên trong [module CSS](../apps/extension/src/content/web-bubble-styles.ts). [Báo cáo](reports/round-2-cleanup.md).
- [ ] Chốt và triển khai [hợp đồng đồng bộ từ vựng tin cậy](specs/vocabulary-sync-reliability.md), gồm cursor, xóa offline và giải quyết xung đột.
- [ ] Thêm podcast/nguồn học khác và chấm phát âm bằng audio nếu có nguồn đo tin cậy.
