# Kiểm chứng bản shared mới trước khi tích hợp

## Mục tiêu

Đưa mã từ `.tmp/packages-shared.zip` vào repo để kiểm chứng độc lập trước khi thay thế `@lingora/shared` đang được web và extension sử dụng.

## Phạm vi

- Đặt bản ZIP trong `packages/shared-candidate/` với tên workspace riêng `@lingora/shared-candidate`. Giữ `packages/shared/` và import/dependency của hai app như hiện tại.
- Giữ mã nguồn và API đề xuất trong ZIP; chỉ điều chỉnh metadata và phép kiểm thử cần thiết để package thử nghiệm cài đặt và chạy riêng trong workspace.
- `README.md` và `MIGRATION.md` đi kèm ZIP mô tả đích tích hợp sau này, chưa phải kiến trúc đã áp dụng.
- Ghi rõ mọi lỗi phát hiện trong quá trình chạy thử và giới hạn chưa kiểm chứng.

## Tiêu chí chấp nhận

- ZIP hợp lệ và chỉ chứa tệp thường dưới `packages/shared/`; mã nguồn được đưa vào repo tại `packages/shared-candidate/`.
- `pnpm install --frozen-lockfile`, typecheck và test của `@lingora/shared-candidate` đạt.
- Kiểm tra ranh giới package đạt; `packages/shared/` và hai app không bị sửa hoặc chuyển sang package thử nghiệm.
