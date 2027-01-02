---
id: PLAN-002-V3
title: Thử nghiệm chọn nghĩa và giải thích ngữ pháp theo ngữ cảnh trên Passage Card
type: feature-plan
status: draft
owner: backend
version: 1.0.2
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: proposed
depends_on:
  - FEAT-002
  - PLAN-002-V2
related_docs:
  - PLAN-002
  - ADR-001
  - ADR-007
  - DOC-TRACE-001
---

# POC chọn nghĩa theo ngữ cảnh trên Passage Card · Đợt 3

**Quyết định cần đưa ra.** Khi tách bước nhận diện cấu trúc khỏi bước chọn nghĩa, người học có nhận được nhiều ghi chú đúng ngữ cảnh hơn không? Trên cùng kiến trúc mới, lợi ích tăng thêm của spaCy có đủ để cân nhắc chi phí vận hành?

Giữ [12 cấu trúc tiếng Anh](plan.md), lời giải thích tiếng Việt và phạm vi thử nghiệm cục bộ của [AC-002-30](spec.md#offline-grammar-experiment) cho [REQ-007 và REQ-020](../../product/requirements.md). Chưa mở rộng số cấu trúc hoặc tích hợp vào sản phẩm.

**Tiến độ.** Đã có [mã thử cục bộ](../../../packages/grammar/experiments/contextual/README.md) và [điểm tự động thăm dò](grammar-v3-evaluation.md). Còn thiếu thẩm định v2, gán nhãn độc lập và rà nghĩa v3. Lượt thăm dò chưa thay thế lượt xác nhận P3.

## 1. Điều v2 cho thấy

**Đã quan sát trước khi rà nghĩa.** Trong [đánh giá v2](grammar-v2-evaluation.md), C đạt precision 91,7% trên 480 câu và 84,8% trên 60 đoạn. Khi đối chiếu các dự đoán đã lưu theo ID văn bản, ID cấu trúc và mọi vùng tô, cả ba phương án cùng mắc 14/20 lỗi báo nhầm của C trên tập câu và 4/5 trên tập đoạn. Cả ba cùng bỏ sót 19/20 và 7/7 trường hợp C bỏ sót. Chỉ 2 lỗi ở tập câu và 1 lỗi ở tập đoạn của C có cùng cấu trúc và vùng tô giao với đáp án nhưng sai ranh giới.

**Khoảng trống trong phép đo.** Với `q02-20`, “How far have the runners travelled?”, C tô đúng `have … travelled`. [Mẫu câu hỏi](../../../packages/grammar/locales/vi/perfect.json) lại diễn giải thành hỏi sự việc đã xảy ra hay chưa. [Bộ chấm](../../../packages/grammar/scripts/score.ts) chỉ phát hiện lỗi này sau khi người đọc bác ghi chú. Hai lượt rà độc lập cho 280 ghi chú v2 vẫn đang chờ.

**Giả thuyết.** Các phương án cùng kế thừa quyết định từ [luật v1](../../../packages/grammar/src/rules.ts). Cách [bổ sung tín hiệu ở v2](../../../packages/grammar/experiments/pattern/signals.ts) có thể giữ một kết luận cũ dù có dấu hiệu trái ngược. Cần kiểm tra riêng việc tìm ứng viên, chọn cách hiểu, xác định vùng tô và viết lời giải thích.

## 2. Hai phương pháp mới và hai đối chứng

| Kiến trúc         | Chỉ dùng TypeScript                                   | Thêm từ loại và quan hệ phụ thuộc của spaCy                                  |
| ----------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| Đối chứng đã khóa | A · [pattern](../../../packages/grammar/src/index.ts) | C · [pattern-syntax](../../../packages/grammar/experiments/pattern/infer.ts) |
| Theo ngữ cảnh     | R · `contextual`                                      | S · `contextual-syntax`                                                      |

- **R so với A, S so với C** đo thay đổi toàn bộ quy trình khi giữ cùng loại đầu vào ngôn ngữ. Trên tập phát triển, lần lượt bật phần chọn nghĩa, dựng vùng tô và sinh lời giải thích để xác định phần nào sửa lỗi hoặc gây lỗi mới.
- **S so với R** đo riêng giá trị của spaCy. R và S dùng chung bộ tách từ, cách tạo ứng viên, từ điển, luật quyết định, mẫu tiếng Việt và thứ tự kết quả. S chỉ bổ sung bằng chứng từ mô hình và [cấu hình đã ghim](../../../packages/grammar/experiments/pattern/README.md). Khi tắt tín hiệu này, S phải trả đúng từng trường của R trên toàn bộ tập hồi quy. R chạy được khi không có Python.
- Giữ nguyên [mã kiểm tra v2](../../../packages/grammar/experiments/pattern/frozen.sha256). Chạy lại cả bốn trên cùng đầu vào mới. B của v2 chỉ dùng khi điều tra ảnh hưởng của từ loại trên dữ liệu đã thấy. Nếu S mất nhãn, lệch token hoặc hết thời gian, dùng R cho câu đó, ghi nguyên nhân và giữ câu trong mẫu số. Báo riêng số lần C quay về A.

## 3. Quy trình đề xuất

Đặt mã thử trong `packages/grammar/experiments/contextual/`. Dùng JSON có phiên bản riêng cho dữ liệu từ và mẫu giải thích. Kết quả hiển thị giữ [định dạng Note và quy ước UTF-16](../../../packages/grammar/README.md#dữ-liệu-và-vị-trí) trên văn bản NFC đã cắt khoảng trắng, tối đa 2.000 đơn vị. Dữ liệu giúp điều tra quyết định chỉ nằm trong kết quả thử nghiệm cục bộ.

| Bước            | Việc cần làm                                                                                                                    | Dấu vết cần giữ cho mỗi lần xuất hiện                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1. Tìm ứng viên | Xác định từ kích hoạt và các cách hiểu khả dĩ, kể cả khi động từ chưa có trong danh sách.                                       | Vị trí kích hoạt, cách hiểu có thể có và lý do tạo ứng viên       |
| 2. Đọc ngữ cảnh | Tìm mệnh đề chính, chủ ngữ, tân ngữ, chuỗi trợ động từ, từ hỏi và phạm vi phủ định. Xét cả từ ngoài vùng sẽ tô.                 | Dấu hiệu ủng hộ và bác bỏ từng cách hiểu, nguồn của từng dấu hiệu |
| 3. Chọn nghĩa   | Đòi đủ bằng chứng cho nghĩa cần dạy. Khi còn hai cách đọc hợp lý dẫn đến lời giải thích khác nhau, bỏ qua nghĩa chưa chắc chắn. | Nghĩa được chọn, nghĩa bị loại hoặc lý do chưa kết luận           |
| 4. Dựng vùng tô | Tính lại khoảng theo cấu trúc đã chọn, gồm đảo ngữ, tiểu từ và tân ngữ liệt kê.                                                 | Các khoảng và căn cứ chọn điểm đầu, cuối                          |
| 5. Viết ghi chú | Chọn mẫu theo nghĩa, loại câu hỏi và phủ định. Kiểm tra lời giải thích có thực sự áp dụng cho câu đang đọc.                     | Mã mẫu, biến đã điền và nội dung người học nhận được              |

Ví dụ với `q02-20`, ghi chú mong đợi là “Câu dùng thì hiện tại hoàn thành để hỏi đến lúc này các vận động viên đã chạy được bao xa.” Phần tô vẫn là `have … travelled`. Nếu chỉ biết thì, chỉ giải thích điều có căn cứ về thì. Một câu chung chung lặp lại tên cấu trúc sẽ bị bác khi thiếu ý bắt buộc đã ghi trong đáp án.

### Các ca phải phân biệt khi phát triển

| Nhóm                   | Thử thay đổi                                                                                      | Điều cần giữ hoặc thay đổi                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Phủ định và mức độ     | `too busy to help`, `not too busy to help`, `only too glad to help`                               | Xét phạm vi của `not` và nghĩa của cả cụm. Không diễn giải sự sẵn lòng thành không thể giúp.                         |
| Câu hỏi và thời        | `Have they travelled?` và `How far have they travelled?`, `cannot have been` và `can’t have been` | Phân biệt hỏi có/không với hỏi khoảng cách. Hai cách viết phủ định cùng giữ vai trò của động từ khuyết thiếu.        |
| Mục đích               | `I walked to buy milk.` và `I walked him through how to buy milk.`                                | Câu đầu chỉ mục đích. Câu sau nói về cách làm. Kiểm tra cả bổ ngữ của động từ và mệnh đề quan hệ.                    |
| Thói quen và công dụng | `used to swim`, `didn’t use to swim`, `is used to swimming`, `is used to cut`                     | Giữ phủ định, phân biệt thói quen, sự quen thuộc và công dụng. Xét vị ngữ chính khác và tân ngữ đã có trong câu hỏi. |
| Phân từ và tính từ     | `have tiled roofs`, `have tiled the roofs`, `would be delighted`                                  | Đối chiếu cách đọc sở hữu, hoàn thành, bị động và trạng thái. Kiểm tra cả khi mô hình gắn nhãn sai.                  |
| Ranh giới và phụ đề    | `keep the goats out`, tân ngữ liệt kê, mệnh đề `as` có hoặc thiếu dấu phẩy                        | Giữ cùng nghĩa khi thay dấu câu vô hại. Rà riêng trường hợp thiếu dấu câu làm phát sinh cách hiểu khác.              |

Các ví dụ trên thuộc tập phát triển. Mỗi quy tắc cần có cặp câu bác bỏ cách hiểu sai và cặp bảo toàn cách hiểu đúng với từ vựng khác. Không ghi cứng ID, câu mẫu hoặc danh sách ngoại lệ rút ra từ đề mới.

## 4. Dữ liệu và rà nghĩa

| Tập                   | Quy mô đề xuất                                          | Cách dùng                                                                                                                                                 |
| --------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phát triển và hồi quy | 430 ca v1, 540 văn bản v2 và các câu thăm dò đã xem     | Tái hiện lỗi, thử từng bước, kiểm tra hồi quy. Tách khỏi điểm quyết định.                                                                                 |
| Câu mới theo cặp      | 480 câu, 40 câu mỗi cấu trúc                            | Mỗi nhóm có 10 cặp đổi nghĩa gồm một ca dương và một ca loại trừ, 5 cặp giữ nhãn dương và 5 cặp giữ nhãn loại trừ. Tổng 20 dương và 20 loại trừ mỗi nhóm. |
| Đọc tự nhiên mới      | 180 đoạn, 60 đoạn mỗi loại văn xuôi, phụ đề và kỹ thuật | Mỗi loại lấy 3 đoạn liên tiếp từ mỗi nguồn trong 20 nguồn độc lập. Giữ đoạn không có cấu trúc, không chọn theo dự đoán hoặc tần suất nhãn.                |

Trong các cặp cùng nhãn dương, kiểm tra cả trường hợp lời giải thích phải thay đổi dù nhãn giữ nguyên, như câu hỏi về khoảng cách so với câu hỏi có/không. Ghi trước điều gì phải giữ và điều gì phải đổi ở từng cặp.

V2 chỉ có 35 lần xuất hiện trong 60 đoạn, thuộc 6/12 nhóm. Tăng số nguồn để giảm phụ thuộc vào một vài mẫu lặp. Quy mô trên là đề xuất lấy mẫu, chưa bảo đảm đủ bằng chứng cho từng nhóm. Báo rõ nhóm vắng mặt. Nếu thiếu nguồn hoặc khoảng ước lượng còn quá rộng, ghi nhận chưa đủ bằng chứng và thiết kế lượt xác nhận riêng.

1. **Rà dữ liệu cũ.** Hoàn tất [rà nghĩa v2](../../../packages/grammar/experiments/pattern/evaluation/README.md) và phân xử các ca mơ hồ trước khi dùng chúng để sửa luật. Rà riêng cả ca bỏ sót và văn bản trống vì phiếu dự đoán không chứa chúng. Giữ nguyên điểm và đáp án gốc, ghi phiên bản mới cùng lý do nếu phát hiện nhãn sai. Có thể chuẩn bị công cụ, kiểm thử và nguồn độc lập trong lúc chờ.
2. **Tách đề mới.** Người soạn đề làm việc độc lập với người viết luật. Tách theo nguồn, tác giả, chuỗi phụ đề và họ câu. Kiểm tra trùng và gần trùng với toàn bộ dữ liệu đã xem. Ghi quyền sử dụng, cách lấy mẫu và mã kiểm tra. Loại lịch sử cá nhân. Hai người đọc gán nhãn độc lập cả văn bản, kể cả những cấu trúc ngoài nhãn đích, rồi phân xử trước khi khóa đề.
3. **Khóa đáp án.** Mỗi đáp án ghi ID, các khoảng, cách dùng, ý tiếng Việt bắt buộc, cách hiểu cần tránh và lý do nếu phải bỏ qua. Chốt trước cách xử lý tiểu từ, bổ ngữ, phủ định và câu mơ hồ. Giữ kín văn bản và đáp án tới khi khóa mã, dữ liệu, mô hình, thước đo và ngưỡng. Chỉ truyền ID và văn bản cho bộ nhận diện. Lưu dự đoán thô rồi mới mở đáp án.
4. **Rà nghĩa sau khi chạy.** Trộn đầu ra, ẩn tên phương án và mọi dấu vết nội bộ. Gộp các ghi chú giống hệt trong cùng ngữ cảnh. Hai người đọc độc lập đánh giá đúng nghĩa, sai nghĩa hoặc đảo nghĩa, ghi lý do và phân xử bất đồng. Báo số mục chưa chấm và mức đồng thuận ban đầu. Chưa đủ hai lượt đọc hoặc chưa phân xử xong thì chỉ công bố kết quả tạm thời.

## 5. Cách chấm và quyết định

- **Điểm chính sau rà nghĩa.** Dùng [cách ghép một–một](../../../packages/grammar/scripts/score.ts) trước khi giao diện giới hạn số dòng. Chỉ tính đúng nếu trùng ID, mọi khoảng và nghĩa. Khớp vị trí nhưng sai nghĩa tính một báo nhầm và một bỏ sót. Bỏ qua ca có đáp án vẫn tính bỏ sót. Không có dự đoán thì precision chưa xác định.
- **Lời giải thích có tốt hơn không?** Với R/A và S/C, lấy các lần cả hai cùng khớp ID và vị trí của một đáp án. Đếm chuyển đổi sai thành đúng, đúng thành sai và số lần không đổi sau rà nghĩa. Báo riêng số ghi chú sai biến mất vì bị ẩn và số ghi chú đúng bị mất. Chỉ kết luận lời giải thích tốt hơn trên phần giao khi tỷ lệ sửa đúng trừ tỷ lệ làm sai có khoảng tin cậy 95% nằm trên 0. Luôn ghi mẫu số và đối chiếu với recall trên toàn tập.
- **Kiểm tra nguyên nhân.** Báo riêng lỗi không tạo được ứng viên, chọn nhầm nghĩa, sai ranh giới và sai lời giải thích dù khớp vị trí. Đếm lỗi đảo nghĩa trên tất cả ghi chú. Ghi số ghi chú đúng được thêm và bị mất, số lần chủ động bỏ qua, số văn bản trống, lỗi mô hình và thời gian chờ. Một cặp chỉ đạt khi cả hai câu có kết quả đúng và quan hệ đổi nghĩa hoặc giữ nghĩa đúng như dự kiến.
- **Độ bất định.** Báo riêng từng tập, từng nhóm và từng loại văn bản. Tính khoảng tin cậy 95% cho chênh lệch về nghĩa, precision và recall theo cặp bằng 10.000 lượt lấy mẫu lại, seed `20270102`. Trong từng nhóm cấu trúc, rút lại nguyên họ câu, giữ các cặp cùng nhau. Trong từng loại văn bản, rút lại nguyên nguồn. Dùng chung lượt rút cho bốn phương án. Báo số lượt có mẫu số hợp lệ.
- **Chi phí.** Lặp lại [phép đo v2](grammar-poc-v2.md#4-đo-lợi-ích-và-chi-phí) trên cùng máy, tính cả trao đổi với Python. Báo p50/p95 khởi động và sau làm nóng, CPU, RSS từng tiến trình, dung lượng dữ liệu và mô hình. Đo riêng chi phí ghi dấu vết. Khi chưa có ngân sách triển khai, chỉ kết luận về chi phí đã đo.

Giữ [ngưỡng v2](grammar-poc-v2.md#5-quy-tắc-chọn-phương-án) cho hai tập mới sau rà nghĩa. Chốt quy tắc sau trước khi mở đề.

1. R hoặc S phải có precision ≥ 95% và recall ≥ 70% trên **từng tập**, recall giảm tối đa 2 điểm phần trăm so với A trên mỗi tập. Mỗi nhóm cần đúng ít nhất 14/20 ca dương và không báo nhầm nhãn đích ở 20 ca loại trừ. Nhóm còn lỗi đảo nghĩa chưa đủ điều kiện. Giữ toàn bộ 12 nhóm khi tính điểm.
2. Khi so phương án phức tạp hơn với mốc đơn giản, trên đoạn tự nhiên cần tăng ít nhất 2 điểm phần trăm precision hoặc 5 điểm phần trăm recall. Khoảng tin cậy của mức tăng phải nằm trên 0. Chỉ số còn lại giảm tối đa 2 điểm phần trăm trên từng tập. Không phát sinh lỗi đảo nghĩa mới.
3. Xét R so với A trước. Chỉ đề xuất dùng spaCy nếu S đủ điều kiện và chứng minh được lợi ích tăng thêm so với R. Nếu R không đạt, vẫn đối chiếu S trực tiếp với A theo cùng ngưỡng. Báo riêng S so với C để kiểm tra hiệu quả thay đổi cách chọn nghĩa khi đã có spaCy. Nếu lợi ích chưa rõ, giữ phương án đơn giản nhất đủ điều kiện hoặc giữ `pattern` ở mức thử nghiệm nếu chưa có phương án đạt. Không ghép kết quả tốt nhất từng nhóm sau khi xem điểm.

## 6. Các mốc thực hiện

| Mốc | Công việc                                                   | Bằng chứng để đi tiếp                                                                                                                               |
| --- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0  | Tái lập đối chứng, rà v2, chốt quy ước và chuẩn bị nguồn    | Khớp mã kiểm tra, bảng phân xử, ví dụ dương và loại trừ cho từng quy ước                                                                            |
| P1  | Viết bộ chấm cho bốn phương án và các ca theo cặp           | Kiểm thử ghép trùng, bỏ qua, sai nghĩa dù đúng vị trí, phiếu thiếu, lỗi mô hình và lấy mẫu theo cụm                                                 |
| P2  | Xây R, sau đó cấp thêm tín hiệu cho S                       | Có dấu vết từng bước, kiểm thử tắt spaCy khôi phục R, bảng hồi quy và chi phí trên dữ liệu đã thấy                                                  |
| P3  | Khóa bốn phương án và hai tập mới, chạy một lượt chính thức | Danh mục phiên bản, dự đoán gốc, phiếu ẩn tên, phân xử, điểm trước và sau rà nghĩa, chênh lệch và chi phí                                           |
| P4  | Phát lại trên cùng Passage Card, viết báo cáo quyết định    | Chuyển phương án và tab vẫn giữ văn bản. Kiểm tra chuột, bàn phím, vùng tô rời, Unicode và thẻ trống ở 320 và 1.280 px. Nêu rõ điều kiện còn thiếu. |

Khi triển khai, mở rộng [kiểm thử ngữ pháp](../../../packages/grammar/tests/), [kiểm thử trình duyệt](../../../packages/grammar/scripts/browser.ts) và cập nhật [bằng chứng](../../operations/traceability.md#offline-passage-card-grammar-experiment). Chạy [kiểm tra workspace](../../operations/runbook.md#workspace-verification) cùng kiểm thử mô hình thật. Giữ nguyên Web, Extension, SQLite, [hợp đồng](../../contracts/README.md) và phụ thuộc khi phát hành. Không gửi văn bản ra ngoài. Dừng thử nghiệm bằng cách quay lại `grammar:preview` hoặc nhóm lệnh `grammar:pattern:*`.
