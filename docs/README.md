---
id: DOC-INDEX-001
title: Tài liệu VocaMori
type: index
status: draft
owner: architecture-governance
version: 1.0.1
last_reviewed: 2026-12-18
implementation_state: existing
evidence_level: observed
depends_on: []
related_docs:
  - DOC-AGENTS-001
  - DOC-CONST-001
  - DOC-TRACE-001
  - DOC-STD-006
---

# Tài liệu VocaMori

[Giới thiệu VocaMori](../README.md) · [Chạy trên máy](operations/runbook.md#2-local-development-setup) · [Hướng dẫn cho AI](../AGENTS.md)

## Sản phẩm và tính năng

- [Tầm nhìn và phạm vi](product/vision.md) · [Thuật ngữ](product/glossary.md)
- [Yêu cầu và quy tắc nghiệp vụ](product/requirements.md)
- [Đặc tả theo tính năng](features/) · [Mẫu đặc tả, kế hoạch và nhiệm vụ](features/_templates/)
- [Đối chiếu yêu cầu với mã nguồn và kiểm thử](operations/traceability.md)

Trong mỗi `spec.md`, xem [`implementation_state`](standards/documentation.md#implementation-state) để biết mức độ triển khai và **Known Gaps** để biết phần còn thiếu.

## Kiến trúc và tiêu chuẩn

- [Tổng quan hệ thống](architecture/overview.md) · [Quyết định kiến trúc](architecture/decisions/)
- [Mô hình dữ liệu](architecture/data-model.md) · [Migrations](../supabase/migrations/) · [Kiểm thử SQL](../supabase/tests/)
- [Tiêu chuẩn kỹ thuật](standards/README.md) · [Lập trình](standards/coding.md) · [Kiểm thử](standards/testing.md) · [Bảo mật](standards/security.md) · [Giao diện](standards/ui.md) · [Tài liệu](standards/documentation.md)

## Hợp đồng giao tiếp

- [Danh mục hợp đồng](contracts/README.md) · [HTTP API](contracts/openapi.yaml)
- [Thông điệp của tiện ích](contracts/extension-messages.schema.json) · [Tùy chọn người dùng](contracts/preferences.schema.json)

## Mã nguồn

- [Ứng dụng web](../apps/web/) · [Tiện ích Chrome](../apps/ext/)
- [Logic dùng chung](../packages/shared/) · [Hệ thống thiết kế](../packages/ui/) · [Giao diện học tập](../packages/learning-ui/)

## Quản trị dự án

- [Hiến chương kỹ thuật](governance/constitution.md) · [Nguồn chuẩn theo lĩnh vực](governance/constitution.md#canonical-sources)
- [Quy trình làm việc với AI](governance/ai-workflow.md) · [Xung đột và quyết định xử lý](governance/conflicts.md)

## Vận hành

- [Phát triển, đóng gói và triển khai](operations/runbook.md)
- [Kiểm toán kỹ thuật và trải nghiệm sản phẩm](operations/product-engineering-audit.md)
- [Docs CLI cho AI Agent](operations/docs-cli.md)
- [Các lệnh của workspace](../package.json) · [Kiểm tra tài liệu](../scripts/docs/validate-docs.ts)
