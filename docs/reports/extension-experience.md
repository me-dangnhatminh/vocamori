# Báo cáo chuẩn hóa Word highlights

Ngày 2026-10-26. Hoàn tất phần Word highlights theo [đặc tả](../specs/extension-experience.md).

## Kết quả

- Gom danh sách kiểu, nhãn và chuẩn hóa `highlightStyle` / `highlightColor` trong `src/features/preferences/highlight-style.ts`; các giá trị đã lưu trước đây vẫn giữ nguyên.
- Hiển thị color picker với cả sáu kiểu: Marker, Color, Soft, Underline, Bold và Text color.
- Soft dùng màu chọn cho wash mờ; Bold dùng màu chữ đậm; Text color chỉ đổi màu chữ.
- Cùng `highlight.css` áp dụng kiểu và màu lên preview Settings, từ đã lưu và từ gợi ý trên trang.

## Kiểm chứng

- `node --test apps/extension/tests/highlight-style.test.cjs` — 2/2 test qua.
- `node --test --test-name-pattern='highlight fetches all source terms|page vocabulary lists exact saved terms|web selection does not throw' apps/extension/tests/extension.test.cjs` — 3/3 test qua.
- `pnpm --filter @lingora/extension typecheck` — qua.
- `pnpm build:ext` — qua.

## Giới hạn

Chưa chạy toàn bộ `pnpm test` hoặc `pnpm build:web`; thay đổi nằm trong extension và phần test đã chạy tập trung vào highlight/content script.
