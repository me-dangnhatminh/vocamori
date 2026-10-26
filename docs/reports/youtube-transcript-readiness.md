# Nguồn và nhập transcript YouTube — kết quả

Ngày kiểm chứng: 2026-10-26. [Đặc tả](../specs/youtube-transcript-readiness.md).

## Kết quả

- Màn luyện `/learning/youtube/l_hKP_WhKi4` mở **How Light Carries Information** với 36 cue VTT; `/learning/youtube/pcOxhdu5gh8` mở **Creating a Black Hole** với 30 cue. Hai tệp lấy từ [NASA SVS Afterschool Universe](https://svs.gsfc.nasa.gov/10116/) và gắn video theo [trang giáo dục NASA](https://imagine.gsfc.nasa.gov/educators/programs/au/resources/videos/). Cue rỗng cuối tệp đầu đã bỏ; UI ghi nguồn NASA/Goddard và liên kết tới SVS.
- Card NASA ghi rõ transcript sẵn sàng; TED/BBC cần nhập. URL tùy ý mở video nhưng không hứa tự tải phụ đề.
- Import nhận file SRT/VTT hoặc văn bản có mốc thời gian; preview cho sửa thời gian, nội dung và ngôn ngữ. Thời gian kết thúc suy đoán được báo trước khi dùng. Parser từ chối cue rỗng, trùng/đảo mốc, sai thời gian hoặc quá giới hạn.
- Transcript người học lưu trong localStorage theo user ID, video ID, ngôn ngữ và loại nguồn. Tải lại khôi phục bản gần nhất; xóa bản nhập trở lại track NASA. Storage lỗi không chặn phiên học hiện tại và có thông báo.
- Tải VTT có `AbortController`; đổi video hoặc áp dụng bản nhập hủy kết quả đang chờ và đặt lại cue, bản dịch, ghi âm, trạng thái lưu câu tạm thời.

## Kiểm chứng

- `node --test apps/extension/tests/learning-center.test.cjs`: **19/19**, gồm hai VTT NASA, parser timestamp, preview, tách user, khôi phục và xóa track.
- `node --test apps/extension/tests/workspace-boundaries.test.cjs`: **2/2**; web typecheck và `pnpm --filter @lingora/web build`: đạt, gồm build extension và Next production.
- `git diff --check`: đạt trong đợt triển khai.

## Giới hạn

Chưa kiểm tra player/cue trên Chrome thật do môi trường đợt triển khai thiếu `/opt/google/chrome/chrome`; việc này còn ở [trạng thái](../STATES.md). IFrame Player API không cấp toàn bộ văn bản phụ đề, nên URL YouTube bất kỳ vẫn cần transcript do người học nhập hoặc nguồn được phép khác. Bản nhập chỉ nằm trong trình duyệt hiện tại, chưa đồng bộ giữa thiết bị.
