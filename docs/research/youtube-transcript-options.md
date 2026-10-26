# Nguồn transcript YouTube — khảo sát kỹ thuật

Khảo sát ngày 2026-10-26. Đây là ghi nhận giới hạn nguồn và các hướng có thể xem xét, không phải đặc tả triển khai hay đánh giá pháp lý. Hành vi Lingora hiện tại nằm trong [đặc tả](../specs/youtube-transcript-readiness.md) và [báo cáo](../reports/youtube-transcript-readiness.md).

## Giới hạn nguồn đã khảo sát `[OBS]`

| Nguồn | Điều tài liệu nguồn cho biết | Hệ quả |
| --- | --- | --- |
| [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference) | Điều khiển phát, seek, tốc độ và một số tùy chọn CC; không có phương thức trả toàn bộ văn bản/timestamp phụ đề. | Player không tự cấp transcript cho một video bất kỳ. |
| [Captions: list](https://developers.google.com/youtube/data/reference/rest/v3/captions/list) và [download](https://developers.google.com/youtube/data/reference/rest/v3/captions/download) | `list` trả metadata, không trả nội dung; `download` yêu cầu OAuth và quyền chỉnh sửa video. | Hướng này phù hợp với creator/editor có quyền, không giải quyết video công khai nói chung. |
| [Video resource](https://developers.google.com/youtube/data/reference/rest/v3/videos) và [videos.list](https://developers.google.com/youtube/data/reference/rest/v3/videos/list) | Metadata có thể cho biết video có caption hoặc nhúng được, nhưng không có văn bản transcript. | “Có CC trên YouTube” khác “Lingora có transcript để học”. |
| [Show transcript](https://support.google.com/youtube/answer/15930243) và [automatic captioning](https://support.google.com/youtube/answer/6373554) | Người xem có thể xem transcript khi video có caption; caption tự động có thể sai hoặc chưa sẵn sàng. | Bản người học nhập cần bước xem và sửa cue. |
| [Chrome content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts), [tabCapture](https://developer.chrome.com/docs/extensions/reference/api/tabCapture) và [YouTube Developer Policies](https://developers.google.com/youtube/terms/developer-policies) | Có khả năng kỹ thuật đọc DOM/luồng media, nhưng chính sách YouTube đặt giới hạn với scraping và lưu nội dung. | Không coi cách lấy qua DOM/tab capture là nguồn transcript mặc định khi chưa xác minh quyền sử dụng và chính sách. |

## Hướng có thể xem xét `[DESIGN]`

- **Bài học biên tập:** chỉ gắn nhãn sẵn sàng khi có transcript được phép dùng, đã kiểm tra timestamp và ghi nguồn. Hai bài NASA hiện có được mô tả trong [báo cáo triển khai](../reports/youtube-transcript-readiness.md).
- **Nhập do người học chủ động:** hỗ trợ SRT/VTT và văn bản có mốc thời gian, cho preview/chỉnh sửa rồi lưu theo user/video. Đây là luồng hiện có, không phải tự tải phụ đề từ YouTube.
- **Kết nối creator/editor:** có thể khảo sát OAuth và `captions.list/download` cho video tài khoản có quyền chỉnh sửa. Cần xử lý quota, 403, token và chính sách lưu trữ trước khi đặc tả.
- **ASR với media hợp lệ:** audio/video do người dùng cung cấp hoặc được cấp phép có thể đi qua dịch vụ như [Google Cloud Speech-to-Text](https://docs.cloud.google.com/speech-to-text/docs/v1/speech-to-text-requests). Cần nguồn media riêng, chi phí, đồng ý xử lý dữ liệu và bước sửa kết quả.

## Cần xác minh trước khi mở rộng `[VERIFY]`

1. Quyền hiển thị và lưu transcript của từng video mới; người chịu trách nhiệm cập nhật khi video/cue thay đổi.
2. Nhu cầu thực tế của creator/editor trước khi thêm OAuth; quota và chính sách dữ liệu phù hợp.
3. Định dạng bản sao “Show transcript” trên thiết bị/ngôn ngữ mục tiêu bằng trình duyệt thật.
4. Chính sách áp dụng cho embed, extension và caption nếu mở rộng việc thu thập ngoài luồng người học nhập.
