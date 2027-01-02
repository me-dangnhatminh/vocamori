---
id: DOC-GRAMMAR-EVAL-006
title: Bốn phương pháp nhận diện ngữ pháp với dictionary VocaMori
type: report
status: draft
owner: backend
version: 1.0.1
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: observed
depends_on:
  - PLAN-002-CLAUSE-COMPETITION
  - DOC-GRAMMAR-EVAL-005
  - FEAT-002
related_docs:
  - DOC-TRACE-001
  - ADR-011
---

# Bốn phương pháp với cùng từ điển Anh–Việt

**Chưa chọn phương pháp để đưa vào Passage Card.** Trên 180 đoạn đã mở, Clause Competition thêm từ điển (DM+) khớp đúng 92/115 vị trí và báo nhầm 3 lần. DM gốc khớp 90, Clause với bộ hình thái cũ (M) khớp 94, đều báo nhầm 3 lần. Một trong hai vị trí DM+ lấy lại phụ thuộc vào việc coi mạo từ `a` là động từ. Trên 480 câu, DM+ tiến bộ rõ hơn, chủ yếu ở `used-to`.

[Thiết kế](../../superpowers/plans/2027-01-02-grammar-clause-competition.md#so-sánh-bốn-phương-pháp-với-cùng-dictionary) · [Lệnh tái hiện](../../../packages/grammar/experiments/dictionary/README.md) · [Mã kiểm tra đầu ra](../../../packages/grammar/experiments/dictionary/development.sha256) · [Đánh giá trước](grammar-clause-competition-evaluation.md)

Khi [tổ chức lại mã thử nghiệm](../../../packages/grammar/README.md#đối-chiếu-kết-quả), cả 12 cấu hình cho cùng dự đoán, dấu vết và điểm số. Trong 13 tệp đã khóa, chỉ `result.json` đổi trường `frozen` ghi mã kiểm tra giao thức. Các số đo thời gian và bộ nhớ bên dưới thuộc lần đo ban đầu.

## Tám cấu hình chính

A là Pattern, R là Contextual, M là Clause với bộ hình thái hiện tại, DM thêm bước phân xử nghĩa. Dấu `+` chỉ bật chỉ mục trích từ dictionary. Mỗi ô đếm theo thứ tự **đúng / báo nhầm / bỏ sót**. Cần khớp ID cấu trúc và toàn bộ vùng tô. Hai người chưa rà độc lập lời giải thích. Mỗi cặp câu chỉ đạt khi cả hai câu khớp đủ mọi ghi chú và không phát thừa.

| Cấu hình |       480 câu | Precision | Recall | Cặp đạt / 240 | Trọng tâm / 140 |     180 đoạn | Precision | Recall |
| -------- | ------------: | --------: | -----: | ------------: | --------------: | -----------: | --------: | -----: |
| A        | 174 / 36 / 93 |    82,86% | 65,17% |           145 |              82 | 82 / 10 / 33 |    89,13% | 71,30% |
| A+       | 192 / 44 / 75 |    81,36% | 71,91% |           155 |              85 | 82 / 14 / 33 |    85,42% | 71,30% |
| R        | 200 / 13 / 67 |    93,90% | 74,91% |           177 |              96 | 81 / 12 / 34 |    87,10% | 70,43% |
| R+       | 218 / 27 / 49 |    88,98% | 81,65% |           186 |             100 | 81 / 18 / 34 |    81,82% | 70,43% |
| M        | 203 / 12 / 64 |    94,42% | 76,03% |           180 |              96 |  94 / 3 / 21 |    96,91% | 81,74% |
| M+       | 215 / 25 / 52 |    89,58% | 80,52% |           184 |             101 |  93 / 5 / 22 |    94,90% | 80,87% |
| DM       |  203 / 4 / 64 |    98,07% | 76,03% |           186 |             102 |  90 / 3 / 25 |    96,77% | 78,26% |
| DM+      |  219 / 7 / 48 |    96,90% | 82,02% |           195 |             112 |  92 / 3 / 23 |    96,84% | 80,00% |

Bốn cấu hình bổ sung dùng cùng chỉ mục. Pattern chỉ có thể thêm các động từ tương thích vào nhóm nguyên mẫu. Contextual nhận nhãn theo token. M+ và DM+ nhận cùng tín hiệu từ loại ở tám cấu trúc và giữ nguyên bốn cấu trúc còn lại. Trên tám cấu trúc này ở đoạn tự nhiên, A+ khớp 62/72 vị trí, R+ khớp 60, M+ khớp 62 và DM+ khớp 61. Kết quả giữa các phương pháp còn phụ thuộc cách chúng tiếp nhận dữ liệu.

## Lợi ích và đánh đổi

Các cột thay đổi tính bằng điểm phần trăm, kèm khoảng 95% mô tả dữ liệu đã xem. [Bộ chấm](../../../packages/grammar/experiments/dictionary/report.ts) dùng 10.000 lượt lấy mẫu ghép cặp, seed `20270102`, giữ nguyên 103 cụm theo cấu trúc ở bộ câu và 60 cụm theo loại nguồn ở bộ đoạn. Mỗi hàng lấy cấu hình bên trái trừ bên phải.

| Tập  | So sánh  | Đúng mới / mất | Nhầm mới / bỏ được |               Δ precision |                  Δ recall |
| ---- | -------- | -------------: | -----------------: | ------------------------: | ------------------------: |
| Câu  | A+ − A   |         25 / 7 |              8 / 0 |   -1,50 [-4,25 đến +1,03] |  +6,74 [+2,85 đến +11,07] |
| Câu  | R+ − R   |         25 / 7 |             16 / 2 |   -4,92 [-8,16 đến -1,88] |  +6,74 [+2,98 đến +10,90] |
| Câu  | R+ − A+  |         34 / 8 |            10 / 27 |  +7,62 [+1,79 đến +13,76] |  +9,74 [+4,78 đến +15,14] |
| Câu  | M+ − M   |         19 / 7 |             15 / 2 |   -4,84 [-8,01 đến -2,01] |   +4,49 [+1,46 đến +8,00] |
| Câu  | M+ − A+  |        35 / 12 |            11 / 30 |  +8,23 [+2,00 đến +14,64] |  +8,61 [+3,27 đến +14,29] |
| Câu  | M+ − R+  |          1 / 4 |              1 / 3 |   +0,60 [-0,90 đến +2,39] |   -1,12 [-3,10 đến +0,39] |
| Câu  | DM+ − DM |         19 / 3 |              3 / 0 |   -1,16 [-3,18 đến +0,20] |   +5,99 [+2,94 đến +9,33] |
| Câu  | DM+ − A+ |         34 / 7 |             2 / 39 | +15,55 [+8,88 đến +22,52] | +10,11 [+4,51 đến +16,02] |
| Câu  | DM+ − R+ |          9 / 8 |             2 / 22 |  +7,92 [+3,75 đến +12,49] |   +0,37 [-2,73 đến +3,32] |
| Câu  | DM+ − M+ |          8 / 4 |             1 / 19 |  +7,32 [+3,40 đến +11,84] |   +1,50 [-1,08 đến +3,86] |
| Đoạn | A+ − A   |          0 / 0 |              4 / 0 |   -3,71 [-7,40 đến -0,89] |   +0,00 [+0,00 đến +0,00] |
| Đoạn | R+ − R   |          3 / 3 |              6 / 0 |   -5,28 [-9,64 đến -1,56] |   +0,00 [-4,13 đến +4,12] |
| Đoạn | R+ − A+  |          4 / 5 |              8 / 4 |   -3,60 [-8,18 đến +0,72] |   -0,87 [-5,79 đến +4,20] |
| Đoạn | M+ − M   |          1 / 2 |              2 / 0 |   -2,01 [-4,93 đến +0,06] |   -0,87 [-3,80 đến +1,89] |
| Đoạn | M+ − A+  |         14 / 3 |             3 / 12 |  +9,48 [+2,32 đến +17,81] |  +9,57 [+2,68 đến +16,67] |
| Đoạn | M+ − R+  |         14 / 2 |             0 / 13 | +13,08 [+6,91 đến +20,47] | +10,43 [+4,27 đến +17,27] |
| Đoạn | DM+ − DM |          2 / 0 |              0 / 0 |   +0,07 [+0,00 đến +0,31] |   +1,74 [+0,00 đến +4,55] |
| Đoạn | DM+ − A+ |         14 / 4 |             1 / 12 | +11,43 [+5,06 đến +18,97] |  +8,70 [+1,69 đến +16,04] |
| Đoạn | DM+ − R+ |         16 / 5 |             0 / 15 | +15,02 [+8,49 đến +22,43] |  +9,57 [+1,98 đến +17,27] |
| Đoạn | DM+ − M+ |          2 / 3 |              0 / 2 |   +1,94 [-0,18 đến +4,88] |   -0,87 [-4,76 đến +2,83] |

**Phân xử nghĩa.** Trên 140 cặp trọng tâm, DM+ hơn M+ 11 cặp, tăng 7,86 điểm [2,63 đến 13,97]. Trên đoạn tự nhiên, DM+ loại hai báo nhầm của M+, lấy lại hai vị trí và mất ba. Precision tăng 1,94 điểm, recall giảm 0,87 điểm. Cả hai khoảng đều chứa 0. Khi chuyển từ dữ liệu cũ sang dữ liệu mới, chênh lệch recall giữa DM và M trên đoạn chuyển từ −3,48 sang −0,87 điểm. M+ cũng suy giảm, nên mức thu hẹp khoảng cách không thể quy hết cho DM+.

### Tách theo loại văn bản

Mỗi loại có 60 đoạn từ 20 cụm. Giữ cả đoạn không có nhãn. Tệp `result.json` ghi từng cấu trúc trong từng loại văn bản, kết quả ghép cặp và các vị trí thay đổi.

| Nguồn    |           A |          A+ |           R |          R+ |           M |          M+ |          DM |         DM+ |
| -------- | ----------: | ----------: | ----------: | ----------: | ----------: | ----------: | ----------: | ----------: |
| Văn xuôi | 37 / 4 / 10 | 37 / 4 / 10 |  38 / 5 / 9 | 37 / 6 / 10 |  42 / 1 / 5 |  41 / 2 / 6 |  39 / 1 / 8 |  40 / 1 / 7 |
| Phụ đề   |  30 / 4 / 9 |  30 / 7 / 9 | 28 / 5 / 11 | 27 / 9 / 12 |  34 / 1 / 5 |  33 / 2 / 6 |  33 / 1 / 6 |  33 / 1 / 6 |
| Kỹ thuật | 15 / 2 / 14 | 15 / 3 / 14 | 15 / 2 / 14 | 17 / 3 / 12 | 18 / 1 / 11 | 19 / 1 / 10 | 18 / 1 / 11 | 19 / 1 / 10 |

## Khi chỉ thêm động từ nguyên mẫu

Cả bốn phương pháp nhận đúng cùng tập động từ trước khi gộp với dữ liệu riêng. Đây là lượt kiểm tra độ nhạy đã định trước.

| Cấu hình |       480 câu | Precision | Recall | Cặp đạt / 240 | Trọng tâm / 140 |     180 đoạn | Precision | Recall |
| -------- | ------------: | --------: | -----: | ------------: | --------------: | -----------: | --------: | -----: |
| A:VB     | 192 / 44 / 75 |    81,36% | 71,91% |           155 |              85 | 82 / 14 / 33 |    85,42% | 71,30% |
| R:VB     | 220 / 22 / 47 |    90,91% | 82,40% |           187 |             102 | 84 / 16 / 31 |    84,00% | 73,04% |
| M:VB     | 217 / 18 / 50 |    92,34% | 81,27% |           187 |             103 |  95 / 3 / 20 |    96,94% | 82,61% |
| DM:VB    |  218 / 6 / 49 |    97,32% | 81,65% |           196 |             112 |  92 / 3 / 23 |    96,84% | 80,00% |

M:VB đạt 95/115 vị trí đúng trên đoạn nhưng chỉ đạt 92,34% precision trên câu. DM:VB và DM+ có cùng điểm trên đoạn. So với DM:VB, DM+ thêm một vị trí đúng ròng và một báo nhầm trên câu. Chưa đủ căn cứ đổi ứng viên theo lượt đo này.

## Vì sao một ghi chú thay đổi

Sau khi chấm, [phép kiểm tra thăm dò](../../../packages/grammar/experiments/dictionary/ablation.ts) bỏ lần lượt từng cặp khóa và từ loại ở mọi lần xuất hiện trong cùng văn bản rồi so đầu ra. Kết quả nằm trong `ablation.json`. Các phép thử này không làm thay đổi điểm, luật hoặc danh sách từ.

- **Hai vị trí mới trên đoạn của DM+.** Ở `t06-2`, bỏ nhóm động từ của `rely` làm mất ghi chú “used to rely”. Ở `p19-3`, bỏ nhóm động từ của `a` làm mất ghi chú “as we turned into the avenue”. [Luật thời gian](../../../packages/grammar/experiments/clause-competition/engine/discourse.ts) tìm vị ngữ sau chủ ngữ ngắn. Trong “encountered a reprieve”, nó có thể lấy `a` làm vị ngữ. Vùng tô đúng theo nhãn nhưng dấu hiệu này sai ngữ cảnh.
- **Bốn ghi chú DM từng mất so với M.** Chỉ `p19-3` xuất hiện trở lại. Ở `p02-1`, `p14-1`, `s19-2`, `but` nằm đầu câu sau khi tách token. DM+ vẫn ghi thiếu căn cứ. Luật xét hai vế không dùng tín hiệu từ loại mới khi kiểm tra câu trước, và không có câu trước ở đầu đoạn. Cần kiểm tra quan hệ giữa các vế.
- **Sai do từ đa loại.** R+ và M+ chuyển hai ghi chú hoàn thành tiếp diễn thành hoàn thành ở `p11-1` và `s13-2`. Bỏ nhóm danh từ của `turning` hoặc `mapping` khôi phục đầu ra tương ứng. A+ và R+ cùng thêm bốn báo nhầm mục đích khi nhận `a`, `Mars`, `orbit` hoặc `date` là động từ sau `to`.
- **Trên câu ngắn.** DM+ thêm 15 vị trí đúng cho `used-to`, 3 cho `be-used-to`, 1 cho `turn-change`. Mất ba ghi chú hoàn thành tiếp diễn khi `burning` hoặc `running` cũng có thể là tính từ. Ba báo nhầm mới liên quan đến hướng đi “turns east”, cụm rút gọn “crane used to unload” và tân ngữ đứng trước “seal Maya used to stamp”.

## Chi phí và tái hiện

Từ 123.709 mục Anh–Việt, [bộ xuất](../../../packages/grammar/experiments/dictionary/export.ts) loại 49.052 mục nhiều token và 4.678 mục thiếu nhóm phù hợp, gộp ba khóa trùng sau chuẩn hóa. Còn 69.976 khóa và 12.002 động từ tương thích Pattern. Trong 13.829 token trên 660 văn bản, gồm cả dấu câu, 7.210 khớp khóa và 6.963 có ứng viên. Có 3.474 token nhận động từ trong lượt chỉ bổ sung động từ. Đây là độ phủ đầu vào. Độ chính xác từ loại vẫn chưa có nhãn độc lập để tính.

Chỉ mục dùng chung chiếm 1.461.168 byte, gzip còn 275.119 byte. Hai lần xuất mất khoảng 1,74 và 3,41 giây, gồm xác minh nguồn. [Phép đo](../../../packages/grammar/experiments/dictionary/benchmark.ts) dùng Bun 1.4.5 trên Linux, Intel i7-1185G7. Mỗi ô là trung vị ba vòng, mỗi cấu hình chạy trong tiến trình riêng, khởi động trước 40 mẫu. p50 và p95 gồm chuẩn bị và kiểm tra token, không gồm nạp chỉ mục hay lưu dấu vết. CPU đo cả 660 mẫu. RSS là đỉnh của cả tiến trình. Chênh lệch nhỏ dễ chịu ảnh hưởng của tải máy.

| Cấu hình | Nạp chỉ mục (ms) | Tạo bộ nhận diện (ms) | p50 (ms) | p95 (ms) | CPU (ms) | RSS (MiB) |
| -------- | ---------------: | --------------------: | -------: | -------: | -------: | --------: |
| A        |                — |                  0,09 |    0,029 |    0,148 |     76,4 |      65,0 |
| R        |                — |                  0,09 |    0,035 |    0,177 |    111,4 |      66,9 |
| M        |                — |                  0,15 |    0,103 |    0,493 |    318,2 |      76,1 |
| DM       |                — |                  0,08 |    0,136 |    0,895 |    346,7 |      78,3 |
| A+       |            67,94 |                 14,12 |    0,033 |    0,208 |     82,9 |      92,4 |
| R+       |            78,17 |                  0,17 |    0,050 |    0,244 |    141,3 |      95,6 |
| M+       |            64,61 |                  0,16 |    0,143 |    0,580 |    343,1 |     106,1 |
| DM+      |            86,03 |                  0,35 |    0,157 |    0,679 |    403,1 |     100,7 |
| A:VB     |            59,61 |                  9,50 |    0,023 |    0,137 |     61,2 |      95,2 |
| R:VB     |            58,11 |                  1,25 |    0,052 |    0,220 |    145,6 |     103,4 |
| M:VB     |            55,78 |                  1,17 |    0,113 |    0,443 |    290,6 |     106,9 |
| DM:VB    |            61,04 |                  1,78 |    0,132 |    0,539 |    334,9 |     104,0 |

## Giới hạn và bước tiếp theo

Tái hiện A, R, L, D, M, DM trước khi so sánh. Kiểm tra 1.630 mẫu có nhãn theo từng tập và 217 ca thăm dò riêng. Các tập cũ có giao nhau. DM+ mất ba vị trí đúng trên 160 mẫu phát triển và ba trên 240 câu ban đầu, dù tăng sáu trên 480 câu của đợt Pattern. Đề chính giữ nguyên [nhãn tranh chấp](../../../packages/grammar/experiments/clause-competition/annotation-guide.md) `t17-3`. Hai lượt xuất và chạy lại cho cùng chỉ mục, dự đoán, dấu vết và điểm.

DM+ còn dưới 14/20 ca dương ở `turn-change` (13) và `as-time` (11). Có báo nhầm nhãn đích trong các ca loại trừ của bốn nhóm, gồm hai nhóm trên, `present-perfect-continuous` và `used-to`. Mức tăng recall 1,74 điểm so với DM trên đoạn có khoảng 95% từ 0 đến 4,55 điểm. Chưa đạt [điều kiện kết luận](../../superpowers/plans/2027-01-02-grammar-clause-competition.md#quy-tắc-kết-luận-đặt-trước). Giữ `decision: null` và chưa mở đề xác nhận.

**Đề xuất.** Ưu tiên kiểm tra vai trò trong cụm và mệnh đề trước khi chấp nhận một từ loại, nhất là sau `to`, sau `been` và khi nối hai câu. Đăng ký trước phép thử trên các họ câu có cùng từ nhưng khác vai trò, giữ cả trường hợp từ điển giúp lẫn gây lỗi. Tránh thêm ngoại lệ theo các từ đã thấy. Cần đề độc lập và hai người rà nghĩa trước khi cân nhắc triển khai.
