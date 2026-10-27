# Đồng bộ tên Lingora

Ngày kiểm chứng: 2026-10-27. [Đặc tả](../specs/project-name.md).

- Cấu hình và mạng Supabase cục bộ, DOM ID, class và thuộc tính highlight dùng tên Lingora. Bộ tài liệu tham khảo chuyển sang `docs/lingora/`; các URL nguồn chứa tên cũ được gỡ, nên tài liệu không còn đủ thông tin để truy cập trực tiếp các nguồn đó.
- Build và typecheck extension đạt. Bộ test extension đạt 78/78 sau khi sao chép kết quả WXT sang `apps/extension/dist/`: lệnh build hiện tại không tự tạo thư mục này.
- Đã kiểm tra cấu hình TOML, liên kết Markdown tương đối trong bộ tài liệu cùng các trang liên quan và 17 mục trong ZIP extension.
- Chưa khởi động Supabase: đổi định danh hoặc mạng có thể khiến CLI nhận diện một dự án cục bộ khác.
