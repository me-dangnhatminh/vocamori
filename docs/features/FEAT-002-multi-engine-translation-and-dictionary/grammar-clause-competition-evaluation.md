---
id: DOC-GRAMMAR-EVAL-005
title: Kết quả phát triển Clause Competition trên Passage Card
type: report
status: draft
owner: backend
version: 1.0.0
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: observed
depends_on:
  - PLAN-002-CLAUSE-COMPETITION
  - FEAT-002
related_docs:
  - DOC-GRAMMAR-EVAL-004
  - DOC-TRACE-001
---

# Clause Competition trên dữ liệu đã mở

**Chưa đề xuất DM cho Passage Card.** Trên bộ câu, chọn nghĩa cạnh tranh loại đúng tám báo nhầm, giữ nguyên số vị trí đúng. Trên đoạn tự nhiên, phương pháp này làm mất bốn ghi chú đúng và giữ cả ba báo nhầm. Recall giảm 3,48 điểm phần trăm, vượt mức giảm 2 điểm trong [kế hoạch](../../superpowers/plans/2027-01-02-grammar-clause-competition.md#quy-tắc-kết-luận-đặt-trước). Chưa có bằng chứng lời giải thích tiếng Việt tốt hơn.

[Phạm vi cục bộ](spec.md#offline-grammar-experiment) giữ 12 cấu trúc. [Hướng dẫn tái hiện](../../../packages/grammar/experiments/clause-competition/README.md) liên kết [mã nhận diện](../../../packages/grammar/experiments/clause-competition/frozen.sha256), [giao thức](../../../packages/grammar/experiments/clause-competition/protocol.sha256) và [mã kiểm tra kết quả](../../../packages/grammar/experiments/clause-competition/development.sha256). Ứng dụng, API, SQLite và dữ liệu phát hành giữ nguyên.

## Kết quả theo nhãn gốc

D bật chọn nghĩa trên nền Clause. M thêm bằng chứng từ loại cho Clause. DM bật cả hai. Mỗi ô đếm theo thứ tự khớp đúng, báo nhầm và bỏ sót. Khớp cần đúng cấu trúc và toàn bộ khoảng tô. Nghĩa chưa qua hai lượt rà độc lập.

| Phương pháp    |       480 câu | Precision | Recall |     180 đoạn | Precision | Recall |
| -------------- | ------------: | --------: | -----: | -----------: | --------: | -----: |
| A · Khớp mẫu   | 174 / 36 / 93 |    82,86% | 65,17% | 82 / 10 / 33 |    89,13% | 71,30% |
| R · Ngữ cảnh   | 200 / 13 / 67 |    93,90% | 74,91% | 81 / 12 / 34 |    87,10% | 70,43% |
| L · Clause     | 203 / 12 / 64 |    94,42% | 76,03% |  94 / 3 / 21 |    96,91% | 81,74% |
| D · Chọn nghĩa |  203 / 4 / 64 |    98,07% | 76,03% |  90 / 3 / 25 |    96,77% | 78,26% |
| M · Từ loại    | 203 / 12 / 64 |    94,42% | 76,03% |  94 / 3 / 21 |    96,91% | 81,74% |
| DM · Cả hai    |  203 / 4 / 64 |    98,07% | 76,03% |  90 / 3 / 25 |    96,77% | 78,26% |

**Cặp câu.** Mỗi cặp chỉ đạt khi cả hai câu khớp đủ mọi ghi chú. Tính trên bảy cấu trúc được phân xử, DM hơn M 6/140 cặp, tăng 4,29 điểm phần trăm. Khoảng 95% từ +0,70 đến +9,35 điểm. Không mất cặp nào. Cả sáu cặp tiến bộ do bỏ ghi chú thừa. Không có vị trí đúng mới. Bốn báo nhầm về cách thức trước đây cùng thuộc một họ câu.

| Tập                   |   A |   R |   L |   D |   M |  DM |
| --------------------- | --: | --: | --: | --: | --: | --: |
| Đổi nhãn, 70 cặp      |  32 |  36 |  36 |  41 |  36 |  41 |
| Cùng dương, 35 cặp    |  22 |  26 |  26 |  26 |  26 |  26 |
| Cùng loại trừ, 35 cặp |  28 |  34 |  34 |  35 |  34 |  35 |
| Bảy cấu trúc, 140 cặp |  82 |  96 |  96 | 102 |  96 | 102 |
| Toàn bộ, 240 cặp      | 145 | 177 | 180 | 186 | 180 | 186 |

**So sánh ghép cặp.** [Bộ chấm](../../../packages/grammar/experiments/clause-competition/evaluation/statistics.ts) lấy mẫu lại 10.000 lượt với seed 20270102, giữ họ câu trong nhóm và cụm nguồn trong loại văn bản. Các khoảng dưới đây dùng đủ 10.000 lượt hợp lệ. Hai tập có 103 và 60 cụm. Đơn vị là điểm phần trăm. Các khoảng mô tả dữ liệu đã xem.

| So sánh              | Chênh lệch precision và khoảng 95% | Chênh lệch recall và khoảng 95% |
| -------------------- | ---------------------------------- | ------------------------------- |
| DM so M, câu         | +3,65 [+0,85 đến +7,65]            | 0 [0 đến 0]                     |
| DM so M hoặc L, đoạn | −0,13 [−0,45 đến 0]                | −3,48 [−7,07 đến −0,79]         |
| DM so R, đoạn        | +9,68 [+3,78 đến +16,93]           | +7,83 [0 đến +15,83]            |
| DM so A, đoạn        | +7,64 [+2,29 đến +14,40]           | +6,96 [0 đến +14,53]            |

**Từ loại.** Trên 660 văn bản này, M trùng L từng ghi chú và DM trùng D. Tương tác giữa hai thay đổi bằng 0 trên cả precision lẫn recall. [Dữ liệu bổ sung](../../../packages/grammar/experiments/clause-competition/morphology.md) tái sử dụng hai nguồn nội bộ, bổ sung ít gốc từ. Nó thay đổi một số câu thăm dò và tập cũ bên dưới. Không có nhãn độc lập cho từ đích, từ loại và dạng biến đổi trên đề đã mở. Chênh lệch riêng cho từ chưa biết vẫn là `null`.

## Kiểm tra theo cấu trúc

Số cặp đạt dùng cả hai câu. Hai cột tiếp theo đếm riêng nhãn đích ở 20 câu dương và 20 câu loại trừ. Số vị trí trên đoạn gồm mọi lần xuất hiện. Mỗi nhóm cần 20 vị trí và 10 cụm dương mới đủ mẫu để phân tích riêng.

| Cấu trúc                     | Cặp L → DM | Dương DM | Báo nhầm đích DM | Đoạn DM đúng / nhãn | Cụm dương |
| ---------------------------- | ---------: | -------: | ---------------: | ------------------: | --------: |
| `existential`                |    16 → 16 |       16 |                0 |               5 / 7 |         6 |
| `present-perfect`            |    18 → 18 |       18 |                0 |             28 / 29 |        19 |
| `present-perfect-continuous` |    17 → 17 |       20 |                2 |               4 / 4 |         4 |
| `turn-change`                |    15 → 15 |       12 |                0 |       Không có nhãn |         0 |
| `as-time`                    |    12 → 12 |       11 |                2 |               0 / 6 |         5 |
| `purpose`                    |    16 → 16 |       16 |                0 |             15 / 25 |        20 |
| `contrast`                   |    12 → 14 |       14 |                0 |             25 / 30 |        23 |
| `manner`                     |    17 → 20 |       20 |                0 |               1 / 1 |         1 |
| `used-to`                    |      8 → 8 |        6 |                0 |               1 / 2 |         2 |
| `be-used-to`                 |    12 → 13 |       15 |                0 |       Không có nhãn |         0 |
| `modal-passive`              |    20 → 20 |       20 |                0 |             11 / 11 |         8 |
| `too-to`                     |    17 → 17 |       15 |                0 |       Không có nhãn |         0 |

Ba nhóm dưới 14/20 ca dương. Hai nhóm còn báo nhầm trên câu loại trừ. Trên đoạn, chỉ `present-perfect`, `purpose` và `contrast` đủ mẫu. Hai kiểm tra hồi quy của [Clause](grammar-clause-evaluation.md) giữ nguyên tín hiệu vị trí khi so L với R. Recall mục đích tăng 48 điểm, precision hiện tại hoàn thành tăng 15,63 điểm. Chưa kết luận sau rà nghĩa.

## Những gì thay đổi

- Trên câu, DM loại bốn ghi chú `manner`, hai `contrast`, một `used-to` và một `present-perfect-continuous` báo nhầm. Ví dụ `p09-04b` hỏi về công dụng nhưng Clause từng gán thói quen. Còn bốn báo nhầm và 64 lần bỏ sót.
- Trên đoạn, cả bốn ghi chú đúng bị mất đều do [luật từ nối](../../../packages/grammar/experiments/clause-competition/engine/discourse.ts) chưa tìm đủ bằng chứng. `p02-1` có dấu chấm phẩy và cụm chen dài. `p14-1` bắt đầu vế mới sau lời thoại. `s19-2` mở đầu bằng **But** và thiếu câu trước. `p19-3` có mệnh đề **as** chen giữa hai vị ngữ chung chủ ngữ. Cách tìm hai vế đơn giản bỏ sót quan hệ ở xa. Không có báo nhầm mới so với L.
- Dấu vết DM phân biệt 44 lần loại có căn cứ và 62 lần chưa quyết định trên câu, tương ứng 29 và 29 trên đoạn. Trong 64 vị trí thiếu trên câu, 30 liên quan đến chưa quyết định, 9 thiếu ứng viên trong dấu vết, 4 sai vai trò, 21 ngoài phạm vi phân xử. Trên đoạn, các số tương ứng là 9, 3, 1 và 12. Không ghi nhận lỗi dựng khoảng hay trùng ghi chú. Phân loại dựa vào giao với vùng tô do nhãn cũ thiếu từ kích hoạt.
- Hướng nghiên cứu tiếp theo là kiểm tra cách nhận biết vế tiếp nối qua lời thoại, dấu chấm phẩy, đầu đoạn thiếu ngữ cảnh và vị ngữ chung chủ ngữ. Cần cặp đối chứng loại trừ cho từng trường hợp trước khi sửa luật. Tránh dùng việc bỏ thêm ghi chú để tăng precision.

## Độ nhạy với nhãn tranh chấp

[Biên bản kiểm tra](../../../packages/grammar/experiments/clause-competition/annotation-guide.md) ghi một lỗi biên token trong 914 nhãn. Ở `t17-3`, nhãn gốc lấy ba chữ trong **Contributing**. Cả sáu phương pháp tô từ **but** riêng. Bảng sau chỉ giả định chuyển nhãn từ `[100,103)` sang `[193,196)` và giữ nguyên mọi dự đoán. Chưa có quyết định phân xử. Điểm gốc phía trên vẫn là kết quả chính.

| Phương pháp | Đúng / nhầm / thiếu trên 180 đoạn | Precision | Recall |
| ----------- | --------------------------------: | --------: | -----: |
| A           |                       83 / 9 / 32 |    90,22% | 72,17% |
| R           |                      82 / 11 / 33 |    88,17% | 71,30% |
| L và M      |                       95 / 2 / 20 |    97,94% | 82,61% |
| D và DM     |                       91 / 2 / 24 |    97,85% | 79,13% |

## Phạm vi hồi quy và xác nhận

[Hồi quy](../../../packages/grammar/experiments/clause-competition/regression.ts) đối chiếu 1.630 văn bản có nhãn cùng 126 lượt thăm dò cũ và 91 lượt mới. Không cộng câu thăm dò vào điểm. Trên 660 mẫu chính, A, R và L khớp từng trường với dự đoán đã khóa. Lưu dấu vết hoặc tắt Python không làm thay đổi đầu ra. Các tập cũ cũng cho thấy mất vị trí đúng.

| Tập cũ                      | Vị trí đúng L |   D |   M |  DM |
| --------------------------- | ------------: | --: | --: | --: |
| Phát triển ban đầu, 160 mẫu |            79 |  79 |  79 |  79 |
| Câu ban đầu, 240 mẫu        |           131 | 130 | 131 | 129 |
| Đoạn ban đầu, 30 mẫu        |            42 |  39 |  42 |  39 |
| Câu Pattern, 480 mẫu        |           212 | 210 | 212 | 211 |
| Đoạn Pattern, 60 mẫu        |            22 |  18 |  22 |  18 |

Phiếu ẩn tên phương pháp có 580 mục chưa rà. Các đợt cũ còn 280, 679 và 694 mục, có thể trùng nhau. Chưa thể tính tỷ lệ đồng thuận, số lần đảo nghĩa hoặc câu kể bị diễn giải thành câu hỏi. Chưa thu thập hoặc mở đề độc lập gồm 240 cặp và 360 đoạn từ 120 nguồn. [Quy trình xác nhận](../../../packages/grammar/experiments/clause-competition/README.md#quy-trình-cho-người-giữ-đề-mới) yêu cầu hai người gán nhãn và phân xử, khóa đầu vào, lưu dự đoán rồi mới mở đáp án và rà nghĩa. Kết quả hiện giữ `decision: null`.

## Chi phí tại máy thử

[Bảng đo đủ 100 dòng](../../../packages/grammar/experiments/clause-competition/cost.json) dùng Linux x64, Intel i7-1185G7 và Bun 1.4.5. [Chương trình đo](../../../packages/grammar/experiments/clause-competition/benchmark.ts) chạy tuần tự, đổi thứ tự phương pháp. Khởi động gồm tạo tiến trình và xử lý 100 đơn vị UTF-16, lấy 10 lần. Sau 40 lượt làm nóng, đo 300 lượt mỗi tổ hợp. Hai cột văn bản tự nhiên dùng thời gian trả kết quả qua tiến trình, đơn vị ms. CPU là số giây trên 1.000 lượt với đoạn 2.000 đơn vị. RSS là mức đỉnh tiến trình tính bằng KiB.

| Mã  | Khởi động p50 / p95 | 500 p50 / p95 | 2.000 p50 / p95 |  CPU |    RSS |
| --- | ------------------: | ------------: | --------------: | ---: | -----: |
| A   |       32,04 / 37,07 |   0,63 / 0,96 |     1,58 / 2,30 | 1,90 | 69.216 |
| R   |       37,41 / 39,95 |   0,69 / 1,01 |     1,69 / 2,50 | 2,16 | 67.988 |
| L   |       39,09 / 52,32 |   0,84 / 1,42 |     2,16 / 4,24 | 3,26 | 73.772 |
| D   |       41,75 / 58,70 |   1,16 / 2,33 |     2,93 / 7,07 | 4,27 | 86.308 |
| M   |       42,42 / 55,76 |   1,25 / 3,24 |     3,82 / 8,12 | 5,99 | 78.468 |
| DM  |       45,01 / 59,85 |   1,42 / 3,72 |     4,48 / 8,61 | 6,28 | 91.892 |

Với chuỗi lặp **have** dài 2.000 đơn vị, p95 của DM là 186,25 ms, của L là 69,04 ms. Đây là trường hợp cần đo riêng trước khi cân nhắc chạy trực tiếp trong giao diện. Bản thử M và DM có thể chạy Clause hai lần để giữ bốn nhóm ngoài phạm vi. D vẫn nạp mô-đun hình thái khi khởi động dù không dùng tín hiệu đó, nên số đo khởi động chưa cô lập được chi phí nạp JSON. Dữ liệu nền chiếm 15.835 byte, phần ngữ cảnh 10.569 byte, Clause 557 byte và hình thái 2.249 byte.

Với đoạn tự nhiên 500 đơn vị, dấu vết DM thêm 1.564 byte, p50/p95 đo riêng là 0,97/3,10 ms. D thêm 1.535 byte, M chỉ trả mảng rỗng. L gửi 10.859 byte theo định dạng chẩn đoán cũ. Hai chế độ đều tính quyết định nội bộ. Thời gian có dấu vết thấp hơn trong một số lượt đo riêng, chưa thể suy ra bật dấu vết giúp tăng tốc.

## Kiểm chứng

`bun run check:docs` và `bun run typecheck` đạt. 66 kiểm thử Clause Competition đạt. Chromium kiểm tra trang mới có và không có dấu vết, các trang đối chứng và trang mặc định ở 320 và 1.280 px. Kiểm tra hiển thị đủ 580 mục của phiếu rà không đánh giá nội dung.

Một số bài Web vượt giới hạn 5 giây khi chạy đồng thời với các bài dùng mô hình. Lượt `bun run test` đạt khi bỏ biến `GRAMMAR_PYTHON` và đặt `VITEST_MAX_WORKERS`, `RAYON_NUM_THREADS`, `GOMAXPROCS`, `OPENBLAS_NUM_THREADS`, `OMP_NUM_THREADS` bằng 1. Web đạt 253/253, Extension đạt 416/416, grammar đạt 115 và bỏ qua 5 bài cần mô hình. Trong hai lượt có `GRAMMAR_PYTHON`, riêng gói grammar đạt đủ 120/120. Giữ nguyên timeout và nội dung các bài kiểm thử Web.
