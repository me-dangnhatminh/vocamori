# Learning Center

## Phạm vi

Lingora dùng dữ liệu của tài khoản để dẫn người học từ trang chủ đến phiên ôn từ, bài học YouTube, kho từ, câu và deck. Tài liệu [Trancy](../trancy-rea/00-README.md) chỉ là nguồn tham khảo có nhãn quan sát/thiết kế/xác minh, không mô tả hành vi Lingora.

## Hành vi dự định

- Navigation dùng chung cho `/home`, `/learning`, `/learning/vocab`, danh mục `/learning/youtube` và màn luyện `/learning/youtube/{id}`; chỉ dẫn đến route có thật, đánh dấu trang hiện tại và dùng được bằng bàn phím, màn hẹp. Ba page `/vocabs`, `/sentences`, `/decks` đã gỡ theo [đặc tả route và token](web-route-and-ui-tokens.md).
- `/home` lấy số từ, câu, deck, thẻ đến hạn, lượt ôn và hoạt động từ tài khoản. Hành động tiếp theo ưu tiên thẻ đến hạn; khi chưa có dữ liệu thì hướng đến việc lưu hoặc học nội dung. Không dựng streak hay biểu đồ giả.
- `/learning` dẫn đến bài học YouTube và phiên ôn từ. `/learning/vocab` là kho Deck và điểm vào ôn tập theo [đặc tả active recall](active-recall-workspace.md), cho chọn deck, từ đến hạn hoặc toàn bộ, cùng độ dài phiên trước khi bắt đầu. Mỗi từ chỉ xuất hiện một lần trong phiên; thao tác đánh giá gửi một lần, giữ mutation ID khi thử lại.
- `/learning/youtube` liệt kê video đề xuất và mở từng video tại `/learning/youtube/{id}`. Màn luyện dùng YouTube IFrame player với transcript có nguồn rõ ràng. Video đề xuất có trạng thái sẵn sàng hoặc cần nhập transcript; URL tự chọn vẫn dùng được. Player, transcript, các chế độ luyện và nguồn caption được quy định chi tiết trong [đặc tả luyện YouTube](youtube-practice.md) và [đặc tả nguồn transcript](youtube-transcript-readiness.md).
- API câu vẫn lưu câu riêng của tài khoản cùng URL/thời gian nguồn nếu có; `/home` hiển thị số câu đã lưu. `/learning/vocab` giữ cả Deck rỗng và mở danh sách từ theo Deck. Không còn page danh sách câu hoặc Deck riêng.
- API xác thực token, kiểm tra payload và áp dụng RLS theo người dùng. Schema dùng `user_preferences`, `vocabs`, `decks`, `sentences`, `reviews`; migration v2 nâng cấp bảng cũ mà không xóa dữ liệu. Review có mutation ID để chống ghi trùng.
- Phiên đăng nhập được khôi phục trước khi `/home` điều hướng; đăng xuất xóa dữ liệu cục bộ kể cả khi phiên server hết hạn. Biểu mẫu đăng nhập không điền sẵn tài khoản mẫu.

## Giới hạn

Chưa có podcast, đồng bộ lịch SRS extension/web, đánh giá phát âm bằng audio hoặc transcript tự động cho mọi URL YouTube. Shadowing chỉ chấm độ khớp văn bản. Extension đọc caption đang hiện trên trang YouTube; web dùng transcript được biên tập hoặc người học cung cấp.

## Tiêu chí chấp nhận

1. Các route trên build và trả nội dung; navigation hoạt động trên màn hẹp và bằng bàn phím. Dashboard dùng số liệu đã lưu, không tạo số liệu giả.
2. Phiên ôn có thể cấu hình, hoàn tất mà không lặp từ; retry dùng cùng mutation ID. Review gửi trùng không tăng số lần.
3. API/SQL test chứng minh tài khoản không đọc hoặc sửa dữ liệu của tài khoản khác; deck rỗng được giữ và migration v2 nâng cấp schema hiện có.
4. Typecheck, test tập trung, build extension/web và HTTP smoke qua; giới hạn kiểm tra trình duyệt được ghi trong [báo cáo](../reports/learning-center.md).
