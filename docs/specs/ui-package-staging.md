# Đưa package UI vào workspace để kiểm chứng độc lập

## Mục tiêu

Đưa mã nguồn `packages/ui` từ `.tmp/packages-ui.zip` vào repo dưới tên `@lingora/ui` và kiểm chứng package bằng pnpm workspace trước khi tích hợp vào ứng dụng.

## Phạm vi

- Giữ `apps/web` và `apps/extension` tiếp tục dùng `@lingora/design-tokens`; không đổi import, entrypoint, giao diện hoặc hành vi runtime của hai ứng dụng.
- `@lingora/ui` là package độc lập với React/React DOM là peer dependencies. Mã nguồn package không import từ app.
- Cập nhật lockfile để cài đặt sạch và chạy các lệnh kiểm chứng package tại gốc workspace.
- Tài liệu migration trong ZIP chỉ là hướng dẫn cho giai đoạn sau, không phải thay đổi được thực hiện trong đợt này.

## Tiêu chí chấp nhận

- ZIP hợp lệ và chỉ chứa tệp dưới `packages/ui/`; mã nguồn đã được đưa vào repo.
- `pnpm install --frozen-lockfile`, `pnpm --filter @lingora/ui typecheck` và `pnpm --filter @lingora/ui test` đạt.
- Kiểm tra ranh giới package hiện có đạt; app vẫn giữ dependency/import hiện tại.
- Mọi lỗi phát hiện khi chạy thử package được sửa trong phạm vi `packages/ui` và ghi rõ trong báo cáo.
