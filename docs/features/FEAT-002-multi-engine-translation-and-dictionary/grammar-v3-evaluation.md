---
id: DOC-GRAMMAR-EVAL-003
title: Đánh giá sơ bộ ngữ pháp theo ngữ cảnh trên Passage Card
type: report
status: draft
owner: backend
version: 1.0.1
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: observed
depends_on:
  - PLAN-002-V3
  - FEAT-002
related_docs:
  - DOC-GRAMMAR-EVAL-002
  - DOC-TRACE-001
---

# Kết quả so sánh luật theo ngữ cảnh · Đợt 3

**Chưa chọn R hoặc S để tích hợp.** Cả hai tăng số câu theo cặp được nhận diện đúng so với đối chứng tương ứng. Trên 180 đoạn đọc, cả precision và recall đều giảm so với đối chứng tương ứng. Chưa phương án nào đạt precision 95% trên cả hai tập. Với đáp án giữ nguyên, rà nghĩa chỉ có thể giữ hoặc giảm điểm khớp vị trí.

**Phạm vi bằng chứng.** Đây là lượt chạy thăm dò theo [kế hoạch v3](grammar-poc-v3.md) cho [AC-002-30](spec.md#offline-grammar-experiment). Chưa hoàn thành P0 và chưa mở lượt xác nhận chính thức P3. Vẫn cần hai lượt đọc độc lập cho 280 ghi chú [v2](grammar-v2-evaluation.md), gán nhãn độc lập toàn bộ văn bản v3 và rà 679 ghi chú v3 đã gộp trùng. Chưa có số liệu đồng thuận, đảo nghĩa hoặc mức cải thiện lời giải thích. Bộ chấm trả `reviewed: false` và `decision: null`.

## Kết quả tự động

A là `pattern`, C là `pattern-syntax`. R là `contextual`, S là `contextual-syntax`. C và S cùng nhận từ loại và quan hệ phụ thuộc từ spaCy. Xem [bảng phương pháp](../../../packages/grammar/README.md#phương-pháp-nhận-diện). Mỗi lần khớp cần đúng ID cấu trúc và mọi khoảng UTF-16. Một dự đoán chỉ ghép được với một đáp án. Cột trống đếm văn bản không có dự đoán. Cột cặp yêu cầu cả hai câu không thừa hoặc thiếu bất kỳ nhãn nào, chưa kiểm chứng quan hệ về nghĩa.

| Tập      | Bản | Đúng | Thừa | Thiếu | Precision | Recall | Trống | Cặp khớp |
| -------- | --- | ---- | ---- | ----- | --------- | ------ | ----- | -------- |
| 480 câu  | A   | 174  | 36   | 93    | 82,9%     | 65,2%  | 273   | 145/240  |
| 480 câu  | C   | 221  | 41   | 46    | 84,4%     | 82,8%  | 221   | 172/240  |
| 480 câu  | R   | 200  | 13   | 67    | 93,9%     | 74,9%  | 270   | 177/240  |
| 480 câu  | S   | 237  | 22   | 30    | 91,5%     | 88,8%  | 224   | 199/240  |
| 180 đoạn | A   | 82   | 10   | 33    | 89,1%     | 71,3%  | 113   | —        |
| 180 đoạn | C   | 89   | 10   | 26    | 89,9%     | 77,4%  | 108   | —        |
| 180 đoạn | R   | 81   | 12   | 34    | 87,1%     | 70,4%  | 112   | —        |
| 180 đoạn | S   | 86   | 14   | 29    | 86,0%     | 74,8%  | 108   | —        |

Mỗi ô theo nguồn ghi precision / recall. Số nhãn là số lần xuất hiện trong đáp án tạm thời, gồm cả cấu trúc ngoài mục tiêu. Mỗi loại có 60 đoạn.

| Loại     | Nhãn | A             | C             | R             | S             |
| -------- | ---- | ------------- | ------------- | ------------- | ------------- |
| Văn xuôi | 47   | 90,2% / 78,7% | 90,7% / 83,0% | 88,4% / 80,9% | 86,7% / 83,0% |
| Phụ đề   | 39   | 88,2% / 76,9% | 88,9% / 82,1% | 84,8% / 71,8% | 85,3% / 74,4% |
| Kỹ thuật | 29   | 88,2% / 51,7% | 90,0% / 62,1% | 88,2% / 51,7% | 85,7% / 62,1% |

## So sánh trên cùng đầu vào

Chênh lệch theo điểm phần trăm, kèm khoảng tin cậy 95% trong ngoặc. Lấy mẫu lại 10.000 lượt với seed 20270102, theo 103 họ câu trong 12 nhóm hoặc 60 nguồn trong ba loại văn bản. Cả 10.000 lượt đều có mẫu số hợp lệ cho hai chỉ số dưới đây. Cột thêm và mất đếm vị trí đúng so với phương án sau dấu trừ. Phần giao là số vị trí cả hai đều khớp, dùng để rà lời giải thích.

| Tập  | So sánh | Thêm | Mất | Giao | Δ precision            | Δ recall                |
| ---- | ------- | ---- | --- | ---- | ---------------------- | ----------------------- |
| Câu  | R-A     | 26   | 0   | 174  | +11,0 (+5,2 đến +17,4) | +9,7 (+5,4 đến +14,8)   |
| Câu  | S-C     | 17   | 1   | 220  | +7,2 (+2,4 đến +12,0)  | +6,0 (+3,2 đến +9,0)    |
| Câu  | S-R     | 37   | 0   | 200  | -2,4 (-5,4 đến +0,3)   | +13,9 (+9,5 đến +18,5)  |
| Câu  | S-A     | 63   | 0   | 174  | +8,6 (+2,5 đến +14,9)  | +23,6 (+18,0 đến +29,6) |
| Đoạn | R-A     | 1    | 2   | 80   | -2,0 (-6,2 đến +1,7)   | -0,9 (-3,7 đến +1,9)    |
| Đoạn | S-C     | 2    | 5   | 84   | -3,9 (-9,4 đến +1,0)   | -2,6 (-7,5 đến +1,7)    |
| Đoạn | S-R     | 6    | 1   | 80   | -1,1 (-4,1 đến +1,0)   | +4,3 (+0,0 đến +8,5)    |
| Đoạn | S-A     | 6    | 2   | 80   | -3,1 (-8,1 đến +1,2)   | +3,5 (-1,0 đến +8,0)    |

S thêm 6 vị trí đúng và mất 1 so với R trên đoạn đọc. Mức tăng recall 4,35 điểm thấp hơn ngưỡng 5 điểm, cận dưới bằng 0 và precision giảm. Mẫu này chưa chứng minh được lợi ích tăng thêm của spaCy. Điểm cao trên câu soạn theo cặp chưa dự báo được chất lượng trên đoạn đọc.

## Theo cấu trúc

Hai cột câu ghi số ca dương nhận đúng trong 20 ca và số báo nhầm trên 20 ca loại trừ của nhãn đích. Hai cột đoạn ghi đúng / thừa / thiếu trên toàn tập đọc. Tổng 267 nhãn câu gồm 240 nhãn đích và 27 nhãn khác. Bộ đoạn có 115 nhãn, 99 đoạn trống và ba nhóm chưa có ca dương.

| ID                           | Câu R  | Câu S  | Đoạn R     | Đoạn S     |
| ---------------------------- | ------ | ------ | ---------- | ---------- |
| `existential`                | 16 / 0 | 19 / 0 | 5 / 0 / 2  | 7 / 0 / 0  |
| `present-perfect`            | 18 / 0 | 19 / 0 | 27 / 5 / 2 | 27 / 5 / 2 |
| `present-perfect-continuous` | 20 / 3 | 20 / 3 | 4 / 0 / 0  | 4 / 0 / 0  |
| `turn-change`                | 12 / 0 | 17 / 0 | 0 / 0 / 0  | 0 / 0 / 0  |
| `as-time`                    | 11 / 2 | 17 / 4 | 1 / 0 / 5  | 2 / 1 / 4  |
| `purpose`                    | 13 / 0 | 19 / 1 | 3 / 5 / 22 | 6 / 6 / 19 |
| `contrast`                   | 14 / 2 | 15 / 2 | 28 / 2 / 2 | 28 / 2 / 2 |
| `manner`                     | 20 / 4 | 20 / 4 | 1 / 0 / 0  | 1 / 0 / 0  |
| `used-to`                    | 6 / 0  | 17 / 5 | 1 / 0 / 1  | 0 / 0 / 2  |
| `be-used-to`                 | 15 / 0 | 16 / 0 | 0 / 0 / 0  | 0 / 0 / 0  |
| `modal-passive`              | 20 / 0 | 20 / 0 | 11 / 0 / 0 | 11 / 0 / 0 |
| `too-to`                     | 15 / 0 | 17 / 0 | 0 / 0 / 0  | 0 / 0 / 0  |

R có 5/12 nhóm đạt đồng thời hai điều kiện về vị trí trên câu đích, S có 6/12. Chưa xét điều kiện không đảo nghĩa. Không loại nhóm yếu. Trong 120 cặp đổi nhãn, R khớp 75 và S khớp 93. Với 60 cặp cùng dương, hai số lần lượt là 43 và 51. Với 60 cặp cùng loại trừ, hai số là 59 và 55.

## Điều tra lỗi

[Bộ chẩn đoán](../../../packages/grammar/experiments/contextual/evaluation/diagnostics.ts) ghép các khoảng giao nhau cùng ID sau khi ghép chính xác. Phần còn lại được đối chiếu với từ kích hoạt trong dấu vết. Có ứng viên không đồng nghĩa với việc đã hiểu đúng câu. Cột bỏ qua đếm cả quyết định loại đúng.

| Tập  | Bản | Không thấy ứng viên | Có ứng viên nhưng thiếu | Sai biên | Thừa khác | Bỏ qua |
| ---- | --- | ------------------- | ----------------------- | -------- | --------- | ------ |
| Câu  | R   | 2                   | 65                      | 0        | 13        | 540    |
| Câu  | S   | 2                   | 28                      | 0        | 22        | 494    |
| Đoạn | R   | 1                   | 30                      | 3        | 9         | 463    |
| Đoạn | S   | 1                   | 25                      | 3        | 11        | 456    |

- **Cụm chỉ mục đích** chiếm 22/34 lần bỏ sót của R và 19/29 của S trên đoạn đọc. Với S, dấu vết ghi 11 lần thiếu hành động chính được hỗ trợ, 5 lần coi từ gần hơn là động từ chi phối hoặc mốc mệnh đề, 1 lần thiếu động từ nguyên mẫu và 2 lần sai biên. Ví dụ `t01-2` có cụm mục đích trước câu mệnh lệnh. Ở `s02-1`, S tô thừa phần bổ nghĩa sau danh từ. Ở `s11-2`, S dừng giữa mệnh đề bổ ngữ. Cần rà quy ước nhãn trước khi sửa hai loại ranh giới này.
- **Trợ động từ và phân từ** vẫn dễ nhầm. Trong `t12-2`, S ghép từ chỉ sở hữu với phân từ bổ nghĩa cho danh từ. Ở `s08-3`, S đọc `has yet to … be explained` thành hiện tại hoàn thành. Ngược lại, S loại `have explored` trong `s05-1` vì nghi phân từ bổ nghĩa cho danh từ. Cần kiểm tra cả hai chiều khi thay luật.
- **Lời giải thích** có thể khác dù điểm vị trí bằng nhau. Với `p02-12b`, C diễn giải thành câu hỏi có/không, còn R và S trả lời theo ý hỏi quãng đường. Một ví dụ này chưa thể xác nhận cải thiện tổng thể. Trong [hồi quy](../../../packages/grammar/experiments/contextual/engine/README.md#giới-hạn-đã-quan-sát), R và S vẫn gán nhầm thói quen cho câu hỏi công dụng bắt đầu bằng “Which knife”.

## Chi phí

Máy 11th Gen Intel(R) Core(TM) i7-1185G7 @ 3.00GHz, Linux x64, Bun 1.4.5. Mỗi bản có 10 lần khởi động mới với 100 đơn vị UTF-16. Sau đó mỗi cấu hình làm nóng 40 lượt, đo 300 lượt nối tiếp, xoay thứ tự các bản. C và S tính cả trao đổi với một tiến trình Python. C không chạy thêm B để đối chiếu nhãn khi đo riêng. Bảng dùng văn bản tự nhiên 500 đơn vị từ tập v1 sau làm nóng. RSS là đỉnh từng tiến trình đến lúc đo, không phải phần bộ nhớ tăng thêm. Máy dùng chung, thời gian có thể dao động.

| Bản | Khởi động p50 / p95 (ms) | Ấm p50 / p95 (ms) | CPU (s/1.000 lượt) | RSS Bun / Python (MiB) |
| --- | ------------------------ | ----------------- | ------------------ | ---------------------- |
| A   | 23,139 / 28,604          | 0,443 / 0,585     | 0,447              | 58,4 / 0,0             |
| C   | 740,607 / 804,571        | 9,103 / 10,971    | 9,451              | 73,6 / 130,0           |
| R   | 27,157 / 64,941          | 0,512 / 0,689     | 0,588              | 61,9 / 0,0             |
| S   | 728,969 / 835,009        | 9,181 / 11,099    | 9,492              | 67,2 / 129,6           |

- Bật dấu vết ở R cho p50 / p95 là 0,363 / 0,597 ms, thêm 9.591 byte JSON mỗi lần.
- Bật dấu vết ở S cho p50 / p95 là 8,848 / 11,279 ms, thêm 11.356 byte JSON mỗi lần.

Dữ liệu JSON dùng chung chiếm 15835 byte, từ điển và mẫu theo ngữ cảnh thêm 10569 byte. Mô hình trên đĩa chiếm 15231350 byte theo worker. [Kết quả đo](../../../packages/grammar/experiments/contextual/cost.json) có cả đầu vào lặp, nhiều dấu câu và độ dài 100, 500, 2.000. Chưa có ngân sách triển khai.

## Tái lập và bước tiếp theo

- Theo [hướng dẫn chạy và nguồn](../../../packages/grammar/experiments/contextual/README.md), kiểm tra [mã nhận diện](../../../packages/grammar/experiments/contextual/frozen.sha256), [bộ chấm](../../../packages/grammar/experiments/contextual/protocol.sha256), [dữ liệu](../../../packages/grammar/experiments/contextual/corpus/dataset.sha256) và [dự đoán](../../../packages/grammar/experiments/contextual/corpus/predictions.sha256). Luật, mẫu, cách chấm và nhãn đã cố định trước suy luận. Không có lần dùng phương án dự phòng. Bật và tắt ghi dấu vết trả cùng dự đoán trên 660 đầu vào. Tắt tín hiệu spaCy khôi phục R trên 1.029 đầu vào hồi quy.
- Sau lượt đầu, cấu hình TypeScript toàn repo yêu cầu đổi bốn thuộc tính khai báo trong tham số hàm khởi tạo thành thuộc tính tường minh trong [context.ts](../../../packages/grammar/experiments/contextual/engine/context.ts). SHA-256 mã nguồn đổi từ `4e4c33506a7dd97d95d82de3b60ecd9e3e8038a6cc5e3f01d8096bfa57456d63` sang `73c4260225da2dd474f56f1c4a2080d953c85b7391ef36512a955329c6714f0a` trước khi đổi tên thư mục. JavaScript do Bun 1.4.5 biên dịch trước và sau trùng từng byte. Khi chạy lại, dự đoán, dấu vết, báo cáo điểm và kết quả hồi quy cũng trùng từng byte. Chi phí ở bảng trên đo ở lượt đầu. Hai phép đo có và không ghi dấu vết chạy theo đợt riêng, nên chưa thể quy chênh lệch thời gian nhỏ cho thao tác ghi.
- Khi đổi tên theo phương pháp, đã cập nhật đường dẫn import, tên giai đoạn chẩn đoán và mã kiểm tra nguồn. Chạy lại 540 và 660 văn bản cho cùng dự đoán, phiếu ẩn tên và điểm. Dấu vết của 660 văn bản cũng trùng từng byte. Xem [kế hoạch kiểm tra mệnh đề](grammar-poc-clause.md) cho bước tiếp theo.
- [Passage Card](../../../packages/grammar/experiments/contextual/replay/build.ts) giữ nguồn khi chuyển bản và tab. [Kiểm thử Chromium](../../../packages/grammar/scripts/browser.ts) chạy ở 320 và 1.280 px. Kiểm tra bổ sung ở 320 px đối chiếu văn bản và số ghi chú của cả 2.640 lượt hiển thị. Đã mở đủ 679 mục trong phiếu mù để kiểm tra vùng tô. Không tính thao tác thử giao diện thành phiếu chấm.
- Nhãn do AI soạn và chưa phân xử. Mẫu gồm nhiều câu theo họ, phụ đề cùng nhà sản xuất và hướng dẫn lặp trong `t03-2`. Cần xác minh mức độc lập giữa các nguồn. Khoảng tin cậy theo cụm không phản ánh sai nhãn hoặc thiên lệch chọn nguồn. Ưu tiên rà cụm chỉ mục đích, sở hữu, câu hỏi, phủ định và mọi văn bản trống theo [quy trình hai người đọc](../../../packages/grammar/experiments/contextual/evaluation/README.md).
- Dùng tập đã mở để điều tra hồi quy. Nếu thay luật, mẫu, ngưỡng hoặc đáp án, giữ bản cũ và xác nhận lại trên nguồn mới độc lập. Giữ `pattern` ở mức thử nghiệm. Chưa mở rộng cấu trúc hoặc đổi luồng dịch sản phẩm.
