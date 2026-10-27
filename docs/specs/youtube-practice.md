# Luyện tập với transcript YouTube

## Nguồn tham khảo

Hai snapshot HTML sản phẩm tham khảo do người dùng cung cấp cho thấy bố cục video, cue đang học, thanh điều khiển, transcript và chế độ ghi âm. Chúng không chứng minh logic nút, nguồn dữ liệu, đánh giá hay màn hẹp. Lingora dùng component và API của mình; không sao chép markup, icon hoặc nội dung sản phẩm tham khảo. Nguồn transcript được quy định riêng trong [đặc tả transcript](youtube-transcript-readiness.md).

## Hành vi dự định

- `/learning/youtube/{id}` ưu tiên player và transcript; `/learning/youtube` liệt kê video gợi ý. URL video mới nhập trong điều khiển gọn sẽ cập nhật route. Có previous/replay/next, loop, auto-pause, tốc độ, chế độ phụ đề và lưu câu. Nút phụ thuộc cue phải vô hiệu hóa khi không có cue hoặc ở ranh giới danh sách.
- Bảng transcript hiển thị cue có timestamp, bản dịch khi sẵn sàng và trạng thái cue hiện tại. Cuộn tay tạm dừng tự theo; có nút quay về cue đang phát. Mỗi dòng có seek, copy câu gốc và lưu câu riêng; copy/lưu không gọi seek. Lưu giữ văn bản, URL và timestamp của đúng dòng, mutation ID ổn định khi retry.
- Subtitles là bảng chính. Words/Sentences dẫn đến kho đã lưu; không giả định có dữ liệu riêng cho video. Summary chỉ xuất hiện khi có nguồn tóm tắt thật.
- Dictation che đáp án trong transcript và vùng học trước khi chấm, giữ dấu câu; có nhập câu trả lời và gợi ý chữ đầu. Phép chấm phân biệt từ thiếu, sai, thừa, bỏ qua dấu câu và không tự điền đáp án trống.
- Shadowing đặt câu gốc/bản dịch cùng chuỗi nghe mẫu → ghi âm → nghe lại → so khớp ở vùng học. Micro chỉ bắt đầu khi người học bấm; video tạm dừng khi ghi. Ghi/dừng, nghe lại bản ghi khi có, văn bản nhận diện có thể sửa, và phép chấm **độ khớp văn bản** phải rõ ràng. Khi thiếu hoặc bị từ chối quyền micro/SpeechRecognition, người học vẫn nhập văn bản để so khớp.
- Khi đổi cue, chế độ, video, transcript hoặc rời trang, dừng nhận diện/recording, đóng media tracks và thu hồi object URL. Không để kết quả bản dịch, cue hay ghi âm của ngữ cảnh trước ghi đè ngữ cảnh mới.
- Điều khiển có tên truy cập, dùng được bằng bàn phím và không tràn trên màn hẹp.

## Tiêu chí chấp nhận

1. Điều khiển cue không chọn chỉ số ngoài danh sách; copy/lưu không seek và payload lưu mang đúng câu, URL, timestamp.
2. Dictation không lộ đáp án trước khi chấm; test câu trả lời trống, từ thừa và gợi ý chữ đầu.
3. Ghi âm Shadowing chỉ bắt đầu sau thao tác rõ ràng; dừng và giải phóng tài nguyên khi đổi ngữ cảnh. Không gọi điểm so khớp văn bản là điểm phát âm.
4. Trường hợp micro không khả dụng vẫn nhập/chấm văn bản được. Typecheck, test tập trung và build web qua; khoảng trống kiểm tra trình duyệt ghi trong [báo cáo](../reports/youtube-practice.md).
