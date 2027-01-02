# Chấm bốn phương án ngữ pháp

Chạy từ gốc repo với ba tệp cùng thứ tự ID trong thư mục cục bộ của lần chạy. Chỉ mở đáp án sau khi đã lưu dự đoán thô. Xem [quy ước và ngưỡng cho nhóm theo ngữ cảnh](../../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-v3.md).

```sh
ev=packages/grammar/experiments/contextual/evaluation
out=.tmp/grammar-contextual # Hoặc dùng thư mục đã tạo khi suy luận
bun test "$ev/evaluation.test.ts"
bun "$ev/report.ts" "$out/answers.json" "$out/predictions.json" - "$out/traces.json" > "$out/before.json"
bun "$ev/review.ts" "$out/answers.json" "$out/predictions.json" "$out/review.html"
```

Khi không có dấu vết, bỏ cả hai đối số cuối của lệnh chấm tự động. Bộ chấm vẫn tính cả các câu dùng phương án dự phòng. `fallback.events` đếm theo câu, `reasons` tách riêng từng nguyên nhân, kể cả `timeout`. Danh sách `fallback` của tập ghi ID văn bản bị ảnh hưởng.

## Rà nghĩa trên máy

Hai người đọc mở hai bản riêng của trang HTML. Chưa xem kết quả so sánh hoặc trao đổi trước khi lưu từng phiếu. Trang sử dụng [mẫu phiếu của nhóm khớp mẫu](../../pattern/evaluation/review.html), xáo thứ tự theo mã băm và gộp các ghi chú trùng cả văn bản, cấu trúc, mẫu, khoảng và lời giải thích. Tên phương án và dấu vết được loại khỏi dữ liệu trang. Ghi chú khớp vị trí có thêm ý bắt buộc và cách hiểu cần tránh nếu đáp án có ghi. Vẫn cần rà mọi dự đoán khác để phát hiện đảo nghĩa.

Đánh giá nghĩa theo văn cảnh, kể cả phủ định và loại câu hỏi. Bác lời giải thích chỉ nhắc tên cấu trúc khi thiếu ý bắt buộc. Chọn **Đúng nghĩa**, **Sai nghĩa** hoặc **Đảo nghĩa** và ghi lý do cho từng mục. Tải JSON trước khi đóng trang. Dùng **Đọc lại** để tiếp tục chấm. Mỗi tệp là một đối tượng có khóa là mã trên phiếu, giá trị có `verdict` bằng `ok`, `wrong` hoặc `reversed` và `reason` là chuỗi khác rỗng.

```sh
bun "$ev/review.ts" "$out/answers.json" "$out/predictions.json" "$out/decisions.json" "$out/r1.json" "$out/r2.json"
bun "$ev/report.ts" "$out/answers.json" "$out/predictions.json" "$out/decisions.json" "$out/traces.json" > "$out/reviewed.json"
```

Nếu bất đồng, thêm `"$out/tieBreak.json"` cuối lệnh hợp nhất rồi chạy lại. Phiếu phân xử phải dùng cùng định dạng và chứa đúng các mã bất đồng. Bộ chấm kiểm tra lại cả hai phiếu và phân xử trong `decisions.json`. `initialAgreement` tính theo số mã có cùng đánh giá ban đầu. Phần mềm không thể xác nhận danh tính hoặc tính độc lập của người đọc. Thiếu phiếu hoặc còn bất đồng thì giữ báo cáo tự động với `reviewed: false`, `pending` bằng số mục cần rà và `decision: null`. Không suy ra ý nghĩa hay mức đồng thuận từ vị trí.

## Đọc báo cáo

- `sets` chia theo câu, đoạn và từng loại đoạn. `before` giữ điểm vị trí khi có rà nghĩa. `results` ghi TP, FP, FN, precision, recall, số văn bản không có dự đoán và cả 12 nhóm trong `byConcept`. `absent` liệt kê nhóm thiếu đáp án dương. Mẫu số rỗng cho kết quả `null`. [Bộ chấm pattern](../../../scripts/score.ts) ghép đúng ID và mọi khoảng UTF-16 một lần. Ghi chú đúng vị trí bị bác tính cả FP và FN nếu không còn ghi chú đúng thay thế. Lỗi đảo nghĩa tính trên mọi dự đoán, kể cả bản trùng.
- `pairs` chỉ tính đạt nếu cả hai câu không có FP hoặc FN. Bước kiểm tra đối chiếu quan hệ khai báo với sự có mặt của nhãn đích và đòi hai câu cùng cụm. Thay đổi lời giải thích trong cặp giữ nhãn dương dựa vào đánh giá từng ghi chú theo ý bắt buộc. Kết quả trước rà nghĩa chỉ xác nhận cấu trúc.
- `diagnostics` phân loại các trường hợp khớp vị trí nhưng sai nghĩa (`explanation`), bản trùng, lệch ranh giới (`boundary`) và dự đoán thừa còn lại (`unsupported`). Sau khi ghép chính xác, ghép tối đa một–một các khoảng giao nhau cùng cấu trúc. Với các đáp án còn thiếu, dấu vết R và S giúp phân biệt không có từ kích hoạt cùng cấu trúc trong vùng đáp án (`noCandidate`) và có ứng viên nhưng không khớp (`rejectedCandidate`). Đây là suy luận dựa trên vị trí. `abstained` đếm mọi ứng viên không chọn nghĩa, kể cả trường hợp loại đúng. Không có dấu vết thì ghi `untracedMiss`.
- `paired` so sánh phương án trước dấu trừ với phương án sau. `gained` và `lost` đếm ghi chú đúng theo cấu trúc và vị trí. `meaning` ghi số sửa đúng, làm sai và không đổi trên `intersection` đáp án cả hai cùng khớp vị trí. `hiddenWrong` và `hiddenCorrect` đếm dự đoán biến mất ngoài chuyển đổi trên phần giao. `netRate` bằng số sửa đúng trừ số làm sai, chia cho kích thước phần giao.
- `ci95` dùng phân vị của 10.000 lượt lấy mẫu lại, seed 20270102. Mỗi lượt dùng chung cụm cho bốn phương án, rút nguyên họ câu trong từng nhãn đích hoặc nguyên nguồn trong từng loại đoạn. `valid` đếm lượt có mẫu số xác định. Đọc kèm số cụm và recall toàn tập, nhất là khi ít nguồn hoặc ít vị trí chung.
- `sampleComplete` chỉ kiểm tra quy mô và cơ cấu lấy mẫu. `decision` áp dụng ngưỡng định lượng khi đủ quy mô và đã phân xử. Việc kiểm chứng nguồn, khóa đáp án độc lập, chấp thuận chi phí và quyết định sử dụng cần bằng chứng riêng.
