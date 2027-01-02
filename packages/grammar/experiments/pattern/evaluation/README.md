# Chấm và phát lại ba phương án

Chạy từ gốc repo sau khi [cài môi trường riêng và kiểm tra mô hình](../README.md#tái-lập). Cần Python 3.10 trở lên cho bước chuẩn bị và lịch sử Git có `411859c` để đọc lại các nguồn. Dùng thư mục mới cho mỗi lần chạy để giữ dự đoán gốc.

```sh
pattern=packages/grammar/experiments/pattern
out=.tmp/grammar-pattern
python3 "$pattern/evaluation/prepare.py" "$out" --download
(cd "$out" && sha256sum -c "../../$pattern/evaluation/dataset.sha256")
bun run grammar:pattern:infer "$out/inputs.json" > "$out/predictions.json"
sha256sum "$out/inputs.json" "$out/answers.json" "$out/predictions.json"
bun run grammar:pattern:score "$out/answers.json" "$out/predictions.json" > "$out/result.json"
bun run grammar:pattern:replay "$out/answers.json" "$out/predictions.json" "$out/replay.html"
bun run grammar:browser "$out/replay.html"
bun run grammar:pattern:review "$out/answers.json" "$out/predictions.json" "$out/review.html"
```

`--download` tải 15 nguồn công khai còn thiếu vào `$out/raw`. Dùng `--raw /đường/dẫn/tới/raw` thay cho cờ này để chạy ngoại tuyến với bản đã lưu. Bỏ cả hai để chỉ chấm 480 câu trong thư mục mới và bỏ qua bước kiểm tra SHA-256 của bộ đầy đủ. Kiểm thử Chromium cho nhóm khớp mẫu cần bộ đầy đủ để chọn được đoạn có nhiều ghi chú. `inputs.json` chỉ chứa ID và văn bản. Lệnh suy luận không đọc đáp án. Nếu xuất hiện `fallback`, xem từng lý do trước khi diễn giải kết quả.

Mở `replay.html` trên máy. Trang bắt đầu ở `pattern-syntax` và lọc những văn bản có khác biệt. Chọn `pattern`, `pattern-pos` hoặc `pattern-syntax` để xem số ghi chú và vùng tô. Bỏ chọn **Chỉ xem khác biệt** để duyệt toàn bộ. Trang đọc dự đoán đã lưu và không cần máy chủ.

## Nguồn và quy tắc lấy mẫu

- [480 câu tự soạn](cases.jsonl) phân theo 12 cấu trúc, mỗi nhóm có 20 câu dương và 20 câu dễ nhầm. `target` phục vụ kiểm tra theo nhóm. `expected` chứa mọi vị trí dự kiến, `exclude` ghi lý do loại cách hiểu đích. Vùng tô dùng chỉ số UTF-16 trên văn bản NFC.
- [Quy trình chọn đoạn](prepare.py) lấy bốn đoạn liên tiếp từ mỗi tác phẩm Project Gutenberg theo thứ tự [Pride and Prejudice](https://www.gutenberg.org/ebooks/1342), [Anne of Green Gables](https://www.gutenberg.org/ebooks/45), [Great Expectations](https://www.gutenberg.org/ebooks/1400), [The Wonderful Wizard of Oz](https://www.gutenberg.org/ebooks/55) và [Treasure Island](https://www.gutenberg.org/ebooks/120). Dòng bắt đầu lần lượt là 706, 87, 113, 112 và 153, đếm từ 1. Xem [điều kiện sử dụng của Project Gutenberg](https://www.gutenberg.org/policy/permission.html).
- Hai đoạn đầu mỗi tệp phụ đề [NASA Afterschool Universe](https://science.nasa.gov/svs/afterschool-universe/) lấy theo [danh sách và mã kiểm tra](../../../../dictionary/scripts/dictionary-captions.ts) ở `411859c`, bỏ mốc thời gian và giữ xuống dòng. Hai video về vòng đời sao có lời dẫn gần giống nhau nên cùng cụm `star-life`. Xem [hướng dẫn của NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/).
- Bốn đoạn đầu mỗi tài liệu coding, security, ui, testing và documentation trong [tiêu chuẩn VocaMori](../../../../../docs/standards/) ở `411859c`, bỏ tiêu đề, bảng, siêu dữ liệu và ký hiệu định dạng chính.
- Cắt ở dấu kết câu đầu tiên tìm thấy sau 235 ký tự theo biểu thức trong script. Giữ cả văn bản không có nhãn. [Danh mục đoạn](passages.jsonl) lưu SHA-256 của từng đoạn UTF-8, cụm và đáp án. Nếu nguồn đã thay đổi, dừng và tìm bản lưu khớp. Giữ bản nguồn, hai trang HTML có trích đoạn và kết quả thô ở máy.

## Rà nghĩa độc lập

Mỗi người đọc một bản `review.html` riêng, tránh xem trang so sánh trước. [Bộ chấm](report.ts) gộp các ghi chú giống hệt nhau trong cùng văn cảnh, xếp theo mã băm và ẩn phương án cùng đáp án. Các ghi chú sai vị trí cũng được rà để tìm lỗi đảo nghĩa. Đánh giá cả phủ định, câu hỏi và cách hiểu trong văn cảnh. Chọn **Sai nghĩa** hoặc **Đảo nghĩa** thì cần lý do. Tải JSON trước khi đóng trang và dùng **Đọc lại** để tiếp tục.

```sh
bun run grammar:pattern:review "$out/answers.json" "$out/predictions.json" "$out/final.json" "$out/r1.json" "$out/r2.json"
bun run grammar:pattern:score "$out/answers.json" "$out/predictions.json" "$out/final.json" > "$out/reviewed.json"
```

Nếu hai người bất đồng, lệnh đầu báo các mã cần phân xử. Thêm đường dẫn tới JSON phân xử làm đối số cuối lệnh đó. Mỗi mã bất đồng cần một đối tượng có `verdict` bằng `ok`, `wrong` hoặc `reversed` và `reason` giải thích quyết định. Lưu cả hai phiếu ban đầu. [Bước hợp nhất](review.ts) đòi đủ mã. Các quyết định bác ghi chú được chuyển thành danh sách loại theo ID và chỉ số như `--reject` của [bộ chấm pattern](../../../scripts/score.ts). Một ghi chú khớp vị trí nhưng sai nghĩa được tính cả báo nhầm lẫn bỏ sót. Đầu ra tự động có `reviewed: false` và `reversed: null`.
