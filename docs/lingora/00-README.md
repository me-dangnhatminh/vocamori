# sản phẩm tham khảo Reverse-Engineering Specs — Bản thiết kế tái dựng hành vi

**Ngày khóa phạm vi:** 25/10/2026  
**Ngôn ngữ:** Tiếng Việt  
**Mục đích:** Bộ đặc tả độc lập có thể chuyển thành backlog, wireframe, API contracts và test cases để xây dựng **một sản phẩm tương tự về khả năng**, không sao chép thương hiệu, tài sản hay mã nguồn của sản phẩm tham khảo.

## 1. Đọc trước khi triển khai

**Độ tin cậy của mệnh đề**:
- `[OBS]`: hành vi/tính năng được nhà cung cấp công bố trên trang chính thức, manual, changelog hoặc listing cửa hàng ứng dụng; ghi nguồn trong `16-SOURCES-AND-GAPS.md`.
- `[DESIGN]`: giải pháp/chi tiết được nhóm reverse-engineering đề xuất, **không** khẳng định sản phẩm tham khảo đang dùng như vậy.
- `[VERIFY]`: chưa kiểm chứng trực tiếp; cần test bằng sản phẩm đang chạy trước khi đặt mục tiêu pixel/behavior parity.

**Phạm vi:** Chrome/Edge/Firefox/Safari extension; iOS/Android; web Learning Center; PDF/Reader; ứng dụng macOS/Windows (ứng dụng desktop tham khảo). Không bao gồm đọc mã đóng, lấy cắp khóa, tái sử dụng tài sản có bản quyền hoặc vượt qua DRM/hạn chế kỹ thuật của nền tảng video.

## 2. Tài liệu trong bộ specs

| File | Nội dung | Người dùng chính |
|---|---|---|
| `01-PRD-AND-SCOPE.md` | Product requirements, module map, kế hoạch chức năng | PM, founder |
| `02-VIDEO-SUBTITLES-EXTENSION.md` | Extension video, phụ đề, player, practice, export | Frontend, browser engineer |
| `03-WEB-TRANSLATION.md` | Dịch bôi chọn, hover, toàn trang, highlight | Extension engineer |
| `04-LEARNING-CENTER.md` | Collections, review, Learning Center, AI Talk | FE/BE |
| `05-MOBILE-APP.md` | Navigation + hành vi iOS/Android, YouTube/podcast | Mobile engineer |
| `06-DESKTOP-AIR.md` | Native macOS/Windows system-wide translation | Desktop engineer |
| `07-PDF-READER.md` | OCR/PDF/Reader, đối chiếu song ngữ | FE/BE/AI |
| `08-AI-PIPELINES.md` | ASR, alignment, translation, lookup, grammar, AI Talk | AI/backend |
| `09-UX-SCREEN-INVENTORY.md` | Sitemap, màn hình, component/state | Designer |
| `10-SYSTEM-ARCHITECTURE.md` | Kiến trúc đề xuất, workers, data flows | Tech lead |
| `11-DATA-MODEL.md` | Entity, quan hệ, bảng, khóa, indexes | Backend/data |
| `12-API-CONTRACTS.md` | API mẫu, payload, error, idempotency, events | FE/BE |
| `13-ACCEPTANCE-TESTS.md` | Scenario kiểm thử + negative cases | QA |
| `14-NONFUNCTIONAL-SECURITY.md` | Hiệu năng, quyền riêng tư, bảo mật, accessibility | Security/DevOps |
| `15-ROADMAP-AND-BACKLOG.md` | Milestone, stories, dependencies, exit criteria | PM/engineering |
| `16-SOURCES-AND-GAPS.md` | Link dẫn chứng, xung đột, danh sách cần xác minh | Mọi người |

## 3. Cách triển khai

1. Đọc `01` để chốt mục tiêu: **mobile-first MVP** hay **extension-first MVP**.
2. Dựng UI dựa trên `09`; xác nhận hướng đi kỹ thuật theo `10`–`12`.
3. Thực hiện theo story ID ở `15`, mỗi PR liên kết requirement ID trong các tài liệu module.
4. Chạy acceptance tests `13` và security checks `14`.
5. Đối chiếu bằng sản phẩm thật theo checklist `[VERIFY]` trong `16` trước khi gọi là parity.

## 4. Nguyên tắc thiết kế

- Mọi trải nghiệm học bắt đầu từ **nội dung thật** → câu/từ trong ngữ cảnh → **lưu** → **ôn** → **luyện nghe/nói**.
- Đầu ra AI phải có thể kiểm tra/điều chỉnh; không che giấu thất bại hoặc dựng nghĩa sai.
- Chấp nhận các thay đổi từ nền tảng video: adapter riêng + degradation rõ ràng.
- Nguồn phụ đề được phép dùng theo điều khoản nền tảng; không phá DRM, không trích xuất dòng video bảo vệ.
- Không trộn số liệu giá/quota với logic code; dùng remote entitlements theo version.

## 5. Kiến nghị ưu tiên

**MVP A (nhanh để kiểm chứng):** Extension YouTube + website selection translation + word/sentence saving + Learning Center review.  
**MVP B (nếu app là trọng tâm):** Mobile YouTube/podcast discovery + bilingual player + shadowing + synced wordbook.  
**Expanded parity:** Netflix & dịch toàn trang, AI Talk, PDF/Reader, desktop Air, advanced AI/billing.

**Lưu ý:** Trang báo giá có một số trường tiền hiển thị `0` có khả năng do tải nội dung động; không dùng giá đó như giá thực. Documentation có một số shortcut/label cũ và ghi chú `EDITOR TODO`. Tham khảo `16`.
