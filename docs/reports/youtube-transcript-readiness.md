# YouTube transcript readiness and import — kết quả

Ngày kiểm chứng: 2026-10-26. Đặc tả: [`../specs/youtube-transcript-readiness.md`](../specs/youtube-transcript-readiness.md).

## Đã triển khai

- `/learning/youtube` mở mặc định video **How Light Carries Information** với 36 cue VTT; video **Creating a Black Hole** có 30 cue. Hai file được lấy từ [NASA SVS Afterschool Universe](https://svs.gsfc.nasa.gov/10116/), gắn với [link YouTube trên trang giáo dục NASA](https://imagine.gsfc.nasa.gov/educators/programs/au/resources/videos/). Cue rỗng cuối file đầu được loại khỏi bản trong app. UI ghi nguồn NASA/Goddard và liên kết về SVS.
- Card NASA ghi rõ transcript sẵn sàng; TED/BBC ghi rõ cần thêm transcript. URL YouTube tùy ý mở video nhưng không nhận lời hứa tự tải phụ đề.
- Người học nhập file SRT/VTT hoặc dán dạng `0:04 Câu`/mốc thời gian ở dòng riêng. Bước preview cho sửa thời gian, nội dung và ngôn ngữ trước khi áp dụng; thời gian kết thúc suy đoán được thông báo. Parser từ chối cue rỗng, trùng/đảo mốc, sai thời gian hoặc quá giới hạn.
- Transcript người học đã áp dụng lưu trong localStorage theo user ID, video ID, ngôn ngữ và kiểu nguồn (file/paste). Khi trở lại bài học, bản gần nhất được khôi phục; có thể xóa bản đã lưu để trở lại track NASA. Nếu storage lỗi, bài học vẫn dùng được trong phiên hiện tại và UI nói rõ không được lưu.
- Tải VTT có AbortController; đổi video hoặc áp dụng bản nhập hủy kết quả đang chờ. Việc thay transcript đặt lại cue, bản dịch, tiến trình ghi âm và trạng thái lưu câu tạm thời.

## Kiểm chứng

- `node --test apps/extension/tests/learning-center.test.cjs`: 19/19 qua. Bao gồm parser với cả hai file NASA, input timestamp, chỉnh bản nháp, dữ liệu tách theo user và khôi phục/xóa track.
- `node --test apps/extension/tests/workspace-boundaries.test.cjs`: 2/2 qua.
- `pnpm --filter @lingora/web typecheck`: qua.
- `pnpm --filter @lingora/web build`: qua, gồm build extension và Next.js production.
- `git diff --check`: qua.

## Giới hạn còn lại

- Chưa kiểm tra thao tác player và đồng bộ cue trên Chrome thật trong môi trường này: Playwright báo thiếu Chrome tại `/opt/google/chrome/chrome`. Việc này vẫn được theo dõi riêng trong [`../STATES.md`](../STATES.md).
- IFrame Player API chỉ điều khiển phát video, không cấp toàn bộ văn bản phụ đề. Tự lấy transcript cho URL YouTube bất kỳ vẫn ngoài phạm vi; xem [khảo sát nguồn](../research/youtube-transcript-options.md).
- Transcript người học chỉ lưu trong trình duyệt hiện tại, chưa đồng bộ giữa thiết bị.
