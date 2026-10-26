# YouTube Shadowing workspace — báo cáo triển khai

Ngày: 2026-10-26. Đặc tả: [`../specs/youtube-shadowing-workspace.md`](../specs/youtube-shadowing-workspace.md).

## Đối chiếu nguồn tham khảo

Snapshot HTML thứ hai người dùng gửi cho thấy bố cục `recording-mode`: video, câu gốc và bản dịch ở giữa, cụm điều khiển nghe mẫu/ghi âm/nghe lại/chuyển câu, cùng sidebar transcript. Nút nghe giọng người dùng đang disabled trong trạng thái tĩnh đó. Snapshot không chứng minh hành vi ghi âm, cách chấm hay bố cục responsive. Lingora dùng nó làm tham chiếu giao diện, không sao chép markup, icon hoặc nội dung transcript.

## Kết quả

- Shadowing có thanh điều khiển riêng ngay dưới phụ đề: loop, số thứ tự, câu trước/sau, phát lại câu gốc, ghi/dừng ghi âm, nghe lại giọng đã ghi và tốc độ. Câu gốc và bản dịch được nhấn mạnh ở vùng học; bảng transcript vẫn ở cạnh khi đủ rộng.
- Ghi âm chỉ bắt đầu khi người học nhấn nút. Video tạm dừng trong lúc ghi; `MediaRecorder` tạo bản ghi tạm để nghe lại. Nếu trình duyệt có SpeechRecognition, văn bản nhận diện được điền vào ô để người học sửa trước khi so sánh.
- Khi đổi câu, đổi chế độ, thay video, thay transcript hoặc rời trang, app dừng nhận diện, dừng media tracks, vô hiệu hóa yêu cầu cấp quyền cũ và thu hồi object URL. Nếu micro không khả dụng hoặc bị từ chối, người học vẫn có thể nhập văn bản.
- Kết quả được ghi rõ là mức khớp **văn bản**, không tuyên bố chấm phát âm hoặc độ lưu loát. Chỉnh văn bản sau khi chấm sẽ xóa kết quả cũ.

## Kiểm chứng

- `pnpm --filter @lingora/web typecheck`: đạt.
- `node tests/learning-center.test.cjs`: **16/16** đạt, bao gồm phép chấm văn bản Shadowing hiện có.
- Next.js production build trong bản sao web app tại `/tmp/lingora-web-snapshot-build-20261026/`: đạt; route `/learning/youtube` được tạo. Bản sao tách cache `.next` khỏi dev server cùng workspace.
- `git diff --check`: đạt.

## Giới hạn

- Playwright không khởi tạo được Chromium vì môi trường thiếu `/opt/google/chrome/chrome`, nên chưa kiểm tra trực quan và thao tác micro/player trên trình duyệt thật. Cần kiểm tra quyền micro, ghi/dừng/nghe lại và màn hẹp trong Chrome/Chromium.
- Web Speech API không có trên mọi trình duyệt. Khi thiếu API này, bản ghi âm vẫn nghe lại được nếu `MediaRecorder` khả dụng, còn phần so sánh cần văn bản người học nhập.
