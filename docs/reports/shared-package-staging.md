# Kiểm chứng bản shared mới độc lập

Ngày kiểm chứng: 2026-10-27, Linux, Node.js 24.22.1, pnpm 12.5.1. [Đặc tả](../specs/shared-package-staging.md).

## Kết quả

- `.tmp/packages-shared.zip` có SHA-256 `2491612db8f816e04cf0932af584114b8a23aa6f580bb6ee9696d33787d2fb3e`; CRC hợp lệ. ZIP gồm 14 tệp thường dưới `packages/shared/`, không có đường dẫn vượt thư mục, symlink hoặc tên tệp trùng.
- Đã đưa nội dung vào `packages/shared-candidate/` với tên workspace `@lingora/shared-candidate` để tránh trùng tên với `@lingora/shared` đang được hai app dùng. Chín tệp `src/` khớp từng byte với ZIP. Lockfile đã có package thứ bảy; `pnpm install --frozen-lockfile --offline` đạt.
- ZIP thiếu `esbuild` trong devDependencies dù test cần nó; đã khai báo dependency này. Typecheck ban đầu lỗi vì `tsconfig` kế thừa lib ES2017, thiếu kiểu `Intl.Segmenter` và `Object.fromEntries`; đã khai báo `ES2022`, `ES2022.Intl` và `DOM` riêng cho package thử nghiệm.
- `pnpm --filter @lingora/shared-candidate test` đạt 8/8; typecheck của package và `pnpm typecheck` toàn workspace đạt. Test shared hiện tại cùng test ranh giới workspace đạt 6/6. Test ranh giới nay quét cả mã nguồn package thử nghiệm.
- Mã nguồn `apps/web`, `apps/extension` và `packages/shared` hiện tại không đổi; không có import package thử nghiệm từ hai app. `git diff --check` đạt.

## Giới hạn

Các test mới chạy logic thuần túy và bundle các module trên Node.js 24; chưa thay app sang package mới, chưa xác minh tương thích API với toàn bộ consumer hoặc hành vi trong browser. `MIGRATION.md` và ví dụ import `@lingora/shared` trong README của ZIP là kế hoạch cho đợt sau, chưa phải thay đổi đã áp dụng.
