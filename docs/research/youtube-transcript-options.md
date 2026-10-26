# Nguồn transcript cho Lingora YouTube — khảo sát kỹ thuật

Ngày khảo sát: 2026-10-26. Tài liệu này ghi **quan sát đã xác minh** và **suy luận thiết kế**; đây chưa phải đặc tả triển khai hay đánh giá pháp lý. Nguồn ngoài chỉ dùng tài liệu của YouTube, Google Cloud và Chrome.

## Hiện trạng mã Lingora `[OBS]`

- Web app nhúng YouTube qua IFrame Player API; transcript chỉ được tạo bằng `parseUserCaptions()` từ SRT/VTT người dùng dán hoặc tải lên. Hàm này giới hạn `input.length` ở 200.000 đơn vị UTF-16 và tối đa 500 cue, nhưng thông báo gọi giới hạn đầu là “200 KB” — đơn vị trong thông báo chưa khớp phép đo. [Player](../../apps/web/src/features/learning-center/YouTubePlayer.tsx), [parser](../../apps/web/src/features/learning-center/captions.ts), [form nhập](../../apps/web/src/app/learning/youtube/page.tsx).
- Ba video đề xuất chỉ khai báo ID, tiêu đề, kênh và thumbnail; không có caption track hay trạng thái “sẵn sàng học”. Vì vậy chọn một video đề xuất chưa tạo ngay một phiên Shadowing/Dictation. [Danh sách video](../../apps/web/src/features/learning-center/youtube-recommendations.ts), [giao diện đề xuất](../../apps/web/src/app/learning/youtube/page.tsx).
- Extension trên trang YouTube đọc `.ytp-caption-segment` đang hiện và `video.currentTime` để dịch; lịch sử trong bộ nhớ chỉ giữ 30 đoạn gần nhất. Nó không có transcript đầy đủ để web app tự nạp trước khi học. Đây là quan sát mã hiện tại, không phải xác nhận phương pháp này được YouTube cho phép để thu thập transcript. [Content script](../../apps/extension/src/content/youtube.js).

## Giới hạn từ nguồn chính thức `[OBS]`

