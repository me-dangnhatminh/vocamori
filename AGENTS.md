# AGENTS.md — Lingora

## Workflow

1. Trước khi sửa hành vi, đọc `docs/STATES.md` và `docs/ARCHITECTURE.md`. Đánh dấu công việc: `[-]` đang làm, `[x]` đã kiểm chứng, `[ ]` chưa hoàn thành.
2. Với hành vi hoặc hợp đồng mới, đọc/viết đặc tả trong `docs/specs/` trước khi triển khai.
3. Sau khi kiểm chứng đặc tả, ghi báo cáo vào `docs/reports/` và liên kết từ `docs/STATES.md`.
4. Khi đối chiếu sản phẩm tham khảo, dùng `docs/lingora/` **chỉ để tham khảo**. Phân biệt quan sát, đề xuất và thông tin chưa xác minh.
5. Cập nhật tài liệu đúng nơi theo `docs/README.md`; chạy kiểm thử tối thiểu đủ chứng minh thay đổi.
6. Khi sửa import hoặc package boundary, tuân thủ `docs/ARCHITECTURE.md` và chạy `apps/extension/tests/workspace-boundaries.test.cjs`.

Lệnh build/test và cấu hình xem `package.json`, `README.md`.

## GitNexus

Ưu tiên GitNexus để hiểu code và đánh giá ảnh hưởng thay đổi.

- **Khám phá:** Dùng `query` cho khái niệm/luồng, `context` cho symbol, `impact` cho phạm vi ảnh hưởng. Không thay thế graph analysis bằng grep.
- **Trước khi sửa code:** Chạy `impact` theo hướng `upstream`; xem callers, execution flows và risk.
- **Rủi ro:** Cảnh báo `HIGH/CRITICAL`. Xem `UNKNOWN` là chưa xác minh; kiểm tra thêm bằng text search. Không dùng `riskSharedAxes` để bỏ qua cảnh báo.
- **Refactor:** Dùng GitNexus `rename`, không đổi tên symbol bằng find-and-replace.
- **Trước commit:** Chạy `detect_changes(scope: "all")` hoặc so sánh với `main`. Kết quả `partial`/`truncated` phải kiểm tra lại; kết quả rỗng không mặc nhiên an toàn.
- **Security:** Dùng `explain` để xem source-to-sink flows (cần index với `--pdg`).

Nếu index lỗi thời, chạy:

`node .gitnexus/run.cjs analyze --index-only`

Nếu chưa có runner, bootstrap GitNexus bằng package runner tương thích.

Hướng dẫn chi tiết trong `.claude/skills/gitnexus-*/SKILL.md`.