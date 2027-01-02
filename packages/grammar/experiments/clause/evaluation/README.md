# Chấm sáu phương pháp trên máy

Bộ chấm dùng lại [quy tắc ghép, chẩn đoán và lấy mẫu theo cụm](../../contextual/evaluation/README.md).
Xem [kế hoạch thử nghiệm](../../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-clause.md)
để tra giả thuyết và ngưỡng. Chạy từ gốc kho mã.

## Kiểm tra trên dữ liệu đã mở

Chỉ dùng đáp án cũ với dự đoán **sáu** phương pháp theo cùng thứ tự ID. Khi chưa có dấu vết,
bỏ hai đối số cuối của lệnh chấm. Giữ cả các văn bản không có ghi chú và các câu lỗi mô hình.

```sh
ev=packages/grammar/experiments/clause/evaluation
out=.tmp/grammar-clause
answers=.tmp/grammar-contextual/answers.json
bun test "$ev/evaluation.test.ts" --timeout 60000
bun "$ev/report.ts" "$answers" "$out/predictions.json" - "$out/traces.json" > "$out/before.json"
bun "$ev/review.ts" "$answers" "$out/predictions.json" "$out/review.html"
```

660 văn bản của đợt theo ngữ cảnh chỉ dùng phát triển. Thiếu bằng chứng xác nhận thì
`decision` luôn bằng `null`, kể cả khi đã có đủ phiếu.

## Rà nghĩa và kiểm tra bỏ sót

Hai người mở hai bản riêng của `review.html`. Mỗi mục gồm văn cảnh, mẫu, khoảng tô, lời giải thích
và tiêu chí ở vị trí tương ứng nếu có. Mã băm xáo thứ tự và gộp ghi chú giống nhau trong cùng
văn cảnh. Tên phương pháp, ID đề và dấu vết đều được ẩn. Chọn đúng nghĩa, sai nghĩa hoặc đảo
nghĩa và ghi lý do cho từng mục. Với hiện tại hoàn thành, dùng lựa chọn riêng khi câu kể bị
hiểu thành câu hỏi. Bộ chấm tính trường hợp này là sai nghĩa và ghi số lần trong
`statementAsQuestion`. Đọc riêng `review.html.audit.json` để xác minh văn bản không có nhãn,
kết quả trống và những vị trí ít nhất một phương pháp bỏ sót.

Mỗi người tải JSON trước khi xem phiếu khác. Mỗi mã có một `reason` khác rỗng và một
`verdict` thuộc `ok`, `wrong`, `reversed` hoặc `statementAsQuestion`. Nếu bất đồng, thêm
`"$out/tieBreak.json"` ở cuối lệnh hợp nhất, theo cùng định dạng và chỉ chứa mã bất đồng.
Thiếu phiếu hoặc còn bất đồng thì lệnh báo lỗi và giữ báo cáo sơ bộ riêng.

```sh
bun "$ev/review.ts" "$answers" "$out/predictions.json" "$out/decisions.json" "$out/r1.json" "$out/r2.json"
bun "$ev/report.ts" "$answers" "$out/predictions.json" "$out/decisions.json" "$out/traces.json" > "$out/reviewed.json"
```

## Đọc báo cáo

- `sets` tách câu đối chiếu, đoạn đọc và từng loại văn bản. Sau rà nghĩa, `before` giữ điểm vị trí
  và `initialAgreement` ghi đồng thuận trước phân xử. Bộ chấm ghép một lần theo cấu trúc và mọi
  khoảng UTF-16. Ghi chú sai nghĩa tại vị trí đúng tính cả FP và FN nếu không còn ghi chú đúng
  thay thế. Mẫu số rỗng cho kết quả `null`. `pairs` đòi cả hai câu không có FP hoặc FN.
- `results` ghi điểm tổng, 12 nhóm, ca âm, lỗi đảo nghĩa, văn bản trống và từng lý do dự phòng.
  `diagnostics` tách thiếu ứng viên, sai biên, trùng và sai lời giải thích. Với L và Y có dấu vết,
  `missByStage` phân loại vị trí còn thiếu theo lỗi vai trò, bỏ qua, lỗi dựng khoảng hoặc lý do
  khác. Ưu tiên từ kích hoạt đã gán nhãn. Trên đề cũ chỉ có thể suy ra từ giao với khoảng tô.
- `paired` so phương pháp bên trái với bên phải. L so với A và R, Y so với C, S, L và A.
  `lost` và `gained` đếm vị trí đúng bị mất và được thêm. `hidden` đếm ghi chú biến mất.
  `meaning` tính số sửa đúng và làm sai trên giao các vị trí trùng đáp án. Mỗi chỉ số trong `ci95` ghi số lượt hợp lệ ở `valid`.
  Hai lần gọi bộ lấy mẫu dùng cùng thứ tự và seed 20270102 nên cả sáu
  phương pháp và hai nhóm trọng tâm dùng chung 10.000 lượt rút cụm theo từng tầng.
- `focus` giữ cả hàng không có nhãn nhóm khi lấy mẫu. Báo riêng số nguồn và số cụm dương.
  Dưới 20 vị trí hoặc 10 cụm dương thì giả thuyết tương ứng chưa đủ bằng chứng. Kiểm tra
  recall của `purpose` và precision của `present-perfect` riêng trên đoạn đã rà.

## Điều kiện xác nhận

Chỉ dùng đề mới đã khóa qua [công cụ chuẩn bị dữ liệu](../corpus.ts). Chạy các lệnh trên
với thư mục mới và đáp án trong thư mục đó sau khi lưu dự đoán thô. Khi đã kiểm tra nguồn,
phân xử nhãn, hoàn tất hai lượt rà độc lập và kiểm tra bỏ sót, thêm `"$out/evidence.json"`
vào cuối lệnh chấm đã rà, trước dấu chuyển hướng. Công cụ đối chiếu mã SHA-256 của đầu vào,
đáp án, dự đoán và tệp khóa giao thức. Người phụ trách phải xác minh tính độc lập, quyền
sử dụng và thời điểm khóa. Phần mềm không thể thay người xác nhận các sự kiện này.

`sampleComplete` chỉ kiểm tra cơ cấu 240 cặp và 360 đoạn từ 120 nguồn. Khi đủ bằng chứng,
`decision` báo từng ngưỡng, hai giả thuyết và lợi ích riêng của cú pháp. `selected` bằng
`null` nếu cả hai phương pháp mới đều không đạt hoặc một nhóm trọng tâm thiếu bằng chứng
(`insufficient`). Vẫn báo kết quả riêng cho nhóm còn lại. Kết quả chỉ áp dụng cho thử nghiệm cục bộ.
