# So sánh bốn phương pháp với từ điển Anh–Việt

[Thiết kế](../../../../docs/superpowers/plans/2027-01-02-grammar-clause-competition.md#so-sánh-bốn-phương-pháp-với-cùng-dictionary) · [Kết quả phát triển](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-dictionary-evaluation.md)

## Tái hiện

Dùng Node 24.22.1, Bun 1.4.5 và Linux cho phép đo RSS. Chuẩn bị dữ liệu theo [hướng dẫn tái hiện Clause Competition](../clause-competition/README.md#chạy-lại-trên-dữ-liệu-đã-mở) ở gốc kho. Cần các thư mục `.tmp/grammar-pattern`, `.tmp/grammar-contextual` và `.tmp/grammar-competition` với các tệp đã khóa. Bước tái hiện lịch sử có dùng spaCy. Sau đó, so sánh dictionary chạy ngoại tuyến và độc lập với Python.

Đặt biến `SNAPSHOT` trỏ đến thư mục riêng chứa đúng bốn tệp phát hành [dictionary-v2.0.0](../../../../scripts/dictionary-mode.ts) theo [ADR-011](../../../../docs/architecture/decisions/ADR-011-read-only-bilingual-dictionary.md). Giữ nguyên tên `manifest.json`, `NOTICE.txt`, `en-vi.db` và `vi-en.db`. Từ gốc kho, chạy bằng Bash, dừng khi một lệnh lỗi.

```sh
set -eu
: "${SNAPSHOT:?Set SNAPSHOT to the four verified release files}"
d=packages/grammar/experiments/dictionary
out=.tmp/grammar-four
mkdir -p "$out"
bun run grammar:dictionary:export "$SNAPSHOT" "$out/index.json" > "$out/export.json"
env -u GRAMMAR_PYTHON bun run grammar:dictionary:run "$out"
(cd "$out" && sha256sum -c "../../$d/development.sha256")
bun run grammar:dictionary:bench "$out" > "$out/bench.json"
GRAMMAR_DICTIONARY_SNAPSHOT="$SNAPSHOT" bun test --timeout 60000 "$d/dictionary.test.ts" "$d/report.test.ts"
```

Dùng thư mục đầu ra riêng nếu cần giữ kết quả cũ. Các tệp kết quả trong thư mục đích được ghi lại mỗi lần chạy. Không đặt bộ từ điển hoặc dữ liệu xuất vào Git, gói ứng dụng hay thư mục phát hành. Trước khi phân phối dữ liệu dẫn xuất cần rà giấy phép, ghi công và điều khoản chia sẻ trong `NOTICE.txt`.

## Dữ liệu và suy luận

- [Xuất dữ liệu](export.ts) kiểm tra kích thước và SHA-256 theo pin của cả bốn tệp, chạy `verifySnapshot`, đọc các khối của `en-vi.db` ở chế độ chỉ đọc. Chỉ lưu khóa đơn và nhóm từ loại. Tệp `index.json.manifest.json` ghi nguồn, quy tắc, phiên bản, số lượng, mã kiểm tra và nội dung thông báo quyền sử dụng. Không cần dữ liệu đánh giá khi xuất.
- [Tra cứu](lookup.ts) chuẩn hóa theo token grammar. Các nhóm `v`, `adj`, `n` sinh ứng viên `VB`, `JJ`, `NN` cho từ viết bằng chữ cái và có thể có dấu nháy bên trong. Đó là khả năng từ vựng. Chưa xác định thì, số hay vai trò trong câu. Bỏ qua `VB` mới nếu từ thuộc bảng bất quy tắc hiện có với gốc khác. Có thể bỏ sót trường hợp đồng hình như `saw`. Không suy từ hậu tố hay bảng `forms` để thêm tín hiệu từ dictionary.
- [Bộ chuyển đổi](infer.ts) giữ nguyên luật của từng phương pháp. A+ chỉ thêm động từ hợp lệ vào bản sao của `base`. R+ dùng nhãn theo token với quan hệ trống. M+ và DM+ dùng chung tập ứng viên sau gộp với bộ hình thái. Bốn [cấu hình](config.ts) có hậu tố `:VB` nhận cùng danh sách động từ tương thích Pattern. Đối chứng A, R, M, DM dùng dữ liệu cũ. Để quay lại, dùng cấu hình `base` hoặc lệnh Clause Competition cũ.
- [Bộ chạy](run.ts) xác minh đệ quy giao thức gốc, so từng trường [dự đoán cũ](corpus.ts) và [kiểm tra thứ tự chạy](regression.ts), bật tắt dấu vết, phạm vi cấu trúc và dữ liệu chung trước khi chấm. Suy luận chỉ nhận ID và văn bản. Khi nâng phiên bản dictionary, xuất ra thư mục mới, rà nguồn, quy tắc và chênh lệch dữ liệu trước khi cập nhật khóa manifest của thí nghiệm. Đo lại toàn bộ và lưu báo cáo riêng. Giữ các bản khóa lịch sử để có thể tái hiện.

## Đọc kết quả

- `predictions.json` chứa 660 hàng theo thứ tự đầu vào. `regression.json.gz` có cả 1.630 mẫu có nhãn và 217 câu thăm dò. Dấu vết `trace-*.json.gz` ghi theo ID. `received` là tín hiệu trước khi loại trùng với nguồn cũ. Một token có thể vừa nhận vừa bỏ qua các nhãn khác nhau. `narrowed` đánh dấu nhiều ứng viên khi chuyển sang giao diện một nhãn. Bộ phân xử DM vẫn đọc được danh sách gốc.
- Trong `result.json`, xem `cases`, `passages`, `domains`, `regression` và `coverage`. Với mỗi tập chính, `metrics` có số liệu chung, từng cấu trúc, tám cấu trúc trong phạm vi M/DM (`scoped`) và cặp câu. [Bộ chấm](report.ts) ghi thay đổi theo vị trí trong `comparisons["DM+ vs DM"].rows` và các cặp tương tự. [`interaction`](statistics.ts) đo (DM+ trừ M+) trừ (DM trừ M) trên cùng các lần lấy mẫu. Chỉ số thiếu mẫu số hoặc chưa có người rà là `null`.
- Sau khi lưu điểm, [phép kiểm tra thăm dò](ablation.ts) chạy lại từng văn bản có ghi chú thay đổi khi bật từ điển. Mỗi lần tạm bỏ một nhóm của một khóa ở mọi lần xuất hiện trong văn bản. `ablation.json` liệt kê những lần đầu ra thay đổi và dự đoán khi bỏ nhóm đó. Có thể có nhiều tín hiệu thay thế nhau. Danh sách trống chưa chứng minh dữ liệu vô tác dụng.
- [Mã kiểm tra](development.sha256) bao gồm dự đoán, dấu vết, điểm và kiểm tra thăm dò. Thời gian và bộ nhớ phụ thuộc môi trường. [Benchmark](benchmark.ts) chạy ba vòng, mỗi cấu hình một tiến trình riêng mỗi vòng và đối chiếu đầu ra với dự đoán đã lưu.
