# So sánh luật theo ngữ cảnh trên Passage Card

[Thử nghiệm](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-v3.md) giữ 12 cấu trúc. A là `pattern`, C là `pattern-syntax`. R (`contextual`) và S (`contextual-syntax`) dùng chung [quy trình chọn nghĩa theo ngữ cảnh](engine/README.md), S nhận thêm từ loại và quan hệ cú pháp từ mô hình của C. Xem [kết quả sơ bộ và giới hạn](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-v3-evaluation.md). Đây là mã thử cục bộ, chưa tích hợp vào Web, Extension hoặc bộ dữ liệu từ điển.

## Tái lập từ gốc repo

Dùng [môi trường Python đã ghim của nhóm khớp mẫu](../pattern/README.md#tái-lập) và giữ biến `GRAMMAR_PYTHON` trong cùng shell. Chạy [R riêng](engine/README.md#chạy-từ-gốc-repo) chỉ cần Bun. Nếu thư mục dưới đây đã có dữ liệu, đổi `out` sang thư mục mới để giữ nguyên dự đoán thô của lần trước.

```sh
contextual=packages/grammar/experiments/contextual
out=.tmp/grammar-contextual
(cd "$contextual" && sha256sum -c frozen.sha256 && sha256sum -c protocol.sha256)
(cd "$contextual/corpus" && sha256sum -c labels.sha256)
python3 -B "$contextual/corpus/prepare.py" "$out" --download
root=$PWD
(cd "$out" && sha256sum -c "$root/$contextual/corpus/dataset.sha256")
bun run grammar:contextual:infer "$out/inputs.json" "$out/traces.json" > "$out/predictions.json"
(cd "$out" && sha256sum -c "$root/$contextual/corpus/predictions.sha256")
bun run grammar:contextual:score "$out/answers.json" "$out/predictions.json" - "$out/traces.json" > "$out/result.json"
bun run grammar:contextual:review "$out/answers.json" "$out/predictions.json" "$out/review.html"
bun run grammar:contextual:replay "$out/answers.json" "$out/predictions.json" "$out/replay.html" "$out/traces.json"
bun run grammar:browser "$out/replay.html"
```

- `--download` chỉ tải tệp công khai còn thiếu. Dùng `--raw .tmp/grammar-contextual/raw` thay thế để chạy ngoại tuyến với bản đã lưu. Nếu SHA-256 khác, tìm lại đúng bản nguồn trước khi so sánh. Bỏ cả hai cờ để dùng riêng 480 câu, bỏ hai lệnh xác minh tệp trong `$out` và kiểm thử trình duyệt của bộ đầy đủ. Không chạy các lệnh phụ thuộc nếu bước trước lỗi.
- [Bộ chuẩn bị](corpus/prepare.py) tách ID và văn bản khỏi nhãn trước khi suy luận. Mỗi phương án nhận cùng đầu vào. Dự đoán và dấu vết có mã kiểm tra riêng. Kiểm tra lỗi mô hình trong `fallback` trước khi diễn giải điểm. Bỏ đối số dấu vết khi suy luận để kiểm tra lại bằng `cmp`.
- [Hướng dẫn chấm](evaluation/README.md) mô tả hai lượt đọc độc lập, phân xử và cách tính lại điểm. Phiếu đọc mù dùng `review.html`. Người chấm không xem trang so sánh trước khi hoàn thành phiếu. Hai lượt gán nhãn đầu vào độc lập là công việc riêng, cần đọc cả văn bản trống.
- Mở `replay.html` để duyệt các kết quả đã lưu. Mặc định là `contextual` và bộ lọc **Có khác biệt**. Chuyển giữa bốn phương pháp trên cùng văn bản. Chọn **Câu cùng cặp** hoặc lọc **contextual và contextual-syntax khác nhau**. Mục **Vì sao có kết quả này?** hiển thị căn cứ tạo hoặc bỏ qua ứng viên của R và S nếu có dấu vết. Bản dịch và từ vựng chưa có dữ liệu ở trang so sánh.
- Các tệp nguồn, đầu vào, phiếu, dấu vết và HTML có thể chứa trích đoạn. Chỉ giữ trên máy. Để dừng thử nhóm theo ngữ cảnh, dùng lại [bản xem trước pattern](../../README.md) hoặc [so sánh nhóm khớp mẫu](../pattern/evaluation/README.md) mà không thay đổi dữ liệu ứng dụng.

## Mẫu và nguồn

[480 câu tự soạn](corpus/cases.jsonl) dùng [103 họ câu và quy ước gán nhãn](corpus/PROVENANCE.md). Bốn cặp chỉ khác dấu câu hoặc xuống dòng sau khi bỏ khoảng trắng và ký hiệu. Giữ các cặp này trong cùng họ. [Kiểm thử dữ liệu](../../tests/contextual.test.ts) kiểm tra trùng giữa các cặp, số lượng từng loại, nguồn, mã kiểm tra và các trường bắt buộc.

[Danh mục](corpus/manifest.json) ghi URL gốc, đường dẫn bản tải và SHA-256 nội dung UTF-8 bỏ BOM đầu tệp. [Nhãn đoạn](corpus/passages.jsonl) chỉ lưu vị trí, hướng dẫn về nghĩa, thông tin nhóm và mã kiểm tra. [Bộ trích](corpus/extract.py) chuẩn hóa NFC, lấy ba đoạn liên tiếp từ phần đầu mỗi nguồn, cắt ở dấu kết câu hợp lệ đầu tiên tính từ ký tự thứ 186. Chọn nguồn có đủ ba đoạn, mỗi đoạn tối đa 550 ký tự. Giữ 99 đoạn không có nhãn. Không dùng lịch sử người học.

- Văn xuôi gồm chương đầu của 20 tác phẩm từ [Standard Ebooks](https://standardebooks.org/), mỗi tác phẩm của một tác giả khác nhau. Lấy nội dung thẻ đoạn văn sau khi bỏ đầu trang, chân trang và đề từ. Xem thông tin bản quyền ở từng kho sách trong danh mục.
- Phụ đề tiếng Anh gồm 20 video tìm qua [NASA Image and Video Library](https://images.nasa.gov/) với từ khóa `explained` và `discovery`. Giữ xuống dòng, bỏ mốc thời gian và thông tin VTT. Có tiếng động và câu ngắt bất thường. Xem [hướng dẫn sử dụng của NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/). Mỗi video là một cụm. Các video có thể cùng đơn vị sản xuất hoặc loạt chương trình, ví dụ s01 và s09 có chung tiền tố mã tư liệu.
- Kỹ thuật gồm 20 README trên GitHub. Lọc bảng, khối mã, ảnh, tiêu đề và dòng liên kết theo script. Dùng các khối dài tối thiểu 70 ký tự có dấu câu. [Tham chiếu giấy phép](corpus/rights.json) ghi mã nguồn, URL dự án và một tệp điều khoản tại commit đã lấy mẫu. Kiểm tra thông báo cụ thể trong dự án trước khi tái sử dụng.

Đã so sánh từng đoạn với các đoạn còn lại, các câu theo cặp và dữ liệu phát triển đã lưu, gồm 970 văn bản của hai đợt đầu cùng các câu thăm dò. Tách chuỗi chữ và số ASCII viết thường rồi tính Jaccard trên các tập cụm năm từ liên tiếp. Mức cao nhất giữa hai đoạn mới là 0,172, giữa đoạn mới và phần còn lại là 0,030. Phép đo này không loại trừ nội dung tương đồng hoặc quan hệ cùng nguồn.

Mẫu thuận tiện, có giới hạn về giọng văn, chủ đề và nguồn. Không suy ra 60 tác giả độc lập. Đáp án do AI soạn trước khi suy luận, còn cần người đọc rà soát. Quy ước tạm thời tính cụm mục đích đến hết tân ngữ hoặc mệnh đề bổ ngữ cần thiết, bỏ phần bổ nghĩa sau danh từ. Loại `have got` chỉ sở hữu khỏi nhãn hoàn thành trong tập đọc. Các hướng dẫn nghĩa của đoạn dùng chung theo cấu trúc, ít chi tiết hơn bộ câu. Không dùng các nhãn này thay phán quyết ngữ nghĩa.

## Kiểm thử và chi phí

Chuẩn bị [540 đầu vào cũ](../pattern/evaluation/README.md) tại `.tmp/grammar-pattern` trước bước hồi quy. Đo chi phí trên Linux với môi trường đã ghim. [Bảng đo](cost.json) giữ các lần khởi động, thông số và phân vị. Benchmark C chạy một tiến trình phân tích cú pháp, không tính tiến trình B dùng để đối chiếu nhãn trong CLI. S cũng chỉ chạy một tiến trình Python. Lần đo ghi dấu vết gồm cả truyền JSON.

```sh
bun test --timeout 60000 packages/grammar/tests "$contextual/inference.test.ts" "$contextual/evaluation/evaluation.test.ts"
bun run grammar:contextual:regression > "$out/regression.json"
bun run grammar:contextual:bench > "$out/cost.json"
```
