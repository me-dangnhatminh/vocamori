---
id: PLAN-002-V2
title: So sánh ba phương án nhận diện ngữ pháp cho Passage Card
type: feature-plan
status: draft
owner: backend
version: 1.0.2
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: proposed
depends_on:
  - FEAT-002
  - PLAN-002
  - DOC-GRAMMAR-EVAL-001
related_docs:
  - FEAT-006
  - ADR-001
  - ADR-007
---

# POC khớp mẫu trên Passage Card · Đợt 2

**Tiến độ ngày 02/01/2027.** Đã có [kết quả tự động, chi phí và quyết định tạm thời](grammar-v2-evaluation.md) cùng [bản phát lại ba phương án](../../../packages/grammar/experiments/pattern/evaluation/README.md). P3 còn thiếu hai lượt rà nghĩa độc lập và phân xử bất đồng. Các ngưỡng dưới đây được giữ nguyên.

**Quyết định cần đưa ra** — Giữ bộ nhận diện TypeScript, bổ sung nhãn từ loại (POS), hay dùng thêm quan hệ phụ thuộc cú pháp? Chỉ đề xuất phương án phức tạp hơn khi người đọc nhận được ít ghi chú sai hơn hoặc nhiều ghi chú đúng hơn với chi phí chấp nhận được.

