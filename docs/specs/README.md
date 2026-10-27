# Đặc tả Lingora

Đặc tả ghi hành vi dự định và tiêu chí chấp nhận. Mã và cấu hình là nguồn bằng chứng cho hành vi đã triển khai; [STATES.md](../STATES.md) ghi trạng thái kiểm chứng, còn [reports/](../reports/README.md) ghi bằng chứng theo từng đợt.

| Phạm vi chuẩn | Đặc tả | Trạng thái |
| --- | --- | --- |
| Tên dự án và đường dẫn tài liệu | [project-name](project-name.md) | Verified |
| Workspace và build extension | [monorepo](monorepo.md) | Implemented |
| Promote shared và UI | [tích hợp package](monorepo-package-promotion.md) | Implemented |
| Extension TypeScript | [chuyển mã nguồn runtime](extension-typescript-migration.md) | Verified |
| Package UI độc lập trong workspace | [kiểm chứng trước khi tích hợp](ui-package-staging.md) | Historical stage |
| Bản shared mới kiểm chứng độc lập | [kiểm chứng trước khi tích hợp](shared-package-staging.md) | Historical stage |
| Toàn bộ extension surface | [asset, theme, React UI và trải nghiệm](extension-surface.md) | Implemented / Unverified |
| Learning Center | [tổng thể](learning-center.md) · [luyện YouTube](youtube-practice.md) · [nguồn transcript](youtube-transcript-readiness.md) | Implemented / Unverified |
| Learning Center và active recall | [dashboard, Deck và review session](learning-center.md) | Implemented / Unverified |
| Route và giao diện web | [Tinh gọn route, token và icon](web-route-and-ui-tokens.md) | Implemented |
| Deck và toàn bộ surface YouTube | [Deck, wireframe, navigation và lookup card](deck-and-youtube-wireframe.md) | Implemented / Unverified |
| Từ điển đa ngôn ngữ | [OntoLex-Lemon](ontolex-dictionary.md) | Implemented |
| Đồng bộ từ vựng đáng tin cậy | [vocabulary sync reliability](vocabulary-sync-reliability.md) | Planned |
| Cải thiện theo kiểm toán kỹ thuật | [technical audit improvements](technical-audit-improvements.md) | In progress |
| QA trực quan web và extension | [web extension visual QA](web-extension-visual-qa.md) | In progress |
| Hoàn thiện các luồng sau audit | [ISS-01–ISS-10](audit-completion.md) | In progress |
| Audit vòng 2 còn thiếu | [Logic dùng chung và content script](round-2-cleanup.md) | Implemented / Unverified visually |

Mỗi dòng là một nguồn chuẩn cho phạm vi tương ứng. Các báo cáo có tên cũ như `youtube-studio-navigation.md` và `youtube-word-lookup.md` là hồ sơ kiểm chứng lịch sử; chúng trỏ về đặc tả YouTube đã hợp nhất.
