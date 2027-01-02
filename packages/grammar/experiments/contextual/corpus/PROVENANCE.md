# Bộ câu theo cặp để kiểm tra ngữ cảnh

**Bản dự thảo ngày 2027-01-02.** Một tác nhân AI chuyên soạn đề đã tự viết từng cặp cùng nhãn tạm thời cho thử nghiệm cục bộ VocaMori. Tác nhân không đọc mã nhận diện theo ngữ cảnh và không chạy bộ nhận diện để chọn hay sửa câu. Không lấy câu từ lịch sử người dùng hoặc nguồn ngoài. Không có văn bản bên thứ ba cần cấp phép lại trong tập câu này. Chưa có hai người gán nhãn độc lập hoặc phân xử. Chỉ dùng kết quả cho thăm dò.

## Cách lập mẫu

Mỗi cấu trúc có 20 cặp, gồm 10 cặp chuyển từ dương sang loại trừ, 5 cặp giữ nhãn dương và 5 cặp giữ loại trừ. Đây là mẫu chủ đích để kiểm tra sự khác nhau về ngữ nghĩa, vị trí và vai trò ngữ pháp. Không suy ra tần suất trong văn bản tự nhiên. Từng cặp có một mục tiêu tiếng Việt chung trong `intent`. Với ca loại trừ, mục tiêu này nêu căn cứ bỏ qua. Các trường `required` và `avoid` mô tả ý cần truyền đạt và cách hiểu cần tránh của từng lần xuất hiện. Người rà có thể chấp nhận cách diễn đạt tương đương. Các chi tiết ngữ cảnh giúp xác định cách hiểu, không yêu cầu chép tên riêng hay dịch nguyên câu.

`cluster` ghép những cặp khảo sát cùng một dạng ngữ cảnh trong từng nhóm. Có 103 họ, từ 6 đến 12 họ mỗi nhóm. Lấy mẫu lại theo cả họ trong từng nhóm để giữ nguyên cặp. Tác giả duy nhất và cách phân họ thủ công hạn chế khả năng khái quát. Mã dòng thể hiện nhóm và thứ tự cặp, với câu a đứng trước câu b. Không dùng mã hoặc thứ tự làm tín hiệu suy luận. Khi rà mù cần đổi mã và trộn thứ tự.

## Quy ước tạm thời

- Dùng văn bản NFC đã cắt trắng ở hai đầu, giữ xuống dòng bên trong. Khoảng UTF-16 nửa mở theo README của gói grammar. Các khoảng trong một lần xuất hiện theo thứ tự đọc. Dạng rút gọn bắt đầu tại dấu nháy khi trợ động từ gắn với chủ ngữ. Bỏ chủ ngữ xen giữa trợ động từ và phần còn lại trong câu hỏi.
- Cụm mục đích giữ tiểu từ dù đứng trước hay sau tân ngữ, giữ trọn danh sách tân ngữ, bỏ phần bổ nghĩa theo sau. Loại nguyên mẫu chỉ công dụng của dụng cụ, bổ ngữ, kết quả bất ngờ và câu hỏi gián tiếp. Cụm hoàn thành tiếp diễn thay nhãn hoàn thành chung trên cùng trợ động từ. Bị động hoàn thành có động từ khuyết thiếu nằm ngoài hai nhãn hiện tại hoàn thành và bị động đơn với động từ khuyết thiếu.
- Giữ nghĩa phủ định và loại câu hỏi kể cả khi tín hiệu nằm ngoài vùng tô. Phủ định ngưỡng trong `too-to` giữ nhãn và phủ nhận trở ngại. Thành ngữ `only too` nói sự sẵn lòng bị loại. Với `used-to`, phân biệt trạng thái hoặc thói quen trước đây với công dụng, sự quen thuộc và quá trình thích nghi. Với `manner`, đòi hỏi mệnh đề sau cụm chỉ cách thức.
- Chỉ tính nhãn khi có căn cứ trong câu. Rà kỹ các ranh giới giữa tính từ và phân từ, cách hiểu mệnh đề thời gian và lý do, câu có nghĩa ngầm, cùng những quy ước tạm thời trên trước khi khóa đáp án chính thức.

## Kiểm tra

480 văn bản riêng biệt tạo 240 cặp. Mỗi nhóm có 20 ca dương và 20 ca loại trừ theo nhãn đích. Có 267 lần xuất hiện dự kiến, trong đó 27 lần thuộc nhãn khác với mục tiêu của câu. Có 217 câu trống nhãn, 259 câu một nhãn và 4 câu hai nhãn. Tính khoảng từ phần đánh dấu thủ công bằng độ dài UTF-16LE rồi đối chiếu toàn bộ 287 khoảng bằng JavaScript `slice`. Câu dài nhất chiếm 74 đơn vị UTF-16.

Đã đối chiếu 430 văn bản đợt đầu gồm 36 câu thăm dò và 540 văn bản đợt so sánh khớp mẫu. Chuẩn hóa chữ thường, tách chuỗi chữ cái Latin và chữ số, so khớp toàn chuỗi và chuỗi con, Jaccard trên tập từ và Dice trên tập bộ ba ký tự. Không có câu trùng hoặc chứa nguyên văn một văn bản cũ sau chuẩn hóa. Giá trị lớn nhất của hai độ đo dưới 0,58 so với tập cũ, dưới 0,54 giữa các cặp khác nhau trong tập mới. Đã xem riêng các ví dụ phát triển trong kế hoạch nhóm theo ngữ cảnh. Một số cụm ngữ pháp ngắn cần kiểm tra vẫn trùng, chẳng hạn chuỗi trợ động từ phủ định. Không thể xác nhận độc lập với câu thăm dò chưa ghi lại hay với nguồn chưa có khi soạn đề. Kiểm tra tự động không loại trừ mọi tương đồng về cấu trúc hoặc nghĩa.

SHA-256 của `cases.jsonl` (UTF-8, LF, có xuống dòng cuối tệp)

```text
965139a1dad53be2b35e48a814ba421bf0cd0988ff1bc1646c43a979c6c941a2
```