Phạm vi là [thử nghiệm cục bộ AC-002-30](spec.md#offline-grammar-experiment) cho [REQ-007 và REQ-020](../../product/requirements.md). Giữ [12 cấu trúc của v1](plan.md), dữ liệu JSON tách khỏi SQLite, lời giải thích tiếng Việt và [quy ước tô sáng](../../../packages/grammar/README.md). Thử nghiệm chưa thay đổi Web, Extension, API, lưu trữ hay quy trình phát hành.

## 1. Mốc đối chứng và giả thuyết

**Đã quan sát.** Chạy lại [bộ chấm](../../../packages/grammar/scripts/score.ts) tại `411859c` với dữ liệu 0.1.0 cho kết quả trùng [báo cáo v1](grammar-evaluation.md). Trên 240 câu, có 115 lần khớp, 10 báo nhầm và 16 bỏ sót. Precision đạt 92,0% và recall đạt 87,8% theo ID và vị trí. Trên 30 đoạn tự soạn, bộ nhận diện khớp 38/46 lần và không báo nhầm. Chưa có thẩm định độc lập từng lời giải thích. Điểm đối chứng cho v2 sẽ được đo lại trên cùng văn bản mới với B và C.

| Phương án            | Thông tin bộ nhận diện được dùng                                                        | Câu hỏi cần kiểm chứng                                                              |
| -------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| A · `pattern`        | [Bộ nhận diện pattern](../../../packages/grammar/src/index.ts) nguyên trạng ở `411859c` | Bộ đơn giản nhất đạt đến đâu trên câu chưa thấy?                                    |
| B · `pattern-pos`    | Thêm nhãn từ loại tổng quát và chi tiết cho từng từ                                     | Nhận ra động từ ngoài danh sách và phân biệt phân từ với tính từ tốt hơn bao nhiêu? |
| C · `pattern-syntax` | Giữ nguyên nhãn của B, thêm từ chi phối và loại quan hệ cú pháp                         | Xác định được vai trò của trợ động từ, bổ ngữ và ranh giới cụm tốt hơn B bao nhiêu? |

### Trường hợp cần phân biệt

| Hiện tượng từ v1                                                          | Điều cần quan sát khi so sánh từng cặp                                                                                              |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `have heated floors` và `have heated the room`                            | B có phân biệt được hai cách dùng của `heated`? Nếu nhãn giống nhau, C có tận dụng quan hệ với danh từ và tân ngữ?                  |
| `have been building` và `has been finding a place` sau `His only concern` | Đo nhầm lẫn giữa tiếp diễn và cụm danh động từ làm bổ ngữ. Kiểm tra cả nhãn lẫn điểm kết thúc vùng tô.                              |
| `used to connect` và `used to swim`                                       | Thử câu đầy đủ có công cụ, thói quen, chủ ngữ dài và đảo ngữ. Ghi nhận khi áp dụng thông tin cú pháp lại làm sai câu trước đó đúng. |
| `as` chỉ nguyên nhân hoặc thời gian, `only too happy`                     | Cả ba có thể phân tích đúng cú pháp mà vẫn giải thích sai nghĩa. Chấm riêng lỗi đảo nghĩa và khả năng bỏ qua khi thiếu căn cứ.      |

Các ví dụ trên chỉ dùng để phát triển và phân tích lỗi. Không thêm ngoại lệ theo câu mẫu hay từ riêng của bộ đánh giá.

## 2. Cô lập phần thay đổi

- **Một đường xử lý chung.** Dùng cùng văn bản `trim().normalize('NFC')`, giới hạn 2.000 đơn vị UTF-16, bộ tách từ và câu của A, ID, dữ liệu từ, mẫu giải thích, cách gộp trùng và thứ tự kết quả. A chạy trực tiếp. Khi tắt tín hiệu mới, B phải trả kết quả giống A, C giống B trên toàn bộ tập hồi quy. Nếu phát hiện lỗi chung, ghi lại và xử lý ở vòng sau.
- **Một mô hình cho B và C.** Thử trước một mô hình tiếng Anh chạy cục bộ có thể tách bước POS và phân tích phụ thuộc. Ứng viên đầu tiên để thử tính khả thi là spaCy chạy trong môi trường Python cục bộ riêng. Chốt công cụ, phiên bản, trọng số, mã kiểm tra, giấy phép và cấu hình trên tập phát triển. B phải chạy được khi tắt phần phân tích phụ thuộc. Với cùng đầu vào, token và POS của B và C phải trùng nhau. Loại công cụ khỏi phép so sánh nếu không cô lập được hai tín hiệu.
- **Ánh xạ theo vị trí.** Giữ chỉ số đầu và cuối của từng token. Nếu công cụ đếm theo điểm mã Unicode, chuyển sang UTF-16 trước khi ghép. Kiểm tra bằng cách cắt chuỗi gốc, gồm emoji, dấu tổ hợp, dạng rút gọn, từ lặp, câu hỏi và phụ đề xuống dòng. Khi không ghép được, quay về A cho câu đó ở cả B và C và ghi số lần. Lỗi mô hình, hết thời gian hoặc mất kết quả phải được đếm riêng, không bỏ đơn vị thử ra khỏi mẫu số.
- **Cho phép cả thêm và loại dự đoán.** B có thể mở rộng ứng viên động từ khi POS cho phép. C có thể sửa vùng tô theo quan hệ cú pháp. Mỗi thay đổi phải có lý do tổng quát và cặp kiểm thử đúng/sai. Ghi lại tín hiệu nào đã thay đổi kết quả. Không cho B đọc quan hệ phụ thuộc, không dùng thêm từ điển, LLM hay quy tắc ngữ nghĩa riêng cho C.
- **Giữ thử nghiệm độc lập.** Đề xuất đặt mã thử ở `packages/grammar/experiments/pattern/`, mô hình và môi trường thực thi bên ngoài gói phát hành. Trao đổi dữ liệu cục bộ theo ID qua JSON, tách đáp án khỏi đầu vào. Không gửi văn bản ra mạng, không thêm phụ thuộc runtime vào package. Tuân thủ [ranh giới workspace](../../architecture/decisions/ADR-001-workspace-boundaries.md) và [quy trình thay đổi phụ thuộc](../../governance/ai-workflow.md#5-autonomy-matrix-autonomous-vs-approval-required-changes).

## 3. Dữ liệu và cách chấm

| Tập                   | Quy mô đề xuất                                                  | Cách dùng                                                                                                  |
| --------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Phát triển và hồi quy | 160 ca phát triển, 240 câu và 30 đoạn của v1                    | Tái hiện lỗi, viết quy tắc và kiểm tra tương thích. Báo riêng các ca trước đúng, nay sai.                  |
| Câu mới có chủ đích   | 480 câu, mỗi cấu trúc 20 ca dương và 20 ca dễ nhầm              | Kiểm tra khả năng phân biệt. Gán nhãn mọi cấu trúc kể cả khi nhãn đích vắng mặt.                           |
| Đoạn đọc mới          | 60 đoạn, mỗi loại 20 đoạn văn xuôi, phụ đề và tài liệu kỹ thuật | Lấy đoạn liên tiếp theo quy tắc chọn trước, gồm cả đoạn không có cấu trúc. Đo riêng từng loại và toàn tập. |

1. Người chuẩn bị đề độc lập với người viết quy tắc. Dùng nguồn có quyền sử dụng, lưu xuất xứ và điều kiện sử dụng. Không lấy lịch sử dịch cá nhân. Ưu tiên văn bản tự nhiên cho 60 đoạn. Nếu thiếu nguồn, ghi thiếu và báo riêng phần mô phỏng.
2. Tách theo tài liệu, tác giả hoặc chuỗi phụ đề và họ mẫu câu. Giữ các cặp gần giống trong cùng tập. Kiểm tra trùng nguyên văn và rà những câu chỉ thay danh từ. Đáp án gồm ID cấu trúc, cách dùng dự kiến, vùng tô, nhãn cần loại và lý do với ca mơ hồ. Nếu câu thiếu căn cứ để khẳng định một nghĩa, đáp án yêu cầu bỏ qua nghĩa đó.
3. Chốt bộ đề, quy tắc chấm, phiên bản công cụ và ngưỡng quyết định trước lần chạy chính thức. Giữ kín cả văn bản lẫn đáp án với người phát triển đến khi đóng băng A/B/C. Chạy cả ba trên cùng thứ tự câu, lưu đầu ra thô trước khi mở đáp án. Chỉ dùng dữ liệu mới cho vòng đánh giá độc lập tiếp theo nếu đã dùng lỗi để sửa quy tắc.
4. Dùng [hàm `score`](../../../packages/grammar/scripts/score.ts) với kết quả đã lưu theo từng ca. Kiểm tra trùng văn bản hoặc chấm từng ca theo ID vì hàm nhận diện hiện nhận chuỗi. Ghép một dự đoán với tối đa một đáp án. Sai ID, vùng tô hoặc nghĩa khiến dự đoán bị tính sai và đáp án vẫn bị tính thiếu.
5. Trộn và ẩn tên phương án khi rà nghĩa. Hai người đọc độc lập đối chiếu từng ghi chú khớp ID và vị trí với văn cảnh, gồm cả phủ định và nghi vấn. Chấm một lần cho đầu ra giống hệt trong cùng ngữ cảnh. Phân xử bất đồng, lưu lý do và dùng `--reject` để tính lại điểm theo từng phương án. Nếu chưa rà đủ, công bố kết quả tự động tạm thời và số ca còn thiếu, chưa chọn phương án thắng.

## 4. Đo lợi ích và chi phí

**Chất lượng.** Báo cáo riêng hai tập mới, trước và sau rà nghĩa. Với mỗi phương án, ghi số khớp đúng, báo nhầm, bỏ sót, precision, recall, số câu không trả ghi chú, số lần quay về A và lỗi đảo nghĩa. Tách theo 12 cấu trúc và loại văn bản. Không có dự đoán thì precision chưa xác định. Chấm trước khi UI giới hạn số dòng.

**Hiệu quả từng bước.** So sánh B với A, C với B và C với A trên từng câu. Đếm lỗi đã sửa, lỗi mới, câu đúng bị bỏ qua và câu được cứu nhờ tìm thêm ứng viên. Ước lượng khoảng tin cậy 95% cho chênh lệch precision và recall bằng cách lấy mẫu lại 10.000 lần, dùng cùng chỉ mục cho ba phương án, giữ nguyên cụm câu liên quan hoặc đoạn nguồn, lưu seed. Không coi các lần xuất hiện trong cùng đoạn là các mẫu độc lập.

**Chi phí.** Mở rộng [bài đo v1](../../../packages/grammar/scripts/benchmark.ts) trên cùng máy và cùng mức song song. Thử 100, 500 và 2.000 ký tự, gồm đoạn văn, dấu câu, từ lặp và đoạn tự nhiên. Đo 10 lần khởi động tiến trình mới đến kết quả đầu tiên. Với mô hình đã nạp, chạy 40 lượt làm nóng rồi đo 300 lượt mỗi cấu hình, đảo thứ tự A/B/C giữa các vòng. Ghi p50/p95 toàn luồng, thời gian CPU, RSS đỉnh của cả tiến trình chính và phụ, kích thước mô hình và dữ liệu trên đĩa. Tính cả thời gian chuyển dữ liệu, gắn nhãn và phân tích cú pháp, tắt cache kết quả. Không dùng nhãn tính sẵn để báo độ trễ.

**Vận hành.** Trước P3, ghi rõ ngân sách p95 và RAM cho môi trường dự kiến nếu đã xác định nơi chạy. Nếu chưa có ngân sách, chỉ kết luận về lợi ích ngôn ngữ và chi phí đo được. Báo CPU-giây trên 1.000 đoạn, RAM cho một worker và số tiến trình cần duy trì ở cùng tải. Chỉ quy đổi thành tiền khi có cấu hình hạ tầng, mức sử dụng và đơn giá xác định. Ghi rõ khi một phương án cần thêm dịch vụ để hoạt động bên ngoài môi trường thử nghiệm.

## 5. Quy tắc chọn phương án

Các ngưỡng dưới đây là đề xuất cho thử nghiệm. Chốt chúng trước khi mở tập mới.

1. **Điều kiện tối thiểu.** Trên từng tập mới sau rà nghĩa, precision ≥ 95% và recall ≥ 70%. Trên 480 câu, một nhóm đạt tiêu chí riêng khi nhận đúng ít nhất 14/20 ca dương và không báo nhầm nhãn đích trong 20 ca loại trừ. Giữ cả 12 nhóm khi tính điểm tổng. Nhóm còn lỗi đảo nghĩa hoặc chưa đạt tiêu chí riêng cần được xử lý trước khi đề xuất sử dụng cho người học.
2. **Giới hạn số ghi chú đúng bị mất.** B hoặc C chỉ được đề xuất nếu recall trên mỗi tập giảm tối đa 2 điểm phần trăm so với A và không phát sinh lỗi đảo nghĩa mới. Xem riêng số ghi chú đúng bị loại. Tập quá ít dự đoán để tính điểm thì chưa đủ bằng chứng.
3. **Giá trị tăng thêm.** Bắt đầu từ phương án đơn giản nhất đạt điều kiện. Chỉ nâng lên phương án phức tạp hơn nếu trên 60 đoạn, precision tăng ít nhất 2 điểm phần trăm hoặc recall tăng ít nhất 5 điểm phần trăm so với phương án đang chọn. Khoảng tin cậy của mức tăng phải nằm trên 0 và chỉ số còn lại giảm tối đa 2 điểm phần trăm trên mỗi tập. Nếu A chưa đạt, so phương án đầu tiên đủ điều kiện với A theo cùng quy tắc. Nếu B không đạt, vẫn xét C trực tiếp với A.
4. **Kết luận.** Loại phương án chậm hơn, tốn RAM hơn và không cải thiện chất lượng. Khi nhiều phương án đạt và lợi ích của bước tiếp theo nhỏ hơn ngưỡng, giữ phương án đơn giản hơn. Nếu chưa có phương án đạt, giữ nguyên `pattern` ở mức thử nghiệm. Nếu chênh lệch chưa rõ, lấy thêm tài liệu độc lập. Không hạ ngưỡng, bỏ nhóm khó hay ghép kết quả tốt nhất của từng nhóm sau khi xem điểm. Một hướng kết hợp cần thử nghiệm mới. Chỉ xem xét mở rộng lên 50 cấu trúc sau khi xử lý các nhóm chưa đạt và đánh giá riêng chi phí tích hợp.

## 6. Thứ tự triển khai và đầu ra

| Bước | Công việc                                                                                        | Bằng chứng hoàn thành                                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| P0   | Ghim A, tái hiện v1, thống nhất đáp án và chuẩn bị hai tập mới độc lập                           | Kết quả v1 khớp báo cáo, danh mục nguồn và mã kiểm tra của đề được lưu riêng                                                                |
| P1   | Thử tính khả thi trên dữ liệu cũ, chọn công cụ cho B/C, kiểm tra quyền sử dụng và cách căn token | B và C cho cùng nhãn POS. Kiểm thử Unicode và vùng tô rời nhau đều đạt                                                                      |
| P2   | Viết và kiểm thử từng thay đổi POS, sau đó quan hệ phụ thuộc, đóng băng cả ba                    | Tắt từng tín hiệu khôi phục phương án liền trước, có bảng lỗi hồi quy và cấu hình tái lập                                                   |
| P3   | Chạy hai tập mới, rà nghĩa ẩn tên, đo chi phí và đối chiếu từng cặp                              | Lưu dự đoán thô, lý do bác ghi chú, kết quả chấm và bảng chi phí cho A/B/C                                                                  |
| P4   | Phát lại kết quả từng phương án trên cùng Passage Card và viết báo cáo quyết định                | Kiểm tra chuột, bàn phím, đổi tab, câu không có ghi chú, vùng tô ở 320 và 1.280 px. Báo cáo nêu phương án đề xuất hoặc bằng chứng còn thiếu |

Khi triển khai, dùng [kiểm thử ngữ pháp](../../../packages/grammar/tests/), [kiểm tra ranh giới workspace](../../../apps/ext/tests/workspace-boundaries.test.ts) và [quy trình xác minh](../../operations/runbook.md#workspace-verification). Giữ lệnh `grammar:preview` sẵn có để quay lại bằng cách ngừng dùng bộ so sánh khớp mẫu. Mọi đề xuất tích hợp vào sản phẩm sẽ có đánh giá kiến trúc, chi phí và hợp đồng riêng.
