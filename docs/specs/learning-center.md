# Learning Center

Đây là đặc tả chuẩn cho Learning Center web, gồm dashboard, Deck, vocabulary và review session. Surface YouTube được đặc tả trong [Deck và bố cục học YouTube](deck-and-youtube-wireframe.md); trạng thái kiểm chứng nằm trong [STATES.md](../STATES.md).

## Phạm vi

Lingora dùng dữ liệu của tài khoản để dẫn người học từ trang chủ đến phiên ôn từ, bài học YouTube, kho từ, câu và deck. Tài liệu [sản phẩm tham khảo](../lingora/00-README.md) chỉ là nguồn tham khảo có nhãn quan sát/thiết kế/xác minh, không mô tả hành vi Lingora.

## Hành vi dự định

- Navigation dùng chung cho `/home`, `/learning`, `/learning/vocab`, danh mục `/learning/youtube` và màn luyện `/learning/youtube/{id}`; chỉ dẫn đến route có thật, đánh dấu trang hiện tại và dùng được bằng bàn phím, màn hẹp. Ba page `/vocabs`, `/sentences`, `/decks` đã gỡ theo [đặc tả route và token](web-route-and-ui-tokens.md).
- `/home` lấy số từ, câu, deck, thẻ đến hạn, lượt ôn và hoạt động từ tài khoản. Hành động tiếp theo ưu tiên thẻ đến hạn; khi chưa có dữ liệu thì hướng đến việc lưu hoặc học nội dung. Không dựng streak hay biểu đồ giả.
- `/learning` dẫn đến bài học YouTube và phiên ôn từ. `/learning/vocab` là kho Deck và điểm vào ôn tập theo phần [Deck và active recall](#không-gian-deck-và-active-recall), cho chọn Deck, từ đến hạn hoặc toàn bộ, cùng độ dài phiên trước khi bắt đầu. Mỗi từ chỉ xuất hiện một lần trong phiên; thao tác đánh giá gửi một lần, giữ mutation ID khi thử lại.
- `/learning/youtube` liệt kê video đề xuất và mở từng video tại `/learning/youtube/{id}`. Màn luyện dùng YouTube IFrame player với transcript có nguồn rõ ràng. Video đề xuất có trạng thái sẵn sàng hoặc cần nhập transcript; URL tự chọn vẫn dùng được. Player, transcript, các chế độ luyện và nguồn caption được quy định chi tiết trong [đặc tả luyện YouTube](youtube-practice.md) và [đặc tả nguồn transcript](youtube-transcript-readiness.md).
- API câu lưu câu riêng của tài khoản cùng URL/thời gian nguồn nếu có; `/home` hiển thị số câu đã lưu và dẫn tới `/learning/vocab?tab=sentences`. Tab này cho tìm, nghe, mở nguồn và xóa câu. `/learning/vocab` giữ cả Deck rỗng và mở danh sách từ theo Deck. Không còn page danh sách câu hoặc Deck riêng.
- API xác thực token, kiểm tra payload và áp dụng RLS theo người dùng. Schema dùng `user_preferences`, `vocabs`, `decks`, `sentences`, `reviews`; migration v2 nâng cấp bảng cũ mà không xóa dữ liệu. Review có mutation ID để chống ghi trùng.
- Phiên đăng nhập được khôi phục trước khi `/home` điều hướng; đăng xuất xóa dữ liệu cục bộ kể cả khi phiên server hết hạn. Biểu mẫu đăng nhập không điền sẵn tài khoản mẫu.

## Không gian Deck và active recall

- `/learning/vocab` dùng dữ liệu tài khoản theo bố cục [active recall wireframe](../wireframe/active-recall.html): thư viện Deck, chi tiết Deck/từ, sidebar cấu hình/hoạt động và phiên ôn tập; sidebar xếp dưới nội dung trên màn hẹp.
- Danh sách Deck gồm cả Deck rỗng từ `/api/decks`; từ vựng và SRS lấy theo các trang 500 bản ghi của `/api/words?offset=`. Có tìm kiếm, sắp xếp, phân trang và `?deck=` để mở Deck tương ứng.
- Người học có thể tạo, đổi tên, xóa Deck và chuyển từ giữa các Deck qua API. Đổi tên/xóa cập nhật vocab và preferences trong một RPC giao dịch; `My words` không thể đổi tên hoặc xóa. Form thêm từ cho chọn ngôn ngữ nguồn/đích; thẻ ôn và giọng đọc dùng ngôn ngữ của từ.
- Cấu hình phiên được lưu cục bộ, gồm thứ tự, phạm vi due/new/all, Flashcard, Active Recall, Dictation hoặc Quick Quiz, số từ và hướng hỏi. Active Recall chỉ chọn từ có ngữ cảnh chứa từ đã lưu; Quick Quiz cần ít nhất hai từ cùng ngôn ngữ đích.
- Phiên chốt danh sách ID không trùng, đánh giá Again/Hard/Good/Easy qua `/api/reviews`. Lỗi lưu giữ nguyên từ, điểm đánh giá và mutation ID để retry; chỉ tiến sau khi server xác nhận.
- Activity hiển thị review thật nếu có nguồn; nếu không, chỉ hiển thị số liệu SRS có sẵn và giải thích giới hạn. Sidebar có thể ẩn/hiện, đổi rộng bằng kéo hoặc phím trên desktop và không tạo cuộn ngang trên mobile.

## Giới hạn

Chưa có podcast, đánh giá phát âm bằng audio hoặc transcript tự động cho mọi URL YouTube. Extension gửi lịch SRS lên cùng API review với web, nhưng hàng đợi offline vẫn cần chính sách xung đột tổng quát được nêu trong [đặc tả đồng bộ](vocabulary-sync-reliability.md). Shadowing chỉ chấm độ khớp văn bản. Extension đọc caption đang hiện trên trang YouTube; web dùng transcript được biên tập hoặc người học cung cấp.

## Tiêu chí chấp nhận

1. Các route trên build và trả nội dung; navigation hoạt động trên màn hẹp và bằng bàn phím. Dashboard dùng số liệu đã lưu, không tạo số liệu giả.
2. Phiên ôn có thể cấu hình, hoàn tất mà không lặp từ; retry dùng cùng mutation ID. Review gửi trùng không tăng số lần.
3. API/SQL test chứng minh tài khoản không đọc hoặc sửa dữ liệu của tài khoản khác; deck rỗng được giữ và migration v2 nâng cấp schema hiện có.
4. Typecheck, test tập trung, build extension/web và HTTP smoke qua; giới hạn kiểm tra trình duyệt được ghi trong [báo cáo](../reports/learning-center.md).
