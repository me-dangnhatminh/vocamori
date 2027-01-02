---
id: PLAN-002-SELECTIVE-COMPETITION
title: POC phân xử có chọn lọc trong nhận diện ngữ pháp
type: feature-plan
status: draft
owner: backend
version: 1.0.0
last_reviewed: 2027-01-02
implementation_state: planned
evidence_level: proposed
depends_on:
  - FEAT-002
  - PLAN-002-CLAUSE-COMPETITION
  - DOC-GRAMMAR-EVAL-006
related_docs:
  - PLAN-002-CLAUSE
  - DOC-TRACE-001
  - ADR-001
  - ADR-011
---

# POC Selective Competition — Phân xử có chọn lọc

> Khi triển khai, dùng `superpowers:subagent-driven-development` hoặc `superpowers:executing-plans` theo từng việc. Đánh dấu các bước đã kiểm chứng.

**Mục tiêu.** Kiểm tra xem có thể giữ thêm ghi chú đúng trên đoạn tự nhiên mà vẫn loại được các cách hiểu sai trên cặp câu hay không. Đo riêng tác dụng của việc kiểm tra vai trò từ, chọn lúc gọi Competition và giữ lại kết quả Clause khi thiếu bằng chứng.

**Kiến trúc.** Dictionary cung cấp các từ loại có thể có. Morphology khôi phục dạng từ và gộp bằng chứng theo token. Clause phân tích vai trò và đề xuất ghi chú. Competition chỉ can thiệp tại vị trí có dấu hiệu mơ hồ hoặc nguy cơ bỏ sót. Quyết định theo từng lần xuất hiện, kể cả khi Clause chưa tạo ghi chú.

