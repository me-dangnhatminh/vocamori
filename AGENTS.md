# Hướng dẫn cho tác nhân — Lingora

## Quy trình

1. Trước khi sửa hành vi, đọc [trạng thái](docs/STATES.md) và [kiến trúc](docs/ARCHITECTURE.md). Đánh dấu việc liên quan `[-]` khi bắt đầu; chỉ đổi thành `[x]` sau khi kiểm chứng, còn việc chưa xong giữ `[ ]`.
2. Với hành vi hoặc hợp đồng mới, đọc hoặc viết đặc tả trong [`docs/specs/`](docs/specs/README.md) trước khi triển khai.
3. Sau khi triển khai và kiểm chứng một đặc tả, ghi kết quả vào [`docs/reports/`](docs/reports/README.md), rồi liên kết báo cáo từ `docs/STATES.md`.
4. Khi cần đối chiếu Trancy, đọc [`docs/trancy-rea/`](docs/trancy-rea/00-README.md) như tài liệu tham chiếu **chỉ đọc**. Phân biệt điều đã quan sát, thiết kế đề xuất và điều chưa xác minh; không coi bộ này là mô tả mã Lingora.
5. Cập nhật tài liệu liên quan và chạy phép kiểm tra nhỏ nhất đủ chứng minh thay đổi.

## Quy ước

Theo [bản đồ và quy ước tài liệu](docs/README.md); mỗi thông tin có một nơi cập nhật.

Khi thay đổi import hoặc package boundary, đọc [kiến trúc hiện tại](docs/ARCHITECTURE.md) và giữ test `apps/extension/tests/workspace-boundaries.test.cjs` qua. Các lệnh build, test và cấu hình triển khai nằm trong [`package.json`](package.json) và [`README.md`](README.md).
