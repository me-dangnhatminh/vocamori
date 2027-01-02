# Biên bản rà nhãn phát triển ngày 02-01-2027

**Chưa phân xử.** Giữ nguyên đáp án, dự đoán và mã khóa của các đợt trước. Không dùng ca tranh chấp để viết luật hoặc chọn phương pháp.

## Kiểm tra vị trí

Sau khi [tái hiện Clause và kiểm tra SHA-256](../clause/README.md#chạy-lại-trên-dữ-liệu-đã-mở), chạy trong thư mục này.

```sh
bun test --timeout 60000 corpus.test.ts
bun corpus.ts
```

Có thể truyền từng đường dẫn JSON chứa mảng [Item](../clause/evaluation/protocol.ts) sau `corpus.ts`. Công cụ chỉ in số lượng và các vị trí cần xem lại. Hàm `auditLabels` trả riêng lỗi `missing-trigger` cho từng nhãn thiếu vị trí kích hoạt. Đây là giới hạn của dữ liệu cũ.

Theo [quy ước tô](../../README.md#dữ-liệu-và-vị-trí), kiểm tra trên văn bản NFC đã cắt khoảng trắng hai đầu, dài 1–2.000 đơn vị UTF-16. Đọc từng khoảng nửa mở theo thứ tự, không nối qua phần chủ ngữ xen giữa. Từ kích hoạt phải khớp một token của đúng lần xuất hiện trong vùng tô. Với trợ động từ rút gọn, bắt đầu ở dấu nháy thẳng hoặc cong, kể cả khi gắn vào danh từ. Đối chiếu phần trích với [từ kích hoạt đã có](../../data/en/rules.json). Khi thiếu vị trí kích hoạt, chỉ kiểm tra có từ phù hợp trong vùng tô. Không tự điền từ hoặc suy ra nghĩa đúng.

| Tập có nhãn                                | Văn bản | Nhãn thiếu vị trí kích hoạt | Cần xem lại biên |
| ------------------------------------------ | ------: | --------------------------: | ---------------: |
| Phát triển ban đầu                         |     160 |                          80 |                0 |
| Câu ban đầu                                |     240 |                         131 |                0 |
| Đoạn ban đầu                               |      30 |                          46 |                0 |
| Câu Pattern                                |     480 |                         240 |                0 |
| Đoạn Pattern                               |      60 |                          35 |                0 |
| Câu và đoạn Contextual dùng lại cho Clause |     660 |                         382 |                1 |
| Tổng                                       |   1.630 |                         914 |                1 |

Không có nhãn cho 126 lượt thăm dò. Các [phiếu rà nghĩa](../clause/evaluation/README.md#rà-nghĩa-và-kiểm-tra-bỏ-sót) vẫn chờ người đọc độc lập ở cả ba đợt. Pattern có 280 mục, Contextual có 679 và Clause có 694. Các phiếu có thể trùng mục giữa các đợt. Không cộng thành số ghi chú riêng biệt.

## Ca cần phân xử

Dòng 171 của [nhãn đoạn đọc](../contextual/corpus/passages.jsonl#L171) ghi `contrast` tại `[100,103)` ở `t17-3`. Chuỗi trích là `but` bên trong `Contributing`. Cả A, C, R, S, L và Y đều tô từ độc lập `but` tại `[193,196)`. Cần người đọc xác nhận quan hệ tương phản và vị trí dự kiến. Sự trùng khớp giữa các dự đoán không thay thế phân xử.

### Điểm vị trí theo nhãn gốc trên 180 đoạn

Đối chiếu `sets.passages.results` trong [kết quả đã khóa](../clause/development.sha256) với [báo cáo Clause](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-evaluation.md).

| Mã  |  TP |  FP |  FN | Precision | Recall |
| --- | --: | --: | --: | --------: | -----: |
| A   |  82 |  10 |  33 |    89,13% | 71,30% |
| C   |  89 |  10 |  26 |    89,90% | 77,39% |
| R   |  81 |  12 |  34 |    87,10% | 70,43% |
| S   |  86 |  14 |  29 |    86,00% | 74,78% |
| L   |  94 |   3 |  21 |    96,91% | 81,74% |
| Y   | 100 |   6 |  15 |    94,34% | 86,96% |

### Độ nhạy nếu người phân xử chỉ chuyển nhãn sang `[193,196)`

Đây là giả định, chưa có kết quả sau phân xử. Với cùng dự đoán, mỗi phương pháp sẽ thêm 1 TP, bớt 1 FP và 1 FN. Mẫu số recall giữ nguyên 115. Điểm trên 480 câu không đổi.

| Mã  |  TP |  FP |  FN | Precision | Recall |
| --- | --: | --: | --: | --------: | -----: |
| A   |  83 |   9 |  32 |    90,22% | 72,17% |
| C   |  90 |   9 |  25 |    90,91% | 78,26% |
| R   |  82 |  11 |  33 |    88,17% | 71,30% |
| S   |  87 |  13 |  28 |    87,00% | 75,65% |
| L   |  95 |   2 |  20 |    97,94% | 82,61% |
| Y   | 101 |   5 |  14 |    95,28% | 87,83% |

## Câu hỏi mở trước khi khóa đề

Theo [FEAT-002](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#20-open-questions), hai người đọc cần ghi độc lập mọi khoảng, từ kích hoạt, nghĩa, ý bắt buộc, ý cần tránh và lý do loại. Lưu riêng từng bất đồng, quyết định, người phân xử và lý do. Nếu có quyết định, báo lại điểm của bản đã phân xử bên cạnh điểm gốc.

- Với `t17-3`, người gán nhãn có định chọn từ độc lập hay cần loại cả nhãn?
- Khi nào phân biệt được thói quen, sự quen thuộc và công dụng, trạng thái và hoạt động, đường đi và cách thức, thời gian và nguyên nhân? Khi nào bỏ qua hoặc cho phép hai ghi chú giao nhau?
- Bổ ngữ và thành phần bổ nghĩa nào thuộc vùng tô mục đích? Xử lý thế nào nếu vẫn có thể hiểu là công dụng?
- Người đọc độc lập xác nhận được những cách dùng mơ hồ và lời giải thích tiếng Việt nào trước khi mở rộng phạm vi?