| Chủ đề | Điều tài liệu xác nhận | Hệ quả cho Lingora |
| --- | --- | --- |
| IFrame Player API | API điều khiển phát, seek, tốc độ và một số lựa chọn hiển thị CC (`fontSize`, `reload`); không công bố hàm trả về văn bản/timestamp phụ đề. [YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference) | Không thể lấy một transcript đầy đủ từ `YouTubePlayer` hiện có chỉ bằng cách gọi thêm phương thức API. |
| `captions.list` | Cần OAuth, tiêu tốn 50 quota units/lần, trả metadata các track chứ không trả nội dung phụ đề. [YouTube Captions: list](https://developers.google.com/youtube/data/reference/rest/v3/captions/list) | API key đơn thuần hay danh sách track không đủ cho bộ học. |
| `captions.download` | Cần OAuth và người dùng có **quyền chỉnh sửa video**; hỗ trợ tải `srt`/`vtt`, tiêu tốn 200 quota units/lần. [YouTube Captions: download](https://developers.google.com/youtube/data/reference/rest/v3/captions/download) | Có thể hỗ trợ video của chính người tạo/người được cấp quyền, không phải mọi video công khai mà người học xem. |
| `videos.list` metadata | `contentDetails.caption` cho biết video có caption hay không; `status.embeddable` cho biết thiết lập nhúng, nhưng ngay cả khi cả hai hợp lệ, response vẫn không có nội dung transcript. [YouTube video resource](https://developers.google.com/youtube/data/reference/rest/v3/videos), [Videos: list](https://developers.google.com/youtube/data/reference/rest/v3/videos/list) | Có thể kiểm tra/badge video trước khi đề xuất, nhưng “có CC trên YouTube” phải khác “đã có transcript trong Lingora”. |
| Transcript trên YouTube | YouTube cho người xem mở “Show transcript” đối với video có captions; không phải video nào cũng có captions, và captions tự động có thể sai hoặc chưa sẵn sàng. [YouTube: View video transcripts](https://support.google.com/youtube/answer/15930243), [YouTube: Use automatic captioning](https://support.google.com/youtube/answer/6373554) | Có thể hướng dẫn người dùng tự lấy nội dung để nhập; luôn cần trạng thái “không có phụ đề” và khả năng sửa câu/timestamp. |
| Chrome extension | Content script có thể đọc DOM trang đang mở; `tabCapture` có thể lấy media stream sau tương tác rõ ràng của người dùng. [Chrome content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts), [Chrome tabCapture](https://developer.chrome.com/docs/extensions/reference/api/tabCapture) | Khả năng kỹ thuật không đồng nghĩa với quyền lấy/copy nội dung YouTube. |
| Chính sách YouTube | YouTube API Services Developer Policies cấm API client scrape YouTube Applications hoặc lấy nội dung đã scrape; cũng hạn chế tải/lưu nội dung nghe nhìn và dùng công nghệ ngoài API Services để truy cập YouTube API Data. [YouTube Developer Policies](https://developers.google.com/youtube/terms/developer-policies) | Không nên chọn endpoint không công bố, scrape trang/DOM hoặc bắt âm thanh tab làm đường mặc định cho “tự tải transcript video bất kỳ” khi chưa có căn cứ quyền sử dụng và rà soát chính sách. |

## Các hướng sản phẩm `[DESIGN]`

| Hướng | Trải nghiệm khả thi | Điều kiện / giới hạn |
| --- | --- | --- |
| **Bài học biên tập có transcript được phép dùng** | Video đề xuất nào có caption SRT/VTT kèm theo thì mở là học ngay; gắn nhãn “Có transcript” và nguồn của transcript. | Cần nguồn caption/licence rõ ràng; nhập, kiểm tra timestamp và kiểm duyệt chất lượng. Không tự suy ra quyền dùng từ việc video công khai. |
| **Nhập transcript dễ hơn** | Giữ SRT/VTT; thêm luồng dán transcript có mốc thời gian từ giao diện “Show transcript”, preview các cue, sửa lệch thời gian, rồi xác nhận. Video thiếu transcript vẫn có đường thoát rõ. | Đây là nhập liệu do người dùng chủ động, không phải tự tải. Text copy từ YouTube có thể không có end time; phải suy ra từ mốc kế tiếp và cho sửa. Nguồn và quyền sử dụng cần được hiển thị rõ. |
| **Kết nối YouTube cho creator/editor** | Sau OAuth, liệt kê track và tải VTT/SRT bằng Data API cho video mà tài khoản có quyền chỉnh sửa. | Cần Google OAuth, quyền truy cập phù hợp, xử lý 403/quota, trạng thái không có caption, bảo vệ token và kiểm tra chính sách/lưu trữ. Không giải quyết video bên thứ ba nói chung. |
| **ASR cho media do người dùng cung cấp/được cấp phép** | Tải file audio/video thuộc quyền sử dụng hoặc nguồn đối tác, tạo transcript có timestamp rồi cho người học sửa. Google Cloud Speech-to-Text có thể trả word time offsets từ audio cung cấp cho API. [Google Cloud STT requests](https://docs.cloud.google.com/speech-to-text/docs/v1/speech-to-text-requests) | Cần nguồn audio riêng, chi phí, đồng ý xử lý dữ liệu và quy trình chất lượng; không phải đường vòng mặc định để trích âm thanh từ YouTube embed. |
| **Mở rộng extension đọc caption đang phát** | Về kỹ thuật có thể tạo lịch sử những cue đã chạy qua trong phiên xem. | Không có bản đầy đủ ngay khi mở video, phụ thuộc DOM/phụ đề bật và cần rà soát chính sách YouTube trước khi lưu/xuất toàn bộ nội dung. Không nên dùng làm lời hứa “auto transcript”. |

**Suy luận:** Đường ngắn nhất để video đề xuất “mở là học” là chỉ quảng bá những bài học có transcript được phép dùng và kiểm chứng trước, đồng thời cải thiện luồng nhập cho video tự chọn. OAuth dành cho creator/editor là nhánh riêng, không thể thay thế đường học từ video công khai. Kết luận này suy ra từ hiện trạng mã và giới hạn API ở trên; chưa có bằng chứng về bản quyền các video đề xuất hiện tại.

## Ưu tiên cải thiện `[DESIGN]`

1. **P0 — sửa lời hứa của danh sách video.** Gắn trạng thái riêng `Có transcript học` / `Chỉ xem video`; nút mở bài học chỉ xuất hiện cho video có cue được phép dùng và đã kiểm tra timestamp. Nếu chưa có nguồn transcript cho ba video hiện tại, ghi rõ người học cần nhập phụ đề, thay vì gợi ý rằng chọn video là luyện được ngay. Bài học mẫu nên có ít nhất một nguồn transcript mà Lingora được quyền hiển thị.
2. **P1 — giảm công nhập liệu.** Thêm định dạng dán từ “Show transcript” bên cạnh SRT/VTT, xem trước cue, chọn ngôn ngữ, sửa dòng/timestamp sai và lưu bản nhập theo `videoId + language + source` để quay lại không phải nhập lại. Nếu bản dán chỉ có mốc bắt đầu, suy ra mốc kết thúc từ câu tiếp theo và yêu cầu xem trước trước khi học. Đồng thời sửa thông báo giới hạn `200 KB` vì mã hiện đo `input.length`, và đánh giá lại giới hạn 500 cue cùng hiệu năng transcript dài.
3. **P2 — tích hợp creator/editor nếu có nhu cầu thật.** Kết nối Google OAuth riêng, dùng `captions.list/download` cho video có quyền chỉnh sửa, xử lý 403/quota/không có track và chính sách lưu dữ liệu. Đăng nhập email/password Supabase hiện tại không cấp quyền YouTube.
4. **P3 — ASR từ nguồn media hợp lệ.** Cho người dùng tải audio/video của họ hoặc nội dung được cấp phép; xử lý bất đồng bộ, có trạng thái/chi phí/chỉnh sửa kết quả. `tabCapture` và đọc DOM YouTube chỉ là hướng thử nghiệm sau khi xác minh quyền sử dụng và chính sách, không phải fallback tự động cho video bất kỳ.

**Tiêu chí sản phẩm nên đo:** tỷ lệ video gợi ý mở ra có thể bắt đầu một cue ngay; thời gian từ chọn video đến cue đầu tiên; tỷ lệ import thành công/thất bại theo định dạng; số lần người học phải nhập lại cùng transcript; lỗi đồng bộ timestamp trên video thật. Đây là đề xuất phép đo, chưa có telemetry trong mã hiện tại.

## Điểm cần xác minh trước khi triển khai `[VERIFY]`

1. Có nguồn transcript kèm quyền hiển thị/lưu cho từng video đề xuất hay không; ai chịu trách nhiệm cập nhật khi video/cue thay đổi.
2. Định dạng bản sao “Show transcript” thực tế trên các ngôn ngữ/thiết bị mục tiêu, và liệu thao tác copy giữ timestamp hay không. Cần test bằng trình duyệt thật, không suy từ HTML Trancy.
3. Có nhu cầu thực tế từ creator/editor để biện minh chi phí OAuth + quota hay không.
4. Cách sử dụng YouTube embed, extension và nội dung caption của Lingora có phù hợp chính sách YouTube hiện hành hay cần điều chỉnh; cần người phụ trách chính sách/pháp lý đánh giá trước khi mở rộng việc thu thập.
