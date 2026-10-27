# Luyện tập với transcript YouTube — kết quả triển khai

Ngày kiểm chứng: 2026-10-26. [Đặc tả](../specs/youtube-practice.md).

## Kết quả

- Màn luyện hiện nằm tại `/learning/youtube/{id}`; `/learning/youtube` chỉ liệt kê các video để chọn. Các đặc điểm workspace dưới đây thuộc trang luyện theo ID.
- Header video gọn, URL nằm trong menu; player và transcript đứng cạnh nhau khi đủ rộng. Thanh cue có câu trước/phát lại/câu sau, loop, auto-pause, tốc độ, phụ đề, gợi ý Dictation và lưu câu. Nút ở ranh giới danh sách bị vô hiệu hóa.
- Transcript có timestamp để seek, copy và lưu độc lập. Copy/lưu không seek; lưu dùng câu, URL, timestamp và mutation ID của dòng được chọn. Cuộn tay tạm dừng tự theo và có nút trở về cue hiện tại. Bản dịch tải cho cue hiện tại cùng hai cue kề. Words/Sentences dẫn đến kho đã lưu; không hiện Summary thiếu dữ liệu.
- Dictation che chữ theo độ dài từ, giữ dấu câu và có gợi ý chữ đầu; đáp án không lộ trước khi chấm. Shadowing đặt điều khiển nghe/ghi/nghe lại dưới phụ đề, tạm dừng video khi ghi; có thể sửa văn bản nhận diện trước khi so khớp. Kết quả được ghi rõ là độ khớp văn bản. Không có micro hoặc SpeechRecognition thì vẫn nhập văn bản được.
- Đổi cue, chế độ, video, transcript hay rời trang sẽ dừng nhận diện, đóng media tracks, vô hiệu yêu cầu cấp quyền cũ và thu hồi object URL.

## Bằng chứng đã ghi nhận

- Đợt màn học: `pnpm --filter @lingora/web typecheck` đạt; `node tests/learning-center.test.cjs` **16/16**, gồm mask Dictation và gợi ý chữ đầu; Next production build đạt trong bản sao web app tại `/tmp/lingora-web-snapshot-build-20261026/` do dev server cùng workspace đang dùng `.next`.
- Đợt Shadowing: web typecheck đạt; test Learning Center **16/16**, gồm phép chấm văn bản; Next production build cùng bản sao đạt. `git diff --check` đạt ở cả hai đợt. Đây là bằng chứng tại thời điểm triển khai, không phải kết quả của lượt chuẩn hóa tài liệu này.

## Giới hạn

Hai snapshot tĩnh không xác nhận hành vi runtime của sản phẩm tham khảo. Môi trường kiểm chứng khi đó thiếu Chrome/Chromium nên chưa thao tác thật với player, micro hoặc màn hẹp. YouTube và API dịch/từ điển cần mạng; web không tự lấy phụ đề YouTube cho URL bất kỳ. Web Speech API không có trên mọi trình duyệt; khi thiếu API này, việc so khớp dùng văn bản người học nhập.
