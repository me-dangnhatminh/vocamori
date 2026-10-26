# Báo cáo: card tra từ YouTube Studio

Ngày kiểm chứng: 2026-10-26. Đối chiếu phần [card tra từ trong đặc tả YouTube hợp nhất](../specs/deck-and-youtube-wireframe.md) trên bản Next.js production và Chromium.

## Kết quả

- Nguyên nhân: card cũ là phần tử `absolute` trong cột transcript, cố định ở `top: 92px; left: 20px` dù người dùng bấm chữ trong vùng phụ đề. Phép tái hiện trước sửa cho khoảng cách từ chữ tới card 601–607px; sau sửa còn 10px.
- Card mới được đặt qua React portal và neo theo hình chữ nhật của từ bấm. Chiều rộng/vị trí được giới hạn trong viewport; nếu thiếu chỗ thì chuyển lên trên hoặc giới hạn chiều cao và cuộn nội dung. Khi từ rời vùng đọc do cuộn, card đóng.
- Card ngắn ưu tiên từ, phát âm nếu API có, bản dịch và nút Save. Mục Details mở từ loại, định nghĩa, ví dụ và ngữ cảnh; nút Save vẫn nhìn thấy khi card phải cuộn trên màn 320px. Escape/nút đóng trả focus về từ; bấm ngoài đóng card. Lưu từ vẫn gửi đúng từ, câu ngữ cảnh và timestamp video.

## Phép kiểm tra

- `pnpm --filter @lingora/web typecheck`: đạt.
- `node node_modules/next/dist/bin/next build` trong `apps/web`: đạt.
- `node --test apps/extension/tests/workspace-boundaries.test.cjs apps/extension/tests/learning-center.test.cjs`: 23/23 đạt.
- Chromium với API mô phỏng: click `steps` tại cue 00:56 trong phụ đề và transcript, kiểm tra card ngắn/Details, Save, Escape và không có lỗi JavaScript; khoảng hở 10px tại 1716×900, 390×844, 320×700. Card không ra ngoài viewport. Định nghĩa dài trên 320px tạo vùng cuộn và vẫn thấy Save. Cuộn transcript để từ biến khỏi vùng đọc sẽ đóng card.
- `git diff --check`: đạt.

Phát âm và kết quả từ điển thật phụ thuộc dữ liệu của provider; phép kiểm tra trình duyệt dùng API mô phỏng để kiểm chứng vị trí và bố cục ổn định.