**Công nghệ và phạm vi.** TypeScript, Bun, Node cho bước xuất chỉ mục. Chạy ngoại tuyến trong `packages/grammar/experiments/selective-competition/`. Áp dụng [FEAT-002, AC-002-30](../../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#offline-grammar-experiment) cho [REQ-007 và REQ-020](../../product/requirements.md). Đây là kế hoạch thử nghiệm trên dữ liệu phát triển. Chưa chọn engine cho ứng dụng.

## Căn cứ và giới hạn

[DM+ đã dùng cả bốn thành phần](../../../packages/grammar/experiments/dictionary/infer.ts). Trong [engine hiện tại](../../../packages/grammar/experiments/clause-competition/engine/index.ts), nếu luật trả danh sách rỗng thì ghi chú Clause được giữ. Nếu luật sinh các cách hiểu nhưng [bộ phân xử](../../../packages/grammar/experiments/clause-competition/engine/resolve.ts) chưa chọn được, ghi chú cũ tại vị trí đó có thể bị loại. Một kết luận chắc chắn rằng cấu trúc không phù hợp cũng cho đầu ra trống. Hai tình huống cần được đếm riêng.

[Trên 180 đoạn đã mở](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-dictionary-evaluation.md#tám-cấu-hình-chính), Clause với Morphology (M) khớp 94/115 vị trí. Thêm chỉ mục từ điển (M+) khớp 93. Bật thêm Competition (DM+) khớp 92. Số báo nhầm tương ứng là 3, 5 và 3. Trên 480 câu, DM+ khớp 219 vị trí và báo nhầm 7 lần, M khớp 203 và báo nhầm 12 lần. Cần giữ cả hai tập trong quyết định.

Đối chiếu `trace-DM+.json.gz` và `predictions.json` theo [mã kiểm tra](../../../packages/grammar/experiments/dictionary/development.sha256) với [nhãn tạm](../../../packages/grammar/experiments/contextual/corpus/dataset.sha256) cho thấy trong 115 lần DM+ phân xử trên đoạn, 59 lần tạo ghi chú, 30 lần chọn cách hiểu ngoài phạm vi và 26 lần thiếu bằng chứng. Số lần phân xử và số nhãn chuẩn tình cờ bằng nhau.

| Trong 26 lần thiếu bằng chứng      | Số lần | M+ có ghi chú khớp ID và vùng tô | Cả hai bỏ sót theo nhãn tạm |
| ---------------------------------- | -----: | -------------------------------: | --------------------------: |
| `but` chỉ tương phản               |      3 |                                3 |                           0 |
| `as` chỉ thời gian hoặc nghĩa khác |     23 |                                0 |                           4 |

Với đầu ra cũ, chỉ giữ lại M+ trong nhóm này có thể lấy lại **tối đa 3/115 vị trí**, tương đương 2,61 điểm phần trăm recall. Bốn ca `as` cần thêm căn cứ nhận diện. Đợt này theo dõi riêng các ca đó, chưa mở rộng luật tạo ứng viên. Đây là giới hạn của một thao tác trên tập đã xem, chưa đánh giá nghĩa. Cấm đưa ID, câu, nguồn hoặc các con số trên vào luật.

## Ràng buộc chung

- Giữ 12 cấu trúc, chuẩn hóa trim và NFC, giới hạn 2.000 đơn vị UTF-16, vùng tô nửa kín trên văn bản đã chuẩn hóa. Suy luận chỉ nhận `id` và `text` qua [passage.ts](../../../packages/grammar/experiments/shared/passage.ts). ID chỉ dùng ghép kết quả.
- Dùng [chỉ mục Anh–Việt v2.0.0](../../../packages/grammar/experiments/dictionary/README.md) đã xác minh, cùng bảng hình thái và [ánh xạ VB/JJ/NN](../../../packages/grammar/experiments/dictionary/lookup.ts). Không thêm từ, đổi nhãn, mở rộng `forms`, gọi mạng, đọc SQLite lúc suy luận hoặc dùng spaCy làm tín hiệu mới.
- Giữ nguyên [bảy cấu trúc phân xử](../../../packages/grammar/experiments/clause-competition/methods.ts). `turn-change` giữ nguyên M+ khi có chỉ mục, M khi tắt. Bốn cấu trúc ngoài phạm vi giữ nguyên Clause. Báo cả lỗi ở những nhóm này dù POC không sửa chúng.
- Đối chứng tại `94db93d`. Không sửa bộ chấm, manifest, dữ liệu hay đầu ra lịch sử. Thêm mã cạnh thí nghiệm cũ, dùng lại các hàm hiện có. Không đổi public API, Web, Extension, luồng dịch hoặc điều kiện phát hành. Đầu ra cục bộ nằm dưới `.tmp/`.

## Thiết kế so sánh

Chốt trước **một ứng viên** là `selective+`. Dấu `+` chỉ việc bật chỉ mục Anh–Việt. Tên dưới đây là khóa của lần đo mới. Các mã lịch sử giữ nguyên.

| Cấu hình     | Quyết định tại vị trí đang xét                                                  | Câu hỏi khi so sánh                                        |
| ------------ | ------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| M, M+        | Clause và Morphology, lần lượt tắt và bật chỉ mục                               | Nếu bỏ Competition thì giữ được gì?                        |
| DM, DM+      | Competition hiện tại, lần lượt tắt và bật chỉ mục                               | Kết quả cũ có tái hiện được không?                         |
| `roles+`     | DM+ với kiểm tra vai trò từ trước khi nhận tín hiệu bổ sung                     | Kiểm tra vai trò có giảm lỗi từ đa loại so với DM+?        |
| `route+`     | Như `roles+`, chỉ gọi Competition khi cần, chưa phục hồi ghi chú khi nó từ chối | Chọn vị trí có làm mất các ca Competition từng sửa đúng?   |
| `selective+` | Như `route+`, thêm điều kiện giữ ghi chú khi thiếu bằng chứng                   | Giữ lại được bao nhiêu ghi chú đúng và thêm bao nhiêu lỗi? |
| `selective`  | Cùng chính sách với `selective+`, tắt chỉ mục, giữ Morphology                   | Chỉ mục còn đóng góp gì dưới chính sách mới?               |

**Phép so chính** là `selective+` với DM+ trên đoạn tự nhiên. Dùng M làm mốc thực tế vì đang khớp nhiều vị trí nhất trên đoạn trong bốn đối chứng. Các so sánh liền kề giải thích đóng góp theo thứ tự trên. Báo riêng tương tác với dictionary bằng chênh lệch `(selective+ − selective) − (DM+ − DM)` trên cùng lần lấy mẫu. Không ghép cấu hình tốt nhất của từng nhóm sau khi xem điểm.

## Chính sách cần thử

### 1. Kiểm tra vai trò từ

Giữ danh sách bằng chứng gốc và nguồn từng nhãn. Chỉ lọc phần do dictionary bổ sung. Chạy bộ lọc trước khi thu hẹp nhiều nhãn thành một cho Clause. Competition nhận toàn bộ nhãn còn hợp lệ. Hai bên dùng cùng quyết định lọc.

- Ở vị trí vị ngữ, kiểm tra chủ ngữ và ranh giới cụm. Một từ đang mở cụm danh từ với vai trò từ hạn định không được dùng làm động từ chỉ nhờ mục từ `VB`.
- Sau `to`, phân biệt bổ ngữ nguyên mẫu và giới từ dẫn cụm danh từ bằng động từ chi phối, trợ động từ và cấu trúc bổ ngữ. Tách hành động quen làm, trạng thái quen với việc gì và công dụng bị động.
- Sau `been`, xét tân ngữ, từ bổ nghĩa mức độ và loại chủ ngữ. Khi có nhiều khả năng, giữ dấu hiệu mơ hồ. Một nhãn `JJ` hoặc `NN` riêng lẻ không đủ để bác cách đọc tiếp diễn.
- Khi thiếu bằng chứng vai trò, không tự cấp nhãn chắc chắn. Chỉ loại nhãn có quan hệ cấu trúc bác bỏ, giữ các khả năng còn lại theo thứ tự gốc. Đo riêng lỗi do Clause thu hẹp nhiều nhãn và lỗi do Competition chọn nghĩa. Giữ nguyên thuật toán phân tích của từng đối chứng.

### 2. Khi nào gọi Competition

Áp dụng bước này cho `route+`, `selective+` và `selective`. Riêng `roles+` giữ phạm vi gọi như DM+. Duyệt [mọi vị trí kích hoạt](../../../packages/grammar/experiments/clause-competition/engine/candidates.ts), trước khi gọi luật phân xử. Dùng cùng cách neo theo câu, họ cấu trúc và khoảng của token kích hoạt như DM, kể cả `be used to` đảo ngữ. Không ghép chỉ theo chuỗi hay theo vùng tô đầu tiên.

| Điều kiện xét theo thứ tự                                                                                       | Hành động                                          |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Ngoài bảy cấu trúc                                                                                              | Giữ kết quả theo phạm vi đã khóa                   |
| Có dấu hiệu kích hoạt nhưng thiếu ghi chú, có nhiều ghi chú cùng vị trí hoặc thiếu căn cứ xác định vai trò      | Gọi Competition để còn cơ hội bổ sung hoặc từ chối |
| Có nhiều vai trò hợp lý, bằng chứng phủ định, bất đồng giữa dạng từ và vai trò, hoặc quan hệ vượt ranh giới câu | Gọi Competition                                    |
| Đúng một ghi chú, có căn cứ cấu trúc độc lập và không có dấu hiệu trên                                          | Giữ nguyên ghi chú, bỏ qua Competition             |

Căn cứ độc lập phải chỉ ra token và quan hệ. Ví dụ, một chủ ngữ cùng trợ động từ hoàn thành chi phối phân từ, hoặc động từ chi phối và bổ ngữ phù hợp sau `used to`. Với `the way`, kiểm tra khoảng trống tân ngữ chỉ đường đi. Với `as`, kiểm tra hai vị ngữ và khả năng so sánh, vai trò, nguyên nhân hoặc trích dẫn. Với `but`, kiểm tra hai thành phần được nối và cách đọc ngoại trừ hoặc giới hạn. Không xác nhận được quan hệ thì chuyển cho Competition. Không dùng kết quả phân xử để quyết định có gọi chính nó hay không.

### 3. Quyền thay đổi ghi chú

| Kết quả sau khi gọi                                    | Quyết định                                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Luật trả về danh sách rỗng                             | Giữ hành vi cũ, ghi riêng `no-rule`                                                              |
| Một cách đọc thắng, có cấu trúc và vùng tô hợp lệ      | Thêm hoặc thay đúng lần xuất hiện đó                                                             |
| Một cách đọc thắng có `conceptId: null`                | Loại ghi chú tại vị trí đó, không phục hồi                                                       |
| Không có cách đọc thắng và có xung đột hoặc phản chứng | Không phát ghi chú tại vị trí đó                                                                 |
| Thiếu bằng chứng, không có phản chứng                  | Chỉ `selective` và `selective+` được xét giữ lại theo điều kiện dưới đây                         |
| Trùng tên cách đọc, lệch token hoặc dựng vùng tô lỗi   | Ghi lỗi kỹ thuật, không tính là thiếu bằng chứng. Dừng xác nhận kết quả của lượt chạy nếu có lỗi |

**Điều kiện giữ lại.** Áp dụng riêng cho kết quả `insufficient grammatical evidence`. Phải có đúng một ghi chú Clause sau bước kiểm tra vai trò, khớp vị trí, có vùng tô hợp lệ, được một quan hệ cấu trúc độc lập hỗ trợ và không có cách hiểu khác được hỗ trợ ngang mức. Nếu còn mơ hồ thì bỏ qua. Dữ liệu từ loại, hậu tố, sự trùng khớp M và M+ hoặc việc không tìm thấy phản chứng đều không đủ khi đứng riêng.

Với `but` đầu câu, chỉ dùng câu trước nằm trong cùng đoạn, kiểm tra vế độc lập ở cả hai phía với tín hiệu đúng của từng câu. Khi thiếu câu trước, ghi `missing-context` và không suy diễn vế bị cắt. Với `as` không có ghi chú gốc, chỉ Competition có thể tạo ghi chú mới. Nếu cả hai cùng thiếu căn cứ, ghi nhận bỏ sót sau khi chấm. Không bắt buộc lấy lại ba ca đã biết.

## Triển khai và kiểm chứng

Các đường dẫn mới bên dưới tính từ `packages/grammar/experiments/selective-competition/`. Lệnh chạy từ gốc repo. Viết kiểm thử trước mỗi phần, xác nhận thất bại vì thiếu hành vi tương ứng rồi triển khai và chạy lại. Mỗi việc là một mốc có thể rà riêng.

### Việc 1 · Tái hiện đối chứng và khóa dữ liệu

- [ ] Theo [hướng dẫn xuất và chạy dictionary](../../../packages/grammar/experiments/dictionary/README.md), tạo thư mục riêng `.tmp/grammar-selective/reference`. Kiểm tra `development.sha256` trên cả 13 tệp và [giao thức cũ](../../../packages/grammar/experiments/clause-competition/confirmation.ts). Nếu thiếu dữ liệu, chỉ chạy kiểm thử tổng hợp, báo rõ phần chưa tái hiện.
- [ ] Tạo `regression.test.ts` và `regression.ts`. Đọc dự đoán, dấu vết và ID bằng [cách kiểm tra đã có](../../../packages/grammar/experiments/dictionary/regression.ts). Kiểm thử đổi thứ tự, trùng ID, thiếu một cấu hình, sai SHA và nhãn lọt vào suy luận đều phải bị phát hiện.
- [ ] Tái tạo bảng 26 lần thiếu căn cứ từ `choices` có `reason` bằng `insufficient grammatical evidence`. So ID cấu trúc và **tất cả** các khoảng với nhãn tại cùng vị trí. Tách số lần không có luật, chọn nghĩa ngoài phạm vi, xung đột và lỗi dựng khoảng. Đối chiếu M, M+, DM và DM+ từng trường trên 1.630 mẫu có nhãn và 217 câu thăm dò.
- [ ] Tạo `probes.json` trước khi chạy ứng viên. Mỗi hàng có họ câu, hai văn bản, quan hệ cần kiểm tra và lý do. Chuẩn bị ít nhất bốn cặp khác từ vựng cho từng nhóm dưới đây, gồm ca từ điển giúp và ca gây nhiễu. Tách hẳn khỏi bộ tính điểm. Kiểm tra trùng sau chuẩn hóa với dữ liệu đã mở. Không dùng các cặp do người viết luật tự soạn làm bằng chứng xác nhận độc lập.
- [ ] Trước khi mở điểm, ghi SHA-256 của chính sách, mã suy luận, ca thăm dò, bộ chấm và kế hoạch vào `protocol.sha256` riêng cho lần thử. Mỗi lần thay chính sách sau khi xem điểm là một lần thử mới, lưu riêng kết quả.

### Việc 2 · Kiểm tra vai trò và chọn vị trí

- [ ] Viết `policy.test.ts` cho năm nhóm rủi ro. Kiểm tra cả tín hiệu đầu vào, đường đi và kết quả tại từng vị trí. Các ví dụ minh họa dưới đây là ca phát triển đã mở.

| Nhóm                           | Ví dụ đối chiếu                                                                   | Điều cần kiểm tra                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Bổ ngữ của `used to`           | “She used to paint.” / “The brush is used to paint.” / “Is she used to painting?” | Tách thói quen, công dụng và quen thuộc. Không phục hồi thói quen khi bị động đã được xác lập           |
| Từ nhiều loại sau `been`       | “She has been painting the door.” / “Her favourite activity has been painting.”   | Phân biệt hoạt động và danh ngữ. Đảo thứ tự nhãn đầu vào không đổi quyết định khi có căn cứ cấu trúc    |
| Nghĩa của `as`                 | “As she waited, he arrived.” / “She worked as a guide.”                           | Kiểm tra vị ngữ thật, không lấy từ hạn định làm vị ngữ. Ghi nhận trường hợp thiếu ứng viên gốc          |
| Liên kết của `but`             | “We tried. But we failed.” / “But we failed.” / “It was but a minute.”            | Có và thiếu câu trước, ngoại lệ giới hạn số lượng, không đọc xuyên hai đoạn                             |
| Vùng tô và cách hiểu lồng nhau | “The way we took was steep.” / “I like the way she sings.” và câu lặp sau emoji   | Giữ đúng đường đi hoặc cách thức, phân biệt hai lần xuất hiện, bảo toàn khoảng rời và ghi chú lồng nhau |

- [ ] Trong `policy.ts`, định nghĩa `type Mode = 'roles+' | 'route+' | 'selective+' | 'selective'`. Dùng lại [Passage](../../../packages/grammar/experiments/shared/passage.ts), [Cue, Evidence, Choice](../../../packages/grammar/experiments/clause-competition/engine/types.ts) và [Note](../../../packages/grammar/src/index.ts). Ghi bằng chứng bằng mã quan hệ kèm chỉ số câu và token. Không phân tích chuỗi lời giải thích tiếng Việt để quyết định.
- [ ] Cài `filterEvidence(p: Passage, sentence: number, prior: Evidence[][], extra: Evidence[][]): Evidence[][]` và `route(p: Passage, cue: Cue, notes: Note[], evidence: Evidence[][][]): 'keep' | 'resolve'`. `notes` chỉ chứa ghi chú đã ghép với đúng vị trí. Kiểm thử không sửa mảng gốc, không loại nguồn Morphology và không phụ thuộc ID.
- [ ] Chạy `bun test packages/grammar/experiments/selective-competition/policy.test.ts`. Mọi ca trên phải đúng ở tầng quyết định, kể cả khi hai đường đi tình cờ sinh cùng đầu ra.

### Việc 3 · Phân xử và lưu dấu vết

- [ ] Trong `infer.test.ts`, thử lần lượt không có luật, chọn nghĩa loại trừ, xung đột, thiếu căn cứ có và không có ghi chú, lỗi dựng khoảng, hai ghi chú trùng chuỗi và một ghi chú chồng vùng tô. Dùng [kiểm thử cũ](../../../packages/grammar/experiments/clause-competition/engine.test.ts) làm mẫu. Đếm lời gọi luật, bảo đảm nhánh giữ nguyên thực sự bỏ qua phân xử.
- [ ] Tạo `infer.ts` với `createRunner(mode: Mode, index?: Lexicon): (p: Passage, trace?: boolean) => { notes: Note[], decisions: Decision[] }`. Thiếu chỉ mục khi bật `+` phải báo lỗi. Tái sử dụng [bộ tra](../../../packages/grammar/experiments/dictionary/lookup.ts), [Morphology](../../../packages/grammar/experiments/clause-competition/engine/morphology.ts), Clause và các hàm luật, `resolve`, `render` đã có. Dùng điểm mở `rules` và `evidenceFor` nếu phù hợp. Tách phần điều phối mới khi cần quan sát ghi chú trước phân xử. Kiểm tra đối chiếu khi tắt cả ba thay đổi phải tái tạo DM+ từng trường. Khi bỏ hẳn Competition và tắt lọc, phải tái tạo M+. Không sao chép các luật nhận diện hoặc chạy DM+ đầy đủ rồi mới quyết định bỏ qua.
- [ ] Thêm `canRetain(p: Passage, cue: Cue, note: Note, choice: Choice, evidence: Evidence[][][]): boolean` vào `policy.ts`. Chỉ xét khi phân xử thực sự thiếu căn cứ. Nếu `roles+` hoặc `route+` nhận cùng kết quả thiếu căn cứ thì bỏ qua vị trí đó như DM+. Kiểm tra lại quan hệ với đầy đủ ngữ cảnh được phép và các phản chứng của từng cách đọc. Ghi riêng trường hợp quan hệ do tín hiệu từ dictionary gợi ra nhưng thiếu chứng cứ độc lập.
- [ ] Trong `infer.ts`, định nghĩa `Decision` cho mỗi vị trí kích hoạt. Ghi vị trí, lý do gọi hoặc bỏ qua, bằng chứng trước và sau lọc, ghi chú gốc, các cách đọc đã xét, lý do giữ, thay, thêm, loại hoặc từ chối và ghi chú cuối. Bật tắt trace, đảo thứ tự chạy và thay ID phải cho cùng ghi chú. Kiểm thử vùng tô của NFC, khoảng rời, độ dài 2.000 và 2.001 đơn vị UTF-16.
- [ ] Chạy `bun test packages/grammar/experiments/selective-competition --timeout 60000`. Kiểm tra thủ công ít nhất một dấu vết cho mỗi nhánh có phát sinh. Nhánh không phát sinh phải có kiểm thử tổng hợp, ghi rõ số lần thực tế bằng 0.

### Việc 4 · Chạy đối chiếu và đo chi phí

- [ ] Viết `report.test.ts` trước `report.ts`. Dùng mẫu nhân tạo có một ghi chú được cứu, một lỗi mới, một lần loại đúng, một lần làm mất ghi chú và một mẫu số rỗng. Kiểm tra từng bộ đếm và `null` khi không tính được. Đối chiếu báo cáo bốn đối chứng với [kết quả dictionary](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-dictionary-evaluation.md).
- [ ] Trong `run.ts`, tách hai bước `infer` và `score`. Dùng [corpus hiện có](../../../packages/grammar/experiments/dictionary/corpus.ts) để chuẩn bị một lần danh sách ID và văn bản. Chạy suy luận trong tiến trình chỉ nhận văn bản và chỉ mục, lưu dự đoán và khóa SHA trước khi bước chấm đọc đáp án. Đối chiếu ID và số hàng trước khi tính điểm. Lưu `predictions.json`, `decisions.json.gz`, `result.json`, `results.sha256` vào thư mục chạy mới. Ghi phiên bản mã, giao thức và chỉ mục.
- [ ] Giữ riêng 480 câu (240 cặp), 180 đoạn (60 cụm nguồn), từng miền, từng cấu trúc và bảy tập hồi quy. Các tập có giao nhau, không cộng thành một điểm chung. 217 câu thăm dò chỉ kiểm tra hành vi. Giữ nhãn tranh chấp [t17-3](../../../packages/grammar/experiments/clause-competition/annotation-guide.md), phân tích độ nhạy riêng khi có phân xử.
- [ ] Đo precision, recall, TP/FP/FN, số cặp đạt, vùng tô sai, ghi chú đúng mới và đúng bị mất, báo nhầm mới và đã loại. Đếm số vị trí đủ điều kiện, thực gọi, bỏ qua, giữ lại sau từ chối và số ghi chú sai được giữ lại. Chạy thêm lượt chẩn đoán ép phân xử ở vị trí đã bỏ qua để đếm cơ hội sửa sai bị mất. Tách lượt này khỏi kết quả chính và thời gian đo. Tại mỗi vị trí thay đổi do phục hồi, đối chiếu `route+` với `selective+`. Mọi đầu ra khác nhau giữa hai lượt phải có dấu vết phục hồi tương ứng. Nếu không phát sinh phục hồi thì ghi rõ chưa đo được lợi ích của bước này.
- [ ] Dùng [bootstrap ghép cặp](../../../packages/grammar/experiments/shared/bootstrap.ts) với 10.000 lượt, seed `20270102`. Lấy nguyên họ câu trong từng nhóm, nguyên nguồn trong từng miền. Dùng chung lượt lấy mẫu cho các cấu hình. Báo khoảng 95% và số lượt hợp lệ. Độ đúng nghĩa và từ loại để `null` khi chưa có đánh giá độc lập.
- [ ] Tạo `benchmark.ts` theo [quy trình đo dictionary](../../../packages/grammar/experiments/dictionary/benchmark.ts). So M, M+, DM, DM+ và bốn cấu hình mới trên cùng 660 văn bản, ba vòng tiến trình riêng, 40 mẫu làm nóng, xoay thứ tự. Kiểm tra hash đầu ra trước khi nhận số đo. Báo thời gian nạp chỉ mục, khởi tạo, p50/p95, CPU, RSS, dung lượng dữ liệu và số lượt gọi Competition. Không tính lượt ghi trace vào thời gian suy luận thông thường.

Lệnh dự kiến sau khi triển khai, với thư mục đối chứng đã xác minh ở việc 1. `prepare` xuất riêng đầu vào và bản đồ chia tập dùng khi chấm.

```sh
set -eu
p=packages/grammar/experiments/selective-competition
ref=.tmp/grammar-selective/reference
out=$(mktemp -d .tmp/grammar-selective/run.XXXXXX)
bun "$p/run.ts" prepare "$ref" "$out"
env -u GRAMMAR_PYTHON bun "$p/run.ts" infer "$out/inputs.json" "$ref/index.json" "$out"
bun "$p/run.ts" score "$ref" "$out"
bun "$p/benchmark.ts" "$ref" "$out" > "$out/benchmark.json"
(cd "$out" && sha256sum -c results.sha256)
```

### Việc 5 · Báo cáo và quyết định

- [ ] Chạy hai lần vào hai thư mục trống. Đối chiếu dự đoán, dấu vết và điểm số từng byte. Tách số đo hiệu năng phụ thuộc môi trường. Nếu đối chứng lệch, dừng kết luận và tìm nguyên nhân trước khi đánh giá ứng viên.
- [ ] Viết `grammar-selective-competition-evaluation.md` cạnh [báo cáo trước](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-dictionary-evaluation.md). Liệt kê tất cả thay đổi trên đoạn, cả đúng do tín hiệu sai, lỗi xuất hiện ở nhóm khác và các ca cả hai cùng bỏ sót. Ghi lại giả thuyết bị bác bỏ. Đồng bộ [đặc tả](../../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md), [yêu cầu](../../product/requirements.md), [bằng chứng kiểm thử](../../operations/traceability.md#offline-passage-card-grammar-experiment) và [hướng dẫn grammar](../../../packages/grammar/README.md).
- [ ] Chạy `bun run check:docs`, `bun run typecheck`, `bun run test` và kiểm thử grammar với snapshot, mô hình đã khóa. Tất cả trả mã 0. Xác nhận không có thay đổi ở ứng dụng, hợp đồng hoặc khóa lịch sử.

## Quy tắc kết luận đặt trước

**Trên dữ liệu phát triển**, giữ `decision: null`. Đề xuất chuyển sang đánh giá độc lập nếu `selective+` khớp nhiều vị trí hơn DM+ trên đoạn, không tăng báo nhầm trên đoạn, không giảm số cặp đạt trên câu, đồng thời precision ≥ 95% và recall ≥ 70% trên từng tập. Đây là điều kiện sàng lọc đề xuất. Nếu vẫn thua M trên đoạn, phải chỉ rõ đánh đổi trước khi đề xuất thử nghiệm tiếp. Nếu chỉ cải thiện trên các ví dụ đã biết, dừng ở kết quả thăm dò. Không điều chỉnh ngưỡng sau khi xem điểm.

**Trước khi cân nhắc QA trong ứng dụng**, lập giao thức xác nhận riêng cho `selective+`. Giao thức DM cũ chỉ xác nhận DM. Giữ [quy trình dữ liệu độc lập](2027-01-02-grammar-clause-competition.md#việc-8--xác-nhận-một-lần-trên-dữ-liệu-độc-lập) với 240 cặp mới, 360 đoạn từ 120 nguồn, hai người gán nhãn và rà nghĩa độc lập, phân xử trước khi kết luận. Khóa nguồn, mã, ứng viên, chỉ mục, phép so và cách xử lý nhiều so sánh trước khi mở đề. Chạy một lần. Các so sánh phụ trong POC chỉ mang tính mô tả.

Giữ [ngưỡng chất lượng và lợi ích thực tế](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-clause.md#5-phép-đo-và-quyết-định) sau rà nghĩa, gồm từng nhóm, ca loại trừ và lỗi đảo nghĩa. So với DM+ và M trên đoạn, yêu cầu tăng ít nhất 2 điểm phần trăm precision hoặc 5 điểm recall, cận dưới 95% của mức tăng trên 0 và chỉ số còn lại giảm tối đa 2 điểm trên mỗi tập. Recall không được thấp hơn Pattern quá 2 điểm phần trăm. Mỗi cấu trúc phải đúng ít nhất 14/20 ca dương, không báo nhầm nhãn đích ở 20 ca loại trừ và không đảo nghĩa. Chưa đạt hoặc chưa đủ bằng chứng thì giữ thử nghiệm cục bộ. Đề xuất tích hợp, ngân sách vận hành và quyền phân phối dữ liệu dẫn xuất là các quyết định riêng.
