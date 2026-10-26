# Nguồn và nhập transcript YouTube

## Bằng chứng và phạm vi

YouTube IFrame Player API không trả văn bản transcript; Lingora không hứa tự lấy phụ đề cho URL bất kỳ. Xem [khảo sát nguồn](../research/youtube-transcript-options.md). [NASA SVS](https://svs.gsfc.nasa.gov/10116/) công bố VTT/SRT có thời gian cho các video Afterschool Universe và ghi công NASA/Goddard; [trang giáo dục NASA](https://imagine.gsfc.nasa.gov/educators/programs/au/resources/videos/) liên kết tới video YouTube. [Hướng dẫn SVS](https://svs.gsfc.nasa.gov/help/) nêu nội dung thuộc public domain trừ khi có ghi chú khác. Lingora dùng hai tệp VTT được xác định và giữ ghi nguồn. Gợi ý TED/BBC chưa có transcript tái sử dụng đã xác minh, nên chỉ mở video.

## Hành vi dự định

1. Bài học mặc định và bài NASA thứ hai tự tải VTT tương ứng, đã kiểm tra cue. Card video ghi rõ bài nào sẵn sàng, bài nào cần nhập transcript; không suy từ việc YouTube có CC.
2. URL tùy chọn và video chưa có transcript giữ player chính thức, hướng dẫn nhập file SRT/VTT hoặc văn bản có mốc bắt đầu kiểu `0:04 Câu` hoặc mốc ở dòng riêng. Không tải transcript từ YouTube.
3. Trước khi áp dụng, người học xem/sửa từng cue, thời gian và ngôn ngữ. Thời gian kết thúc suy ra từ mốc bắt đầu phải được hiển thị. Cue rỗng, trùng, đảo thứ tự hoặc sai thời gian bị từ chối; parser SRT/VTT cũ vẫn hoạt động.
4. Transcript đã áp dụng được lưu cục bộ theo user, video ID, ngôn ngữ và loại nguồn; tải lại trang có thể khôi phục. Xóa bản nhập trở lại track biên tập nếu có. Storage lỗi không chặn phiên học hiện tại và được báo rõ.
5. Đổi video/transcript hủy tải track cũ và đặt lại cue, bản dịch cùng trạng thái luyện tập tạm thời; dữ liệu cũ không được ghi đè video mới.
6. UI hiển thị nguồn transcript, số cue và cách thay/xóa bản nhập.

## Tiêu chí chấp nhận

- Hai track NASA parse thành cue có thời gian và gắn đúng video ID; video chưa có track không hiển thị cue Lingora cho đến khi nhập.
- Parser nhận SRT/VTT và hai bố cục văn bản có timestamp; chỉnh preview đổi cue áp dụng; thời gian sai bị từ chối. Thông báo giới hạn kích thước dùng đúng đơn vị mã đo.
- Track của tài khoản A không hiện cho B; đổi video trước khi tải xong không ghi đè video mới; track tồn tại sau reload cùng trình duyệt.
- Typecheck, test tập trung và production build qua; khoảng trống kiểm tra trình duyệt và bằng chứng nguồn ghi trong [báo cáo](../reports/youtube-transcript-readiness.md).
