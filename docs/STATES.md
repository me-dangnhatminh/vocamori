# Trạng thái Lingora

Cập nhật: 2026-10-25. `[ ]` chưa làm · `[-]` đang làm · `[x]` đã kiểm chứng.

## Đã kiểm chứng

- [x] Tách extension MV3 thành feature modules và các adapter dùng chung, giữ nguyên manifest, khóa lưu trữ và hợp đồng API. Đã chạy `pnpm exec tsc --noEmit`, `pnpm test` (23/23), `pnpm build`.

## Việc tiếp theo

- [-] Sửa trải nghiệm extension: highlight nhất quán, chẩn đoán lỗi dịch, card dịch kéo được và giao diện popup/settings gọn hơn theo [đặc tả](specs/extension-experience.md).
- [-] Làm gọn card tra một từ trên trang theo ảnh đối chiếu và [đặc tả trải nghiệm](specs/extension-experience.md).
- [x] Dọn dẹp monorepo không đổi hành vi; xem [audit](reports/cleanup-audit.md) và [báo cáo kiểm chứng](reports/cleanup.md).
- [x] Chuyển cấu trúc sang pnpm workspace theo [đặc tả](specs/monorepo.md); giữ nguyên hành vi của bản WXT đang chạy. Xem [báo cáo kiểm chứng](reports/monorepo.md).
- [ ] Củng cố kiến trúc module của extension theo [đặc tả cũ](specs/extension-modularization.md); các phần còn lại được gộp vào migration WXT.
- [-] Chuyển extension sang dự án build WXT + React + TypeScript theo [đặc tả](specs/wxt-extension-migration.md).
- [ ] Cấu hình Supabase hosted và Vercel; xác minh đăng nhập, đồng bộ trên môi trường triển khai.
- [ ] Hoàn thiện hợp đồng rồi triển khai [đồng bộ từ vựng tin cậy](specs/vocabulary-sync-reliability.md), gồm phân trang, xóa offline, idempotency và xử lý xung đột.
- [ ] Xác minh trực tiếp các tương tác Trancy còn chưa rõ; xem [danh sách khoảng trống bằng chứng](trancy-rea/16-SOURCES-AND-GAPS.md) trước khi cam kết tương đương hành vi.
- [ ] Đo hiệu năng DOM scan trên trang lớn, SPA và nội dung tương tác.
- [ ] Rà soát thông báo quyền riêng tư cho văn bản gửi tới dịch vụ dịch/tra từ bên ngoài.
- [ ] Đánh giá phạm vi dịch toàn trang và nền tảng video ngoài YouTube sau khi có mục tiêu sản phẩm và bằng chứng phù hợp.

## Giới hạn đã biết

- `GET /api/words` chỉ trả tối đa 500 từ; chưa có phân trang, tombstone hay chính sách xử lý xung đột đồng bộ.
