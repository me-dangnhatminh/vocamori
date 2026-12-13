---
id: DOC-README-001
title: Lingora Documentation Map & Conventions
type: guide
status: draft
owner: architecture-governance
version: 1.0.0
last_reviewed: 2026-10-27
implementation_state: existing
evidence_level: observed
depends_on:
  - DOC-INDEX-001
related_docs:
  - DOC-AGENTS-001
  - DOC-STATES-001
  - DOC-CONST-001
---

# Bản Đồ Tài Liệu & Quy Ước (Documentation Guide)

Tệp này (`docs/README.md`) được liên kết trực tiếp từ [`README.md`](../README.md) ở gốc dự án và đóng vai trò cầu nối cho cả lập trình viên lẫn AI Coding Agent vào hệ thống tài liệu chuẩn AI-First của Lingora.

> **Điểm khởi đầu chính thức (Primary Entry Point)**: Mọi tác vụ tra cứu kiến trúc, yêu cầu nghiệp vụ, hợp đồng API và quy trình làm việc của AI Agent đều bắt đầu tại **[`docs/INDEX.md`](INDEX.md)** và **[`AGENTS.md`](../AGENTS.md)**.

---

## 1. Cấu trúc Hệ thống Tài liệu

| Thư mục / Tệp                                              | Mục đích                                                                                                                                                 | Tài liệu chính                                                          |
| :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------- |
| [`AGENTS.md`](../AGENTS.md)                                | Quy tắc bắt buộc cho AI Coding Agent (Mission, DoR/DoD, Ranh giới tự chủ)                                                                                | `DOC-AGENTS-001`                                                        |
| [`docs/INDEX.md`](INDEX.md)                                | Sổ đăng ký tài liệu trung tâm, ma trận sở hữu nguồn sự thật (Source of Truth)                                                                            | `DOC-INDEX-001`                                                         |
| [`docs/STATES.md`](STATES.md)                              | Trạng thái triển khai thực tế, giới hạn hiện tại và các hạng mục chưa hoàn tất                                                                           | `DOC-STATES-001`                                                        |
| [`docs/constitution.md`](constitution.md)                  | Hiến chương kỹ thuật, nguyên tắc bất biến của Monorepo và quản trị AI                                                                                    | `DOC-CONST-001`                                                         |
| [`docs/product/`](product/vision.md)                       | Tầm nhìn sản phẩm, từ điển thuật ngữ (`glossary.md`) và danh mục yêu cầu (`requirements.md`)                                                             | `DOC-PROD-001`..`003`                                                   |
| [`docs/architecture/`](architecture/overview.md)           | Kiến trúc tổng thể (`overview.md`), mô hình dữ liệu (`data-model.md`) và các quyết định kiến trúc (`decisions/ADR-*.md`)                                 | `DOC-ARCH-001`..`002`, `ADR-001`..`007`                                 |
| [`docs/standards/`](standards/coding.md)                   | Tiêu chuẩn lập trình (`coding.md`), kiểm thử (`testing.md`) và bảo mật (`security.md`)                                                                   | `DOC-STD-001`..`003`                                                    |
| [`docs/contracts/`](contracts/README.md)                   | Hợp đồng giao tiếp máy đọc được: OpenAPI 3.1 (`openapi.yaml`), Extension Messages & Preferences JSON Schema                                              | `DOC-CONTRACT-001`                                                      |
| [`docs/features/`](INDEX.md#4-feature-specification-index) | Đặc tả chi tiết từng tính năng (`FEAT-001` đến `FEAT-007`) kèm `plan.md`, `tasks.md` và `_templates/`                                                    | `FEAT-001`..`007`                                                       |
| [`docs/operations/`](operations/runbook.md)                | Sổ tay vận hành (`runbook.md`), quy trình phát triển AI 13 bước (`ai-workflow.md`), truy vết (`traceability.md`) và sổ đăng ký xung đột (`conflicts.md`) | `DOC-OPS-001`, `DOC-WORKFLOW-001`, `DOC-TRACE-001`, `DOC-CONFLICTS-001` |

---

## 2. Quy ước Phân loại Bằng chứng (Evidence Level)

Mọi tài liệu trong `docs/` đều phân biệt rõ 3 mức độ bằng chứng trong YAML frontmatter và nội dung:

1. **`observed` (Quan sát thực tế)**: Được xác nhận trực tiếp từ mã nguồn, tệp cấu hình, migration SQL hoặc bài kiểm thử tự động trong kho mã hiện tại.
2. **`inferred` (Suy luận hợp lý)**: Được suy ra từ hành vi mã nguồn hoặc cấu trúc dữ liệu nhưng chưa có tài liệu phê duyệt chính thức.
3. **`proposed` (Đề xuất)**: Quy tắc quản trị mới hoặc đề xuất cải tiến cho tương lai; **không** tự động coi là yêu cầu nghiệp vụ đã được phê duyệt lịch sử.

---

## 3. Kiểm tra Chất lượng Tài liệu Tự động

Chạy lệnh sau từ thư mục gốc để kiểm tra toàn bộ YAML frontmatter, tính duy nhất của ID, trạng thái vòng đời và liên kết nội bộ:

```sh
bun scripts/docs/validate-docs.ts
```
