# Quy ước tên asset thương hiệu

## Mục tiêu

Tên file logo thể hiện rõ bố cục hoặc mục đích sử dụng để designer và frontend engineer chọn đúng biến thể. Việc đổi tên không đổi nội dung hình, cách phục vụ asset hay giao diện sản phẩm.

## Tên chuẩn

| Tên | Nội dung / mục đích |
| --- | --- |
| `lingora-logo-stacked-with-tagline.svg` | Lockup xếp dọc gồm biểu tượng, wordmark và tagline |
| `lingora-logo-horizontal.svg` | Lockup ngang gồm biểu tượng và wordmark |
| `lingora-app-icon.svg` | App icon dạng vector |
| `lingora-app-icon.png` | App icon dạng raster dùng ở metadata và manifest extension |

Asset web tiếp tục được phục vụ dưới `/assets/`; asset extension tiếp tục được chép vào gốc gói extension bởi WXT. Hai thư mục `public` vẫn độc lập trong đặc tả này.

## Ràng buộc tương thích

- Cập nhật mọi tham chiếu runtime, manifest, HTML, metadata, kiểm tra và script đóng gói cùng tên file.
- Giữ nguyên đường dẫn tương đối của asset trong từng ứng dụng ngoài basename được đổi.
- ZIP extension và output MV3 phải chứa tên app icon và logo ngang mới.

## Tiêu chí chấp nhận

- Mọi tham chiếu runtime dùng các tên chuẩn trong bảng; thư mục `public` không còn bản mang tên cũ.
- Build extension/Web và kiểm tra gói extension xác nhận các asset mới tồn tại ở output tương ứng.
- `apps/extension/tests/workspace-boundaries.test.cjs` tiếp tục qua.
