# Báo cáo: mô hình từ điển OntoLex-Lemon

Ngày kiểm chứng: 2026-10-26.

## Kết quả

- Bổ sung mô hình quan hệ cho `languages`, `lexical_sources`, `lexemes`, `forms`, `pronunciations`, `senses`, `sense_glosses`, `sense_translations`, `sense_examples` và `example_translations`. Form phân biệt canonical/other, có locale BCP 47 và đặc trưng hình thái.
- Liên kết vocab tới lexeme và ngôn ngữ đích. Giữ `id`, bề mặt từ, context, deck và SRS để các route/client cũ tiếp tục hoạt động.
- API lưu tạo hoặc dùng lại lexeme/form qua `ensure_lexemes`; client cũ lấy mã nguồn/đích từ preference, mặc định `en`/`vi`. Bổ sung `it`, `pt`, `ru` vào danh sách ngôn ngữ dùng chung.
- Sửa trực tiếp file schema hiện có và áp dụng SQL trực tiếp lên Supabase cục bộ; không tạo file migration mới. Vocab, review, deck và sentence hiện có vẫn giữ nguyên.

## Kiểm tra

- `pnpm typecheck` — đạt cho shared, extension và web.
- `pnpm build:web` — đạt; extension và Next.js web đều build thành công.
- `supabase/tests/learning_center.sql` — đạt; kiểm tra tạo vocab tự tạo canonical lexeme/form, tái dùng lexeme cho ngôn ngữ đích khác, form biến tố, đọc bảng từ điển và chặn ghi trực tiếp.
- Kiểm thử API với Next.js production và Supabase cục bộ — đạt cho xác thực, đầu vào sai, nhiều ngôn ngữ nguồn/đích, nhiều form cùng lexeme, upsert giữ ID, chuyển deck và xóa. Lần chạy đầu phát hiện batch chỉ gửi form cuối; đã sửa để gửi mọi form trước khi gộp bản ghi vocab và thêm test hồi quy.
- `pnpm --filter @lingora/extension test` — 61/61 đạt, gồm test hồi quy cho batch nhiều form.
- Sau khi áp dụng schema trực tiếp, số bản ghi vẫn là 3 vocab, 1 review, 3 deck và 1 sentence; 3 vocab cũ được liên kết với 3 lexeme và 3 form.
- Sau kiểm thử API, đã dọn lexeme và deck thử; số bản ghi trở lại 3 vocab, 1 review, 3 deck, 1 sentence, 3 lexeme và 3 form.
- `git diff --check` — đạt.

## Giới hạn

Lookup hiện có dùng Free Dictionary API chỉ cho tiếng Anh. Mô hình và luồng lưu hỗ trợ các mã `vi`, `en`, `ja`, `ko`, `fr`, `es`, `de`, `zh`, `it`, `pt`, `ru`; không tự nhập sẵn nội dung từ điển cho các ngôn ngữ khác.
