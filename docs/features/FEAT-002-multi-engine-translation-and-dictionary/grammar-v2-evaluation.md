---
id: DOC-GRAMMAR-EVAL-002
title: Kết quả so sánh ba bộ nhận diện ngữ pháp cho Passage Card
type: report
status: draft
owner: backend
version: 1.0.1
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: observed
depends_on:
  - PLAN-002-V2
  - FEAT-002
related_docs:
  - DOC-GRAMMAR-EVAL-001
  - DOC-TRACE-001
---

# Kết quả so sánh các phương pháp khớp mẫu · Đợt 2

**Chưa phương án nào đạt precision 95% trên hai tập mới.** Trên 60 đoạn đọc, C tìm đúng thêm 7 trường hợp so với A, đồng thời báo nhầm thêm 1 lần. C vẫn sai 5 trong 33 ghi chú. Hai người đọc độc lập chưa rà nghĩa tiếng Việt. Theo [tiêu chí đã chốt](grammar-poc-v2.md#5-quy-tắc-chọn-phương-án), giữ `pattern` ở mức thử nghiệm và chưa mở rộng lên 50 cấu trúc.

## Phép đo

A gọi [pattern](../../../packages/grammar/src/index.ts) ở `411859c`. B (`pattern-pos`) thêm nhãn từ loại (POS). C (`pattern-syntax`) dùng cùng nhãn và thêm quan hệ phụ thuộc. [Môi trường, cấu hình và kiểm thử hồi quy](../../../packages/grammar/experiments/pattern/README.md) dùng spaCy 3.8.11 và en_core_web_sm 3.8.0 cục bộ. Trên 430 ca đã biết, tắt từng tín hiệu khôi phục đúng phương án trước. A tái hiện [kết quả v1](grammar-evaluation.md). C đạt 130 khớp và 4 báo nhầm trên 240 câu cũ, tương đương precision 97,0%. Những câu đó đã dùng khi viết quy tắc.

Agent viết quy tắc và bên soạn đề làm việc với ngữ cảnh tách biệt. Đề và nhãn do AI soạn, chưa có người xác nhận độc lập. [Bộ đề](../../../packages/grammar/experiments/pattern/evaluation/dataset.sha256) được giữ riêng đến khi chốt [mã suy luận](../../../packages/grammar/experiments/pattern/frozen.sha256). Cả ba nhận cùng văn bản theo thứ tự, lưu kết quả trước khi chấm. Chạy lại thu được cùng SHA-256 của dự đoán `da5a47bce6047a0d9d414069c22a3b4755a60b0d377fb7085610aa68f7a38b09`. Không chỉnh bộ nhận diện theo lỗi mới.

- 480 câu có chủ đích, mỗi cấu trúc 20 câu dương và 20 câu loại trừ. Đã kiểm tra trùng với dữ liệu cũ và thay bảy câu gần trùng trước khi chốt.
- 60 đoạn tự nhiên từ năm tác phẩm, mười tệp phụ đề và năm tài liệu kỹ thuật. 31 đoạn không có nhãn. 35 lần xuất hiện chỉ thuộc 6 trong 12 cấu trúc. Hai phụ đề về vòng đời sao gần giống nhau. Xem [nguồn, cách lấy mẫu và lệnh tái lập](../../../packages/grammar/experiments/pattern/evaluation/README.md).
- [Bộ chấm](../../../packages/grammar/experiments/pattern/evaluation/report.ts) ghép một lần theo ID cấu trúc và chính xác mọi khoảng UTF-16 trên văn bản NFC. Sai vùng tô có thể tính cả báo nhầm và bỏ sót. Không có trường hợp B hoặc C phải quay về A trên 540 văn bản.
- Có 280 ghi chú riêng biệt sau khi gộp theo văn cảnh và nội dung, gồm 249 ghi chú khớp ID và vị trí. Tất cả đang chờ hai lượt đọc độc lập qua [phiếu ẩn tên phương án](../../../packages/grammar/experiments/pattern/evaluation/review.html). Chưa có điểm sau rà nghĩa hoặc số lỗi đảo nghĩa đã xác nhận. Bác thêm ghi chú chỉ có thể giữ nguyên hoặc làm giảm điểm.

## Điểm tự động trước rà nghĩa

Cột trống đếm số văn bản không có ghi chú. Precision là tỷ lệ khớp trong số dự đoán. Recall là tỷ lệ tìm được trong số nhãn dự kiến.

| Tập     | Phương án | Khớp | Báo nhầm | Bỏ sót | Precision | Recall | Trống |
| ------- | --------- | ---: | -------: | -----: | --------: | -----: | ----: |
| 480 câu | A         |  196 |       17 |     44 |     92,0% |  81,7% |   267 |
| 480 câu | B         |  219 |       24 |     21 |     90,1% |  91,3% |   237 |
| 480 câu | C         |  220 |       20 |     20 |     91,7% |  91,7% |   240 |
| 60 đoạn | A         |   21 |        4 |     14 |     84,0% |  60,0% |    39 |
| 60 đoạn | B         |   23 |        6 |     12 |     79,3% |  65,7% |    36 |
| 60 đoạn | C         |   28 |        5 |      7 |     84,8% |  80,0% |    32 |

### Theo loại đoạn đọc

Mỗi ô ghi số khớp / báo nhầm / bỏ sót. Mỗi loại có 20 đoạn. Số nhãn kỹ thuật chỉ là 5, nên một lần báo nhầm đã làm thay đổi mạnh precision.

| Nguồn             | A          | B          | C          |
| ----------------- | ---------- | ---------- | ---------- |
| Văn xuôi          | 14 / 2 / 3 | 15 / 2 / 2 | 15 / 2 / 2 |
| Phụ đề            | 5 / 2 / 8  | 6 / 4 / 7  | 9 / 2 / 4  |
| Tài liệu kỹ thuật | 2 / 0 / 3  | 2 / 0 / 3  | 4 / 1 / 1  |

### Theo cấu trúc

Trong ba cột câu, mỗi ô ghi số ca dương nhận đúng trên 20 / số ca loại trừ báo nhầm nhãn đích trên 20. Ba cột đoạn ghi số khớp / báo nhầm / bỏ sót. Dấu gạch ngang biểu thị không có nhãn hay dự đoán.

| ID                           | Câu A  | Câu B  | Câu C  | Đoạn A    | Đoạn B    | Đoạn C    |
| ---------------------------- | ------ | ------ | ------ | --------- | --------- | --------- |
| `existential`                | 15 / 0 | 18 / 1 | 18 / 1 | 3 / 0 / 2 | 5 / 0 / 0 | 5 / 0 / 0 |
| `present-perfect`            | 17 / 6 | 17 / 6 | 18 / 4 | 3 / 0 / 0 | 3 / 0 / 0 | 3 / 0 / 0 |
| `present-perfect-continuous` | 20 / 1 | 20 / 1 | 20 / 1 | —         | —         | —         |
| `turn-change`                | 16 / 0 | 18 / 0 | 18 / 0 | —         | —         | —         |
| `as-time`                    | 18 / 0 | 18 / 0 | 18 / 0 | 2 / 0 / 4 | 2 / 0 / 4 | 2 / 0 / 4 |
| `purpose`                    | 12 / 1 | 16 / 1 | 17 / 1 | 2 / 3 / 7 | 2 / 5 / 7 | 7 / 4 / 2 |
| `contrast`                   | 19 / 0 | 20 / 0 | 20 / 0 | 7 / 1 / 1 | 7 / 1 / 1 | 7 / 1 / 1 |
| `manner`                     | 20 / 1 | 20 / 1 | 20 / 1 | —         | —         | —         |
| `used-to`                    | 10 / 1 | 15 / 5 | 14 / 4 | —         | —         | —         |
| `be-used-to`                 | 15 / 0 | 19 / 0 | 19 / 0 | —         | —         | —         |
| `modal-passive`              | 20 / 2 | 20 / 2 | 20 / 2 | 4 / 0 / 0 | 4 / 0 / 0 | 4 / 0 / 0 |
| `too-to`                     | 14 / 1 | 18 / 3 | 18 / 3 | —         | —         | —         |

Theo ngưỡng ít nhất 14 ca dương đúng và không báo nhầm nhãn đích trên 20 ca loại trừ, A đạt 5 nhóm, B và C đạt 4 nhóm. Tiêu chí này hẹp hơn precision. Chẳng hạn, cả ba vẫn có một báo nhầm `contrast` ở câu thuộc nhóm khác.

## Thay đổi trên cùng văn bản

Hai cột đầu sau tên cặp ghi số ghi chú đúng thêm / mất và số báo nhầm được loại / phát sinh. Hai cột cuối ghi chênh lệch điểm phần trăm và khoảng tin cậy 95%. Lấy mẫu lại 10.000 lần theo 12 nhóm cấu trúc hoặc 19 cụm nguồn, cùng lượt rút cho A/B/C, seed `20270102`.

| Tập và cặp | Đúng thêm / mất | Sai loại / mới | Δ precision              | Δ recall                  |
| ---------- | --------------- | -------------- | ------------------------ | ------------------------- |
| Câu B − A  | 23 / 0          | 0 / 7          | −1,90 [−5,18 đến +0,48]  | +9,58 [+4,17 đến +15,00]  |
| Câu C − B  | 2 / 1           | 4 / 0          | +1,54 [0,00 đến +3,24]   | +0,42 [−0,83 đến +1,67]   |
| Câu C − A  | 24 / 0          | 3 / 6          | −0,35 [−3,93 đến +2,90]  | +10,00 [+5,00 đến +15,00] |
| Đoạn B − A | 2 / 0           | 0 / 2          | −4,69 [−17,47 đến +4,21] | +5,71 [0,00 đến +15,62]   |
| Đoạn C − B | 5 / 0           | 2 / 1          | +5,54 [−6,33 đến +21,39] | +14,29 [+2,86 đến +29,03] |
| Đoạn C − A | 7 / 0           | 0 / 1          | +0,85 [−6,75 đến +10,51] | +20,00 [+7,69 đến +36,00] |

**Cải thiện rõ nhất nằm ở recall của C trên đoạn đọc.** So với A, hai trường hợp tăng thêm là câu tồn tại, năm trường hợp là cụm chỉ mục đích. Hai trong năm đến từ lời dẫn gần trùng ở hai phụ đề. Ở chiều ngược lại, C mất một ghi chú đúng của B trong `q08-05`, “This stream used to freeze solid each winter”. Khoảng ước lượng mức tăng precision của C so với A vẫn chứa 0. Dữ liệu này chưa đủ để suy rộng mức cải thiện sang mọi loại văn bản.

### Bốn ca nên mở trên thẻ

- `q02-21` — Trong “The windows have frosted glass”, C bỏ được báo nhầm hiện tại hoàn thành của A và B. “Frosted” bổ nghĩa cho danh từ.
- `q05-09` — Với “Bring a pen to fill out the form”, C tô trọn “to fill out the form”. A và B dừng ở “to fill”. C vẫn cắt ngắn tân ngữ liệt kê trong `technical-documentation-1`.
- `q08-24` — Trong “What did he use to scrape the paint?”, B và C giải thích thói quen quá khứ dù câu đang hỏi về dụng cụ. A bỏ qua.
- `q12-21` — Trong “We were only too glad to assist”, B và C giải thích việc giúp đỡ là khó hoặc không thể. Đây là ca có nguy cơ đảo nghĩa cao vì người nói bày tỏ sự sẵn lòng. A bỏ qua.

## Chi phí và quyết định

Trên Intel Core i7-1185G7, một yêu cầu đồng thời, mẫu `natural` dài 2.000 đơn vị UTF-16 từ dữ liệu v1, p95 sau làm nóng của A/B/C là 1,48 / 55,32 / 56,91 ms. p50 khởi động là 24,84 / 720,23 / 795,43 ms. Tổng các đỉnh RSS riêng lẻ cho cận trên 57,47 / 199,94 / 200,74 MiB. B và C cần thêm tiến trình Python cùng mô hình 15,23 MB. Xem [36 cấu hình](../../../packages/grammar/experiments/pattern/cost.json) và [phương pháp đo](../../../packages/grammar/experiments/pattern/README.md#chi-phí). Chưa có ngân sách độ trễ, RAM hay hạ tầng đích.

**Đề xuất.** Hoàn thành rà nghĩa và phân xử trước khi sửa quy tắc. Ưu tiên phân biệt vai trò của `use`, phạm vi bổ ngữ và các cách hiểu của `too`. Xác định khi nào ngữ cảnh đủ để khẳng định nghĩa, cho phép bỏ qua khi còn mơ hồ và đo cả số ghi chú đúng bị mất. Giữ cả 12 nhóm và ngưỡng hiện tại. Nếu dùng lỗi này để phát triển, cần bộ đề mới để xác nhận. Không thay đổi luồng dịch, bộ từ điển hay hợp đồng sản phẩm.
