---
id: DOC-GRAMMAR-EVAL-004
title: Kết quả phát triển phương pháp nhận diện theo mệnh đề trên Passage Card
type: report
status: draft
owner: backend
version: 1.0.0
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: observed
depends_on:
  - PLAN-002-CLAUSE
  - FEAT-002
related_docs:
  - DOC-GRAMMAR-EVAL-003
  - DOC-TRACE-001
---

# Thử nghiệm Clause trên dữ liệu đã mở

**Chưa chọn phương pháp.** Trên 180 đoạn cũ, `clause` khớp 94/115 vị trí và báo nhầm 3 lần. `clause-syntax` khớp 100/115 vị trí và báo nhầm 6 lần. Cả hai đều dưới ngưỡng precision 95% trên 480 câu đối chiếu. Các ví dụ đã ảnh hưởng đến thiết kế luật, nhãn còn tạm và chưa có hai lượt rà nghĩa. Không thể suy ra kết quả trên đề mới.

[Phạm vi](grammar-poc-clause.md) chỉ thay hai cấu trúc trong [thử nghiệm cục bộ](spec.md#offline-grammar-experiment). [Cách chạy lại](../../../packages/grammar/experiments/clause/README.md) dùng [mã đã khóa](../../../packages/grammar/experiments/clause/frozen.sha256), [quy tắc chấm](../../../packages/grammar/experiments/clause/protocol.sha256) và [mã kiểm tra đầu ra](../../../packages/grammar/experiments/clause/development.sha256). Không thay ứng dụng, API, từ điển hay hợp đồng phát hành.

## Kết quả tự động

Dùng lại [240 cặp và 180 đoạn](grammar-v3-evaluation.md). Mỗi lần xuất hiện cần khớp ID cấu trúc và mọi khoảng UTF-16 theo quan hệ một–một trước giới hạn hiển thị. Cột số đếm theo thứ tự khớp, báo nhầm, bỏ sót. Tỷ lệ là precision và recall tính theo vị trí. Một vùng tô lệch có thể tính cả báo nhầm lẫn bỏ sót.

| Phương pháp       | 480 câu       | Precision | Recall | 180 đoạn     | Precision | Recall |
| ----------------- | ------------- | --------: | -----: | ------------ | --------: | -----: |
| pattern           | 174 / 36 / 93 |    82,86% | 65,17% | 82 / 10 / 33 |    89,13% | 71,30% |
| contextual        | 200 / 13 / 67 |    93,90% | 74,91% | 81 / 12 / 34 |    87,10% | 70,43% |
| clause            | 203 / 12 / 64 |    94,42% | 76,03% | 94 / 3 / 21  |    96,91% | 81,74% |
| pattern-syntax    | 221 / 41 / 46 |    84,35% | 82,77% | 89 / 10 / 26 |    89,90% | 77,39% |
| contextual-syntax | 237 / 22 / 30 |    91,51% | 88,76% | 86 / 14 / 29 |    86,00% | 74,78% |
| clause-syntax     | 237 / 21 / 30 |    91,86% | 88,76% | 100 / 6 / 15 |    94,34% | 86,96% |

Bốn đối chứng tái hiện đúng mọi dự đoán và dấu vết đã lưu trên 660 văn bản. Không có lỗi mô hình. Kết quả bật và tắt ghi dấu vết trùng từng byte. Dưới đây dùng [mã phương pháp](../../../packages/grammar/README.md#phương-pháp-nhận-diện) để đọc cùng tệp kết quả.

- **Theo nguồn.** Trên văn xuôi, phụ đề và kỹ thuật, L khớp lần lượt 42/47, 34/39 và 18/29, báo nhầm 1 lần mỗi loại. Y khớp 43/47, 35/39 và 22/29, báo nhầm 2, 1 và 3 lần. L trả trống trên 111 đoạn, Y trên 105 đoạn. Giữ toàn bộ trong mẫu số.
- **Theo cặp.** L khớp trọn 180/240 cặp, gồm 77/120 cặp đổi nhãn, 44/60 cùng dương và 59/60 cùng loại trừ. Y khớp 200/240, lần lượt 93, 51 và 56. L chỉ khớp 6/20 ca dương về thói quen quá khứ. Y báo nhầm nhãn đích ở 2/20 ca loại trừ hiện tại hoàn thành, gồm `have lined jackets in stock` và `have exposed beams`. Phân tích cú pháp gợi ý một hành động trong khi nhãn tạm hiểu là sở hữu. Cả hai còn báo nhầm ở nhiều nhóm giữ nguyên.
- **Phân loại bỏ sót.** Trong 21 vị trí thiếu của L trên đoạn đọc, 1 thiếu ứng viên, 7 thiếu vai trò, 4 bỏ qua và 9 thuộc các lý do khác. Y thiếu 15 vị trí, gồm 1 sai biên, 1 thiếu ứng viên, 4 thiếu vai trò, 2 bỏ qua và 7 lý do khác. Không có ca đã chọn nghĩa nhưng không dựng được khoảng an toàn. Với nhãn cũ, chẩn đoán dựa vào giao vùng tô khi thiếu từ kích hoạt tường minh.

## Hai giả thuyết

**Cụm mục đích.** Trên đoạn đọc có 25 vị trí trong 20 cụm nguồn. R khớp 3, L khớp 15. S khớp 6, Y khớp 18. Recall tăng 48 điểm phần trăm ở cả hai phép so. Khoảng 95% của chênh lệch lần lượt là [30,30 đến 65,38] và [23,08 đến 70,83]. A và C khớp 4 và 9. L còn báo nhầm 1 lần, Y 3 lần.

**Hiện tại hoàn thành.** Trên 29 vị trí trong 19 cụm nguồn, R và S cùng khớp 27 và báo nhầm 5. L khớp 28, Y khớp 29, cả hai không báo nhầm trên phần này. Precision vị trí tăng 15,63 điểm phần trăm với khoảng 95% từ 2,94 đến 32,26. Số câu kể bị giải thích thành câu hỏi và precision sau rà nghĩa vẫn chưa biết.

| Ví dụ đã dùng phát triển | Quan sát khi chuyển từ R và S sang L và Y                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| `p06-1`, `t01-2`         | Nhận ra `to live` qua cụm địa điểm và `To disable all automatic filtering` trước mệnh đề chính. |
| `s02-1`, `s11-2`         | Dừng sau `to measure a process` và giữ đủ `to ensure the vehicle is safe`.                      |
| `s05-1`, `s08-3`         | Giữ `have explored` trước danh ngữ mở rộng. Bỏ cách đọc hoàn thành vượt qua `yet to be`.        |
| `p12-1`                  | Tô liền `has now somewhat subsided` và chọn mẫu câu kể.                                         |

## Vị trí thay đổi trên 180 đoạn

Mỗi hàng lấy phương pháp bên trái trừ bên phải. Cột ẩn đếm ghi chú biến mất, kể cả ghi chú sai. Hai cột cuối là khoảng 95% của chênh lệch theo điểm phần trăm. [Lấy mẫu lại](../../../packages/grammar/experiments/contextual/evaluation/intervals.ts) giữ nguyên 60 cụm trong ba loại văn bản, seed 20270102. Mỗi chỉ số trong bảng và hai chỉ số trọng tâm có 10.000 lượt hợp lệ. Đây là mô tả biến thiên trên dữ liệu phát triển đã xem.

| So sánh    | Thêm đúng | Mất đúng |  Ẩn | Precision       | Recall         |
| ---------- | --------: | -------: | --: | --------------- | -------------- |
| L so với R |        14 |        1 |  10 | 3,96 đến 17,08  | 5,00 đến 18,18 |
| L so với A |        13 |        1 |   9 | 2,40 đến 14,51  | 4,62 đến 16,85 |
| Y so với S |        15 |        1 |  10 | 2,58 đến 15,31  | 5,17 đến 20,16 |
| Y so với C |        11 |        0 |   8 | −1,41 đến 10,90 | 3,54 đến 16,33 |
| Y so với L |         7 |        1 |   1 | −5,97 đến 0,13  | 0,93 đến 9,35  |

Với spaCy, Y có thêm 6 vị trí khớp ròng so với L trên đoạn đọc, nhưng precision giảm 2,57 điểm, vượt mức giảm cho phép 2 điểm. L mất một hiện tại hoàn thành ở `t19-1` trước tân ngữ ngắn. Y làm ngắn một cụm mục đích ở `t07-1` khi bỏ trạng từ chỉ hướng. Cần giữ cả hai ca trong kiểm thử hồi quy.

## Tác động từng bước

[Hồi quy](../../../packages/grammar/experiments/clause/regression.ts) gồm 1.630 văn bản có nhãn của ba đợt và 126 lượt thăm dò, tổng cộng 1.730 văn bản khác nhau. Cả 1.756 lượt đều khớp từng trường khi tắt tín hiệu cú pháp. Mười nhóm còn lại giữ nguyên ghi chú. Không cộng các câu thăm dò vào điểm. Bảng dưới cộng các lần xuất hiện trong 1.630 mẫu, gồm cả văn bản lặp giữa các bộ.

| Bước                                 | Chỉ luật, khớp / nhầm / thiếu | Có cú pháp, khớp / nhầm / thiếu |
| ------------------------------------ | ----------------------------- | ------------------------------- |
| Theo ngữ cảnh                        | 768 / 35 / 146                | 826 / 54 / 88                   |
| Chọn nghĩa mới, giữ khoảng cũ nếu có | 764 / 46 / 150                | 823 / 60 / 91                   |
| Thêm dựng khoảng theo vai trò        | 783 / 25 / 131                | 837 / 44 / 77                   |
| Thêm mẫu giải thích                  | 783 / 25 / 131                | 837 / 44 / 77                   |

**Cách đọc kết quả.** Khi đã chọn nghĩa nhưng đối chứng thiếu ghi chú, bước đầu chỉ tô từ kích hoạt. Vì vậy không thể quy toàn bộ mức tăng cho dựng khoảng. Trên 180 đoạn, bước chọn nghĩa mất 1 vị trí ở L và giữ nguyên số khớp ở Y. Sau dựng khoảng, L thêm 14, Y thêm 15 và mất 1. Trên các bộ cũ hơn, cả hai còn mất `technical-08`, `q05-16` và `prose-1342-2`. Bước cuối đổi 114 lời giải thích ở L và 122 ở Y so với mẫu chung, giữ nguyên vùng tô và thứ tự. Chưa biết bao nhiêu thay đổi giúp người đọc hiểu đúng hơn.

## Chi phí và trải nghiệm

[Phép đo Linux](../../../packages/grammar/experiments/clause/cost.json) dùng Bun 1.4.5 trên 11th Gen Intel(R) Core(TM) i7-1185G7 @ 3.00GHz. Từng lần gọi đi qua tiến trình Bun riêng, gồm cả truyền dữ liệu Python khi dùng spaCy. Mỗi phương pháp có 10 lần khởi động với 100 đơn vị UTF-16. Sau 40 lượt làm nóng, đo 300 lượt xen kẽ từng phương pháp cho mỗi kiểu và độ dài. Bảng dùng cùng đoạn tự nhiên 500 đơn vị khi đã làm nóng. RSS là mức đỉnh ghi nhận đến cuối lượt, tách Bun và Python. Đây là phép đo trên máy dùng chung, một số kiểm thử khác chạy đồng thời.

| Phương pháp       | Khởi động p50 / p95 (ms) | Đã nóng p50 / p95 (ms) | CPU (s/1.000 lượt) | RSS Bun / Python (MiB) |
| ----------------- | -----------------------: | ---------------------: | -----------------: | ---------------------: |
| pattern           |          26,501 / 33,292 |          0,474 / 0,665 |              0,511 |                 59 / — |
| contextual        |          29,663 / 36,814 |          0,534 / 0,768 |              0,747 |                 66 / — |
| clause            |         33,077 / 112,765 |          0,649 / 0,919 |              0,916 |                 71 / — |
| pattern-syntax    |       794,018 / 1204,130 |         9,859 / 14,435 |             10,572 |               69 / 130 |
| contextual-syntax |        802,369 / 856,773 |         9,831 / 13,989 |             10,498 |               72 / 130 |
| clause-syntax     |       791,447 / 1188,579 |         9,686 / 13,615 |             10,613 |               72 / 130 |

JSON gốc chiếm 15.835 byte, phần ngữ cảnh thêm 10.569 byte và phần mệnh đề thêm 557 byte. Mô hình dùng 15.231.350 byte. Khi bật dấu vết, p50 / p95 của L là 0,435 / 0,949 ms với 10.859 byte dấu vết, của Y là 9,839 / 13,221 ms với 13.146 byte. Số liệu bao gồm việc chạy lại các luật theo ngữ cảnh để giữ nguyên mười cấu trúc khác. Chưa có ngân sách vận hành.

[Thẻ phát lại](../../../packages/grammar/experiments/clause/replay/build.ts) chuyển giữa sáu phương pháp trên cùng nguồn, xem cặp, vùng tô và căn cứ. [Kiểm tra Chromium](../../../packages/grammar/scripts/browser.ts) đạt ở 320 và 1.280 px với chuột, bàn phím và kết quả trống. Phiếu ẩn tên hiển thị đủ 694 ghi chú đã gộp. Có 443 văn bản cần kiểm tra riêng về nhãn trống, dự đoán trống hoặc vị trí bị thiếu.

## Trạng thái xác nhận

- P0 còn chờ hai lượt rà nghĩa cho 280 và 679 ghi chú cũ và [quy ước về bổ ngữ, công dụng và cách đọc mơ hồ](spec.md#20-open-questions). Bảy ví dụ trên chỉ mô tả hành vi phát triển.
- P1 và P2 đã có mã, kiểm thử và kết quả hồi quy. [Bộ chấm](../../../packages/grammar/experiments/clause/evaluation/README.md) tách điểm vị trí và điểm sau rà nghĩa. 694 mục mới trên dữ liệu cũ vẫn chờ người đọc, không cộng dồn với các phiếu trước.
- P3 chưa chạy. Cần 240 cặp mới và 360 đoạn từ 120 nguồn độc lập, hai bộ nhãn đã phân xử và [hồ sơ khóa đề](../../../packages/grammar/experiments/clause/README.md#chuẩn-bị-xác-nhận-độc-lập). Chưa có đánh giá nghĩa, đồng thuận, phân xử hoặc xác nhận bỏ sót. Báo cáo trả `decision: null`.
- P4 chỉ đo cục bộ trên dữ liệu phát triển. Giữ thử nghiệm tách khỏi sản phẩm. Ưu tiên giải quyết quy ước gán nhãn và kiểm tra độc lập trước khi mở rộng danh sách cấu trúc.
