---
id: PLAN-002-CLAUSE
title: Thử nghiệm nhận diện ngữ pháp theo vai trò trong mệnh đề
type: feature-plan
status: draft
owner: backend
version: 1.0.1
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: proposed
depends_on:
  - FEAT-002
  - PLAN-002-V3
  - DOC-GRAMMAR-EVAL-003
related_docs:
  - DOC-GRAMMAR-EVAL-002
  - ADR-001
  - ADR-007
  - DOC-TRACE-001
---

# POC nhận diện theo mệnh đề trên Passage Card

**Tiến độ.** Đã triển khai [sáu phương pháp trên cùng thẻ](../../../packages/grammar/experiments/clause/README.md). [Báo cáo phát triển](grammar-clause-evaluation.md) ghi nhận các bước đã chạy và giới hạn của nhãn cũ. Chưa mở đề xác nhận.

**Câu hỏi chính.** Xác định hành động chính, chủ ngữ và bổ ngữ trước khi chọn nghĩa có giúp người đọc nhận thêm ghi chú đúng trên đoạn tự nhiên mà vẫn đạt precision 95%? Sau đó đo riêng chi phí và lợi ích của spaCy.

**Phạm vi đề xuất.** Giữ [12 cấu trúc](plan.md), tiếng Anh đầu vào, lời giải thích tiếng Việt và [AC-002-30](spec.md#offline-grammar-experiment) cho [REQ-007 và REQ-020](../../product/requirements.md). Chỉ thay quyết định cho `purpose` và `present-perfect`. Kiểm tra cạnh tranh với `present-perfect-continuous`, thói quen, công dụng và bị động. Giữ các luật khác của nhóm theo ngữ cảnh để đo tác động ngoài dự kiến. Chưa thêm cấu trúc, đổi ứng dụng, API, SQLite, mô hình, phụ thuộc phát hành hay gửi văn bản ra ngoài.

## 1. Căn cứ và giả thuyết

**Đã quan sát trên nhãn tạm.** Trong [đợt so sánh theo ngữ cảnh](grammar-v3-evaluation.md), `pattern-syntax` khớp 9/25 cụm mục đích trên đoạn đọc, `contextual-syntax` khớp 6/25. Trên câu có chủ đích, hai số tương ứng là 13/20 và 19/20. Đối chiếu ID và vùng tô của 180 đoạn cho thấy 14 đoạn thay đổi. Trong 5 vị trí đúng bị mất có 4 cụm mục đích, trong 2 vị trí đúng được thêm có 1 cụm mục đích. Cả hai cùng thiếu 15 cụm mục đích. Khoảng tin cậy của chênh lệch trên đoạn vẫn chứa 0. Chưa kết luận ưu thế tổng quát hoặc độ đúng nghĩa.

| Cơ chế cần thử                      | Ca phát triển đã xem                                                                                                                                                              | Kết quả dự kiến nếu giả thuyết đúng                                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Tách vai trò khỏi điểm cuối vùng tô | [Luật mục đích](../../../packages/grammar/experiments/contextual/engine/infinitives.ts) bỏ qua `t01-2` vì có trạng ngữ trước dấu phẩy, dừng ở giới từ địa điểm trong `p06-1`      | Vẫn tìm được hành động chính khi cụm địa điểm hoặc trạng ngữ chen vào. Loại đúng câu hỏi gián tiếp và bổ ngữ bắt buộc.                 |
| Dựng khoảng theo loại bổ ngữ        | `s02-1` tô thừa phần mô tả danh từ. `s11-2` dừng giữa mệnh đề sau `ensure`.                                                                                                       | Giữ trọn tân ngữ liệt kê hoặc mệnh đề cần thiết, loại phần bổ nghĩa tùy chọn theo quy ước đã phân xử.                                  |
| Kiểm tra vai trò của phân từ        | [Luật hoàn thành](../../../packages/grammar/experiments/contextual/engine/auxiliary.ts) bác `have explored numerous …` trong `s05-1` dù mô hình nhận đúng trợ động từ và phân từ. | Đổi `many` thành `numerous` vẫn giữ nghĩa. Phân biệt với `have tiled roofs` khi văn cảnh xác nhận sở hữu.                              |
| Tách câu hỏi khỏi vị trí rời        | [Bộ dò chuỗi](../../../packages/grammar/experiments/contextual/engine/context.ts) vượt qua `yet to be` ở `s08-3` hoặc hiểu trạng từ là chủ ngữ ở `p12-1`.                         | Loại cách đọc hoàn thành trong `has yet to be explained`. Giữ câu kể khi thêm trạng từ. Câu đảo thực sự vẫn tô rời và phân biệt ý hỏi. |

Tất cả ví dụ trên chỉ dùng phát triển. Không thêm điều kiện theo ID, tên riêng, chuỗi câu hoặc danh sách ngoại lệ trích từ đề.

## 2. So sánh có đối chứng

Giữ nguyên các [phương pháp hiện có](../../../packages/grammar/README.md#phương-pháp-nhận-diện). Các lệnh `grammar:clause:*` chạy sáu phương pháp dưới đây.

| Tín hiệu                      | Khớp mẫu         | Chọn nghĩa theo ngữ cảnh | Theo mệnh đề    |
| ----------------------------- | ---------------- | ------------------------ | --------------- |
| TypeScript và JSON            | `pattern`        | `contextual`             | `clause`        |
| Cùng POS và quan hệ phụ thuộc | `pattern-syntax` | `contextual-syntax`      | `clause-syntax` |

- So từng phương pháp mới với **cả hai đối chứng cùng hàng**. Đối chiếu với nhóm theo ngữ cảnh để xác định phần luật thay đổi. Đối chiếu với nhóm khớp mẫu để tránh chỉ sửa được phần đã suy giảm. Giữ `pattern-pos` cho chẩn đoán trên dữ liệu phát triển.
- So `clause-syntax` với `clause` để đo giá trị tăng thêm của cú pháp. Hai bản dùng chung ứng viên, từ điển, xử lý mệnh đề, vùng tô và mẫu. Tắt tín hiệu phải trả từng trường giống `clause`. Khi thiếu Python, `clause` chạy độc lập. Khi lỗi mô hình, lệch token hoặc hết hạn, dùng `clause` cho câu lỗi và giữ câu trong mẫu số.
- Dùng [môi trường đã ghim](../../../packages/grammar/experiments/pattern/README.md#tái-lập) và cùng token NFC, giới hạn 2.000 đơn vị UTF-16. Đặt mã mới ở `packages/grammar/experiments/clause/`. Không sửa các đối chứng sau khi khóa.

## 3. Thiết kế thử

1. **Tìm ứng viên.** Giữ vị trí từ kích hoạt và các cách hiểu cạnh tranh. Thu thập cả động từ chưa có trong danh sách, dạng đảo, phủ định và trạng từ xen giữa. Chưa tính vùng tô.
2. **Xác định mệnh đề.** Ghi vị ngữ chính, chủ ngữ, chuỗi trợ động từ, động từ chi phối, tân ngữ và loại bổ ngữ. Xét cả mệnh đề chính đứng sau cụm mục đích. Giữ lại bằng chứng đồng thuận, mâu thuẫn và nguồn của từng nhận định.
3. **Chọn nghĩa.** Kiểm tra quan hệ hành động và mục tiêu, đối chiếu cách đọc bổ ngữ, công dụng và câu hỏi gián tiếp. Với hoàn thành, cần căn cứ `have` chi phối phân từ. Chỉ xác nhận đảo ngữ khi nhận ra chủ ngữ xen giữa phù hợp. Hậu tố, khoảng cách, dấu câu và một nhãn cú pháp riêng lẻ không đủ để tự quyết định. Nếu còn hai nghĩa không phân biệt được, bỏ qua và ghi lý do.
4. **Dựng vùng tô.** Dựng từ vai trò đã chọn. Giữ tiểu từ, danh sách và bổ ngữ cần thiết. Kiểm tra khoảng rời, từ lặp, dấu gạch nối, emoji và xuống dòng phụ đề. Nếu không tìm được khoảng an toàn, ghi lỗi dựng khoảng riêng. Không dùng kết quả dựng khoảng làm đầu vào cho bước chọn nghĩa.
5. **Viết lời giải thích.** Dùng loại câu, từ hỏi, phủ định và nghĩa đã xác định. Không suy ra câu hỏi từ số khoảng tô. Chỉ hiển thị [Note](../../../packages/grammar/README.md#dữ-liệu-và-vị-trí) cho người đọc. Lưu dấu vết riêng trên máy.

Trên tập phát triển, lần lượt thay bước xác định vai trò và chọn nghĩa, bước dựng khoảng, rồi bước giải thích. Đếm vị trí đúng thêm hoặc mất sau từng bước. Kiểm tra thay bộ dựng khoảng không đổi nghĩa đã chọn, thay mẫu không đổi khoảng hay thứ tự. Thử cả trường hợp mô hình sai nhưng luật đúng và ngược lại. Tạo cặp giữ nghĩa và đổi nghĩa bằng từ vựng khác cho từng giả thuyết.

## 4. Dữ liệu và kiểm soát sai lệch

| Tập              | Quy mô đề xuất                                                  | Mục đích                                                                                                                                   |
| ---------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Đã mở            | 430 + 540 + 660 văn bản của ba đợt, cùng mọi câu thăm dò đã xem | Hồi quy, giải thích sai khác, kiểm thử từng bước. Không đưa vào điểm xác nhận.                                                             |
| Đối chiếu mới    | 240 cặp, 20 cặp mỗi cấu trúc                                    | Mỗi nhóm có 10 cặp đổi nhãn, 5 cặp cùng dương và 5 cặp cùng loại trừ. Hai nhóm trọng tâm phải có cả câu ngắn và câu đặt trong mệnh đề dài. |
| Đọc tự nhiên mới | 360 đoạn từ 120 nguồn, mỗi nguồn 3 đoạn liên tiếp               | Chia đều 40 nguồn văn xuôi, 40 nguồn phụ đề và 40 nguồn kỹ thuật. Giữ mọi đoạn trống, không chọn theo dự đoán hay tần suất cấu trúc.       |

Đây là mục tiêu lấy mẫu, chưa đảm bảo đủ lực thống kê. Chốt nguồn, quyền sử dụng, cách cắt, cụm và mã kiểm tra trước khi chạy. Tách tác giả, dự án, loạt phụ đề và họ câu khỏi dữ liệu đã xem. Kiểm tra gần trùng cả với câu thăm dò. Gộp cùng cụm nếu nguồn có liên hệ, báo số cụm độc lập thực tế. Nếu một nhóm trọng tâm có dưới 20 lần xuất hiện hoặc dưới 10 nguồn dương trong tập đọc, ghi thiếu bằng chứng cho nhóm đó. Không bổ sung có chọn lọc sau khi biết điểm.

- **Trước khi khóa đề.** Hoàn tất hoặc ghi rõ trạng thái rà 280 và 679 ghi chú cũ. Không dùng nhãn tranh chấp để định nghĩa luật. Hai người gán nhãn độc lập toàn bộ văn bản mới, kể cả văn bản trống. Ghi từ kích hoạt, nghĩa, mọi khoảng, ý bắt buộc, ý cần tránh và lý do loại. Chốt trước các [câu hỏi về ranh giới và công dụng](spec.md#20-open-questions). Phân xử bất đồng, giữ đề tách khỏi người viết luật.
- **Trước suy luận.** Khóa mã, mô hình, quy tắc chấm, ngưỡng, seed và dữ liệu bằng SHA-256. Mỗi phương pháp chỉ nhận ID và văn bản. Lưu dự đoán gốc trước khi mở đáp án. Chưa đủ điều kiện thì tiếp tục kiểm thử trên dữ liệu đã mở, giữ nguyên đề xác nhận.
- **Sau suy luận.** Gộp ghi chú trùng trong cùng văn cảnh, xáo thứ tự, ẩn tên phương pháp và dấu vết. Hai người rà nghĩa độc lập, ghi lý do và phân xử. Kiểm tra riêng câu trống và bỏ sót. Báo mức đồng thuận trước phân xử. Thiếu phiếu hoặc còn tranh chấp chỉ công bố điểm sơ bộ, chưa chọn phương pháp.

## 5. Phép đo và quyết định

Giữ [ngưỡng đã dùng](grammar-poc-v3.md#5-cách-chấm-và-quyết-định). Mở rộng [bộ chấm](../../../packages/grammar/experiments/contextual/evaluation/README.md) cho sáu phương pháp và số nguồn mới. Chấm một–một theo ID, mọi khoảng và nghĩa trước giới hạn UI. Khớp vị trí nhưng sai nghĩa tính cả báo nhầm và bỏ sót. Ghi riêng lỗi đảo nghĩa, từ chối, kết quả trống, lỗi mô hình và trường hợp không có mẫu số.

**Kết luận riêng về hai giả thuyết.** Trên tập đọc đã rà, đối chiếu từng phương pháp mới với phương pháp theo ngữ cảnh cùng hàng. Với `purpose`, đo chênh lệch recall đúng cả vùng tô và nghĩa. Với `present-perfect`, đo chênh lệch precision sau rà nghĩa, kèm số câu kể bị giải thích thành câu hỏi. Chỉ ghi nhận tiến bộ cho nhóm khi khoảng tin cậy 95% của chỉ số tương ứng nằm trên 0, chỉ số còn lại không giảm quá 2 điểm và đủ nguồn dương. Nếu chỉ một nhóm tiến bộ, báo riêng kết quả và tiếp tục áp dụng các ngưỡng toàn bộ dưới đây.

1. **Đủ điều kiện.** Precision ≥ 95%, recall ≥ 70% trên từng tập mới sau rà nghĩa, recall không thấp hơn `pattern` quá 2 điểm phần trăm. Mỗi nhóm đúng ít nhất 14/20 ca dương, không báo nhầm nhãn đích ở 20 ca loại trừ và không đảo nghĩa. Chấm đủ 12 nhóm.
2. **Lợi ích thực tế.** Với từng đối chứng cùng hàng, trên đoạn tự nhiên cần tăng ít nhất 2 điểm precision hoặc 5 điểm recall, khoảng tin cậy 95% của mức tăng nằm trên 0. Chỉ số còn lại giảm tối đa 2 điểm trên mỗi tập. Báo cả mức thay đổi ở từng nhóm trọng tâm và số vị trí đúng bị mất. Không ghép phương pháp theo nhóm sau khi xem điểm.
3. **Chi phí cú pháp.** Ưu tiên xét `clause` trước. Để đề xuất `clause-syntax`, yêu cầu thêm lợi ích theo cùng quy tắc so với `clause`. Nếu `clause` không đạt, đối chiếu thêm trực tiếp với `pattern`. Chưa đủ bằng chứng thì giữ thử nghiệm cục bộ. Chưa có ngân sách vận hành nên chưa đề xuất tích hợp.
4. **Bằng chứng về cơ chế.** Báo riêng lỗi không có ứng viên, sai vai trò, bỏ qua, sai biên và sai lời giải thích. Đối chiếu sửa đúng và làm sai trên phần giao cùng vị trí, kèm số ghi chú biến mất. Chỉ kết luận nghĩa tốt hơn nếu cận dưới 95% của tỷ lệ sửa đúng trừ tỷ lệ làm sai lớn hơn 0. Phân tích cả từng cặp, từng loại nguồn và ca âm. Dùng 10.000 lượt lấy mẫu lại cùng seed `20270102` cho mọi phương pháp, theo họ câu trong nhóm và nguyên nguồn trong loại văn bản. Báo số lượt có mẫu số hợp lệ.

## 6. Trình tự và bằng chứng hoàn thành

| Mốc                         | Đầu ra cần kiểm tra                                                                                                                                                                                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0 · Quy ước                | Biên bản rà nhãn cũ, quy ước bổ ngữ và câu mơ hồ, ví dụ được và bị loại. Tái hiện dự đoán của đối chứng.                                                                                                                                                               |
| P1 · Bộ chấm                | Kiểm thử ghép trùng, sai nghĩa dù đúng vị trí, thiếu phiếu, lỗi mô hình, so sánh theo cụm và chặn quyết định khi thiếu dữ liệu.                                                                                                                                        |
| P2 · Hai phương pháp        | Dấu vết từng bước, kiểm thử tắt tín hiệu, so sánh từng thay đổi trên tập đã mở. Ghi nhận đầy đủ hồi quy.                                                                                                                                                               |
| P3 · Xác nhận               | Danh mục nguồn độc lập, mã kiểm tra và đáp án đã phân xử. Một lượt chạy trên đề mới, phiếu ẩn tên, điểm trước và sau rà nghĩa, khoảng tin cậy.                                                                                                                         |
| P4 · Chi phí và trải nghiệm | Lặp [phép đo chi phí](grammar-poc-v2.md#4-đo-lợi-ích-và-chi-phí) gồm p50/p95, CPU, RSS, kích thước dữ liệu, truyền Python và ghi dấu vết. Phát lại từng phương pháp trên cùng thẻ, kiểm tra chuột, bàn phím, vùng tô, trạng thái trống và giữ nguồn ở 320 và 1.280 px. |

Cập nhật [bằng chứng kiểm thử](../../operations/traceability.md#offline-passage-card-grammar-experiment) khi triển khai. Chạy [kiểm tra workspace](../../operations/runbook.md#workspace-verification) và kiểm thử với mô hình thật. Dừng bằng cách dùng lại các lệnh đối chứng đã có. Bất kỳ thay đổi nào sau khi mở đề đều cần lượt xác nhận độc lập mới.
