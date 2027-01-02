---
id: PLAN-002-CLAUSE-COMPETITION
title: POC Clause Competition và so sánh bốn phương pháp với cùng dictionary
type: feature-plan
status: draft
owner: backend
version: 1.0.4
last_reviewed: 2027-01-02
implementation_state: partial
evidence_level: proposed
depends_on:
  - FEAT-002
  - PLAN-002-CLAUSE
  - DOC-GRAMMAR-EVAL-004
related_docs:
  - DOC-TRACE-001
  - ADR-001
  - ADR-007
  - ADR-011
---

# POC Clause Competition và so sánh bốn phương pháp với cùng dictionary

> Khi triển khai, dùng `superpowers:subagent-driven-development` hoặc `superpowers:executing-plans` để thực hiện theo từng nhiệm vụ. Các ô bên dưới theo dõi tiến độ.

**Tiến độ ngày 02-01-2027.** Đã có [mã và hướng dẫn chạy](../../../packages/grammar/experiments/clause-competition/README.md) và [báo cáo phát triển](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-competition-evaluation.md). Chưa phân xử nhãn cũ hoặc chạy đề xác nhận. Các ngưỡng dưới đây giữ nguyên.

**Cập nhật ngày 02-01-2027.** Đã [so sánh bốn phương pháp với cùng dictionary](#so-sánh-bốn-phương-pháp-với-cùng-dictionary) trên đề đã mở. Xem [kết quả và các ca sai](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-dictionary-evaluation.md) cùng [hướng dẫn tái hiện](../../../packages/grammar/experiments/clause-competition/dictionary/README.md). Chưa chạy bước xác nhận độc lập ở việc 8.

**Mục tiêu của đợt Clause Competition ban đầu.** Kiểm tra xem việc xét các nghĩa có thể có tại cùng một vị trí có giúp Passage Card giải thích đúng hơn mà vẫn giữ được các ghi chú hữu ích khi gặp từ mới hay không.

**Kiến trúc.** Giữ Clause làm đối chứng. Tách bước bổ sung bằng chứng từ loại khỏi bước chọn nghĩa. Chỉ dựng vùng tô và lời giải thích sau khi đã chọn được nghĩa. Khi chưa đủ căn cứ, bỏ qua riêng vị trí đó và lưu lý do.

**Công nghệ.** Bun 1.4.5, TypeScript, JSON cục bộ, Chromium. spaCy chỉ phục vụ đối chiếu với kết quả cũ.

**Đặc tả.** [FEAT-002 và AC-002-30](../../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#offline-grammar-experiment) cho [REQ-007 và REQ-020](../../product/requirements.md). Kế thừa [giao thức Clause](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-clause.md) và [quy ước vùng tô](../../../packages/grammar/README.md#dữ-liệu-và-vị-trí).

## Ràng buộc chung

- Giữ 12 cấu trúc, đầu vào tiếng Anh đã bỏ khoảng trắng hai đầu và chuẩn hóa NFC, tối đa 2.000 đơn vị UTF-16, khoảng nửa mở và giải thích tiếng Việt. Giữ nguyên kiểu [Note](../../../packages/grammar/src/index.ts).
- Chạy ngoại tuyến. Không sửa Web, Extension, API, SQLite, dữ liệu phát hành, quyền trình duyệt hay phụ thuộc runtime. Không gửi đoạn đọc đi đâu. Dừng thử nghiệm bằng cách dùng lại [các lệnh Clause](../../../packages/grammar/experiments/clause/README.md).
- Không sửa tệp được liệt kê trực tiếp hoặc gián tiếp trong [mã khóa](../../../packages/grammar/experiments/clause/frozen.sha256) và [giao thức cũ](../../../packages/grammar/experiments/clause/protocol.sha256). Không thêm luật theo ID, câu, tên riêng hoặc danh sách từ trích từ lỗi của đề.
- Chỉ được xem dữ liệu phát triển khi viết luật. Chưa phân xử thì giữ nguyên nhãn gốc, ghi riêng điểm còn tranh chấp và không dùng làm điều kiện chọn nghĩa.

## Năm tình huống cần rà kỹ

1. Câu hỏi đảo trợ động từ hoặc có tân ngữ đứng trước dễ biến công dụng thành thói quen. Kiểm tra ở việc 3.
2. Cùng một dạng `-ing` có thể là hoạt động, đặc tính hoặc tên một môn thể thao. Kiểm tra ở việc 4.
3. Một từ nối có thể thuộc cụm cố định. Một câu cũng có thể có hai lần xuất hiện với nghĩa khác nhau. Kiểm tra ở việc 5.
4. Dấu nháy cong, ký tự ngoài BMP và cụm lặp có thể làm lệch từ kích hoạt. Kiểm tra ở việc 1 và 2.
5. Bộ chọn có thể tăng precision bằng cách bỏ quá nhiều ghi chú. Kiểm tra ở việc 7, kể cả khi mọi dự đoán đều trống.

## Căn cứ và thiết kế đối chứng

**Đã quan sát.** [Báo cáo Clause](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-evaluation.md) và [đầu ra có mã kiểm tra](../../../packages/grammar/experiments/clause/development.sha256) dùng nhãn tạm. Trên 480 câu, Clause khớp 203 vị trí, báo nhầm 12, bỏ sót 64. Cả 12 lần báo nhầm và 54 lần bỏ sót thuộc mười nhóm giữ nguyên từ Contextual. Riêng bốn lần báo nhầm `manner` thuộc cùng một họ câu. Trên 180 đoạn đọc, precision đạt 96,91% và recall đạt 81,74%, nhưng chỉ có một nhãn `manner` và không có nhãn `turn-change`. Cần kiểm tra khả năng khái quát sang họ câu khác.

**Thăm dò trên dữ liệu đã mở.** Khi chỉ cho phép nhãn VB của spaCy bổ sung bằng chứng động từ nguyên mẫu, `used-to` tăng từ 8 lên 20 vị trí khớp, đồng thời tăng từ 1 lên 7 báo nhầm. Đây là lý do cần tách hai thay đổi. Tín hiệu VB trong phép thăm dò khác với bộ hình thái ngoại tuyến đề xuất.

| Cấu hình                             | Bằng chứng từ loại bổ sung | Xét các nghĩa cạnh tranh | Vai trò                         |
| ------------------------------------ | -------------------------- | ------------------------ | ------------------------------- |
| L · `clause`                         | Tắt                        | Tắt                      | Đối chứng đã khóa               |
| D · `clause-competition`             | Tắt                        | Bật                      | Đo riêng chọn nghĩa             |
| M · `clause-morphology`              | Bật                        | Tắt                      | Đo riêng độ phủ                 |
| DM · `clause-competition-morphology` | Bật                        | Bật                      | Ứng viên xác nhận đã định trước |

D và DM chỉ phân xử bảy cấu trúc trong ba nhóm ở việc 3–5. M và DM thêm cùng nguồn bằng chứng cho bảy cấu trúc đó và `turn-change`. Nhóm thứ tám kiểm tra riêng tác dụng của từ loại vì L chỉ đạt 12/20 ca dương. Giữ nguyên `existential`, `purpose`, `modal-passive`, `too-to` ở cả bốn cấu hình. Công dụng, sở hữu, đường đi và nguyên nhân là cách đọc để loại trừ, không phát sinh ID sản phẩm mới.

So D với L và DM với M để đo tác dụng chọn nghĩa. So M với L và DM với D để đo tác dụng từ loại. Báo cả chênh lệch giữa hai mức tăng. Giữ A (`pattern`) và R (`contextual`) làm đối chứng lịch sử cùng chạy trên đầu vào mới. `clause-syntax` chỉ dùng chẩn đoán trên dữ liệu đã mở.

## Bản đồ triển khai

Mọi đường dẫn tương đối trong các việc bên dưới tính từ `packages/grammar/experiments/clause-competition/` trừ khi ghi rõ từ gốc repo. Tạo thư mục này khi bắt đầu triển khai. Dùng lại [bộ tách câu](../../../packages/grammar/src/tokens.ts) và các hàm ghép, rà nghĩa của [bộ chấm](../../../packages/grammar/experiments/clause/evaluation/README.md). Để cả sáu phương pháp chạy khi thiếu Python, gọi trực tiếp `analyzeGrammar` của A và `analyze` của [R](../../../packages/grammar/experiments/contextual/engine/index.ts) và [L](../../../packages/grammar/experiments/clause/engine/index.ts) không truyền nhãn cú pháp. Chỉ dùng [bộ chạy có mô hình](../../../packages/grammar/experiments/clause/infer.ts) khi tái hiện kết quả cũ. Các kiểu nội bộ đề xuất nằm trong `engine/types.ts`.

```ts
type Arm = 'L' | 'D' | 'M' | 'DM'
type Cue = { sentence: number; trigger: Span; family: 'used' | 'perfect' | 'way' | 'as' | 'contrast' | 'turn' }
type Reading = { sense: string; conceptId: string | null; support: string[]; against: string[] }
type Choice = { cue: Cue; readings: Reading[]; selected: string | null; reason: string }
type Evidence = { lemma: string; pos: string; source: string }
type Run = { notes: Note[]; choices: Choice[] }
```

`Span` và `Note` dùng kiểu của gói grammar. `selected` là tên nghĩa trong cùng ứng viên, `null` khi chưa thể quyết định. Một nghĩa được chọn có `conceptId: null` là trường hợp xác định được lý do loại. Phân biệt hai trường hợp này trong báo cáo. Khóa lần xuất hiện bằng câu, vị trí kích hoạt và nhóm. Hai nghĩa chỉ loại trừ nhau nếu cùng một quyết định ngữ pháp. Không xóa ghi chú độc lập vì trùng một phần vùng tô.

## Trình tự triển khai

Với mỗi việc có mã, viết kiểm thử trước và chạy `bun test --timeout 60000 <tệp kiểm thử>` từ thư mục thử nghiệm. Xác nhận phép kiểm tra thất bại đúng vì hành vi còn thiếu. Sau khi triển khai, chạy lại cùng lệnh cho đến khi đạt. Mỗi việc kết thúc ở một thay đổi có thể rà và commit riêng.

### Việc 1 · Kiểm tra nhãn và tái hiện đối chứng

- [x] Viết `corpus.test.ts`. `auditLabels(rows: Item[]): Issue[]` phải báo lỗi khi `but` nằm giữa `Contributing`, nhận đúng từ độc lập, giữ được khoảng rời sau emoji, dấu nháy và hai lần xuất hiện cùng từ. Dùng `Item` từ [giao thức Clause](../../../packages/grammar/experiments/clause/evaluation/protocol.ts). Mỗi `Issue` chứa ID, khoảng và lý do.
- [x] Tạo `corpus.ts` kiểm tra giới hạn UTF-16, điểm đầu và cuối theo token, ngoại lệ trợ động từ rút gọn, từ kích hoạt và phần văn bản được trích. Với nhãn cũ thiếu từ kích hoạt, báo thiếu riêng. Kiểm tra chéo mọi tập cũ và báo ca cần người đọc xác minh.
- [ ] Tái hiện [kết quả đã khóa](../../../packages/grammar/experiments/clause/README.md#chạy-lại-trên-dữ-liệu-đã-mở). Kiểm tra `t17-3` tại dòng 171 của [nhãn tạm](../../../packages/grammar/experiments/contextual/corpus/passages.jsonl). Khoảng `[100,103)` nằm trong một từ, sáu dự đoán cùng chọn `[193,196)`. Lưu biên bản riêng trong `annotation-guide.md`, gồm cả [các câu hỏi còn mở](../../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#20-open-questions). Báo kết quả theo nhãn gốc và phân tích độ nhạy sau phân xử thành hai bảng.
- [x] Kiểm tra lại mã băm, chạy bộ kiểm thử của việc 1 và ghi trạng thái 280, 679 và 694 mục từng đợt. Các phiếu có thể trùng nhau. Chưa có người rà thì tiếp tục các việc độc lập trên dữ liệu đã mở.

### Việc 2 · Tách ứng viên khỏi quyết định

- [x] Viết `engine.test.ts` kiểm tra L trùng từng trường với [Clause](../../../packages/grammar/experiments/clause/engine/index.ts), đổi thứ tự cách đọc vẫn cho cùng kết quả, hai tín hiệu mâu thuẫn không đủ phân xử thì bỏ qua đúng vị trí. Hai từ kích hoạt giống nhau trong một đoạn phải có khóa riêng.
- [x] Tạo `engine/types.ts`, `engine/candidates.ts` với `collect(p: Passage): Cue[]` và `engine/resolve.ts` với `resolve(cue: Cue, readings: Reading[]): Choice`. Thu thập từ token gốc trước khi bộ cũ loại ứng viên. Ghi cả cách hiểu cạnh tranh, bằng chứng thuận, nghịch và nguồn. Ưu tiên quan hệ chủ ngữ, trợ động từ, vị ngữ và bổ ngữ. Một hậu tố, một từ khóa hay thứ tự luật không đủ để thắng.
- [x] Nối `analyze(p: Passage, arm: Arm): Run` trong `engine/index.ts`. Dùng `Passage` từ [model.ts](../../../packages/grammar/experiments/pattern/model.ts). L gọi thẳng đối chứng. Với cấu hình khác, chỉ thay các quyết định thuộc phạm vi đang bật. Trong `engine/render.ts`, dùng `render(p: Passage, choice: Choice): Note | null` với các mẫu tiếng Việt hiện có. Nếu không thể dựng khoảng an toàn, ghi riêng lỗi dựng khoảng. Kiểm thử không thay nghĩa khi đổi vùng tô, không thay vùng tô khi đổi mẫu và giữ nguyên các ghi chú ngoài phạm vi.

### Việc 3 · Thói quen, quen thuộc và công dụng

- [x] Viết `used.test.ts` cho các cặp đổi nghĩa và giữ nghĩa. So `The crane used to lift crates.` với `The crane used to lift crates broke down.` và `Is the crane used to lift crates?`. Kiểm tra thêm `She is used to lifting crates.`, câu phủ định với `didn't use to` và câu hỏi có công cụ đứng trước. Câu rút gọn mơ hồ phải có cặp bổ sung văn cảnh để xác định nghĩa.
- [x] Tạo `engine/used.ts`. Hàm `used(p: Passage, cue: Cue, evidence: Evidence[][]): Reading[]` xét động từ hữu hạn khác, chủ ngữ đảo, trợ động từ, tân ngữ và vai trò của `to`. Mỗi phần tử của `evidence` tương ứng một token trong câu của `cue`. Phân biệt thói quen, quen thuộc, công dụng, mệnh đề quan hệ rút gọn và động từ dùng công cụ.
- [x] Xác nhận không phát đồng thời `used-to` và `be-used-to` cho cùng cấu trúc. Giữ ghi chú bị động độc lập nếu có. Ghi riêng lỗi trong câu nhắm vào nhóm khác, như `Are these ponies used to pull carts?`.

### Việc 4 · Hoàn thành, tiếp diễn và trạng thái

- [x] Viết `perfect.test.ts` đối chiếu `Liz has been fencing.` và `Her favourite sport has been fencing.`. Thử `has been annoying the neighbours`, `has been very annoying`, câu hỏi, phủ định, sở hữu và bị động hoàn thành. Ca `has been annoying` thiếu văn cảnh cần được rà theo quy ước đã thống nhất.
- [x] Tạo `engine/perfect.ts` với `perfect(p, cue, evidence)` cùng kiểu hàm như việc 3. Đánh giá hai nhãn hoàn thành trong cùng quyết định trước khi tạo ghi chú. Đối chiếu chủ ngữ, tân ngữ, vị trí bổ ngữ danh từ, dấu hiệu mức độ và dấu hiệu hoạt động. Không để kết quả tiếp diễn cũ tự loại nghĩa hoàn thành.
- [x] Kiểm tra một trợ động từ chỉ tạo tối đa một ghi chú trong cặp này. Giữ đúng khoảng rời, phủ định và ý hỏi. Đếm riêng trường hợp câu kể bị diễn giải thành câu hỏi.

### Việc 5 · Cách thức, thời gian và tương phản

- [x] Viết `discourse.test.ts` cho `the way we took` chỉ đường đi và `the way we solved it` chỉ cách thức. Kiểm tra `as` chỉ thời gian, nguyên nhân hoặc dẫn nguồn. Đối chiếu `as though`, `but a minute` và `short but useful`, kể cả khi hai nghĩa cùng xuất hiện trong một câu.
- [x] Tạo `engine/discourse.ts` với `discourse(p, cue, evidence)` cùng kiểu hàm như việc 3. Xét cụm cố định trước, sau đó đối chiếu vai trò của `way` trong mệnh đề theo sau, hai sự kiện, quan hệ nguyên nhân và hai vế đối lập. Không suy ra thời gian chỉ vì có hai động từ.
- [x] Chạy lại cả ba bộ cặp với từ vựng, trật tự mệnh đề và chủ ngữ khác. Ghi đúng từng lỗi theo họ câu. Một cách đọc chưa được phân xử không được biến thành luật đặc biệt.

### Việc 6 · Đo riêng phần từ loại

- [x] Viết `morphology.test.ts` cho từ đa loại như `work`, dạng bất quy tắc, từ chưa biết và tính từ sau `turn`. Giữ nhiều khả năng khi có đủ căn cứ. Từ lạ không mặc nhiên là động từ. Khi nguồn bổ sung rỗng, M phải khớp L và DM khớp D từng trường ghi chú.
- [x] Kiểm kê [dữ liệu hình thái hiện có](../../../packages/dictionary/src/morphology-data.ts) và [từ điển grammar](../../../packages/grammar/data/en/lexicon.json). Ghi phạm vi, quyền dùng và kích thước trong `README.md`. Chỉ dùng nguồn đã xác minh, xuất riêng dữ liệu bổ sung ở `data/morphology.json` có phiên bản, nguồn và SHA-256. Không phụ thuộc máy chủ hay đọc SQLite khi suy luận.
- [x] Tạo `engine/morphology.ts` với `evidenceFor(p: Passage, sentence: number): Evidence[][]`. Cung cấp cùng dữ liệu cho M và DM. Trong M, dùng lại chính sách quyết định của L qua bộ chuyển đổi cục bộ cho các nhóm được phép. Không sửa biến toàn cục của đối chứng. Nếu nguồn chưa đủ điều kiện, chỉ báo kết quả L và D, ghi rõ thiếu phép so từ loại.
- [x] Đối chiếu L và D, M và DM trên `turn-change` để bảo đảm chỉ thay đổi từ loại tác động đến nhóm này. Kiểm tra cả hướng di chuyển và động từ có tân ngữ. Báo riêng từ đã biết, từ mới và dạng biến đổi của cùng từ gốc.

### Việc 7 · Chấm, rà nghĩa và phát lại

- [x] Viết `evaluation/report.test.ts` và `inference.test.ts`. Kiểm tra chấm trùng, sai nghĩa dù đúng vùng tô, bỏ sót, mất ghi chú đúng, từ chối toàn bộ, cụm nguồn liên quan, thiếu phiếu, nhãn tranh chấp và đề cũ. Mẫu số rỗng trả `null`. Các ca thiếu bằng chứng phải trả `decision: null`.
- [x] Tạo `infer.ts`, `evaluation/report.ts`, `evaluation/review.ts`, `regression.ts`. Suy luận chỉ nhận `{id,text}[]`, trả từng hàng `{id,A,R,L,D,M,DM}` với mảng `Note[]` cho từng phương pháp. Ghi dấu vết riêng, không chuyển nhãn, mục tiêu hay nguồn vào bộ nhận diện. Đối chiếu từng trường A, R, L với bản đã khóa. Chạy trên 1.630 mẫu có nhãn, 126 lượt thăm dò cũ và mọi cặp phát triển mới. Không cộng câu thăm dò vào điểm. Kiểm tra riêng khi không có Python và khi tắt ghi dấu vết, dự đoán phải giống từng trường.
- [x] Tạo `replay.ts` và `benchmark.ts`. Ở gốc repo, thêm nhóm lệnh đề xuất `grammar:competition:{corpus,infer,regression,score,review,replay,bench}` vào `package.json` theo [quy ước đối số Clause](../../../packages/grammar/experiments/clause/README.md). Mở rộng [bài kiểm tra Chromium](../../../packages/grammar/scripts/browser.ts) cho thẻ chuyển phương pháp, lọc trường hợp bất đồng, giữ nguồn, vùng tô, chuột, bàn phím và trạng thái rỗng ở 320 và 1.280 px.
- [x] Dùng [phép đo Clause](../../../packages/grammar/experiments/clause/benchmark.ts) trên cùng máy, báo p50/p95 khi khởi động và khi đã nóng, CPU, RSS, byte JSON và chi phí dấu vết. Tách kết quả có và không có dữ liệu bổ sung. Chạy lại cả các trang đối chứng.

### Việc 8 · Xác nhận một lần trên dữ liệu độc lập

- [x] Mở rộng `corpus.test.ts` và `corpus.ts` để kiểm tra thay đổi tệp sau khóa, đề trùng và đủ phiếu. Tạo `frozen.sha256` và `protocol.sha256` riêng bao gồm mã, dữ liệu từ loại, các đối chứng, bộ chấm, seed và ngưỡng. Giao thức cũ chỉ nhận sáu khóa cũ nên không dùng nguyên xi để xác nhận DM.
- [ ] Theo [quy trình lấy mẫu và phân xử](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-clause.md#4-dữ-liệu-và-kiểm-soát-sai-lệch), người giữ đề chuẩn bị 240 cặp mới cho 12 nhóm và 360 đoạn liên tiếp từ 120 nguồn, chia đều ba loại. Tách họ câu, tác giả, dự án và loạt phụ đề khỏi mọi dữ liệu đã xem. Giữ đoạn trống. Mỗi nhóm có 10 cặp đổi nhãn, 5 cặp cùng dương và 5 cặp cùng loại trừ. Ghi các cách đọc cạnh tranh, lý do loại, vị trí kích hoạt, từ đích và từ loại trong phiếu riêng. Hai người gán nhãn độc lập và phân xử trước suy luận.
- [ ] Chỉ khi đã chốt quy ước, xác minh quyền dùng, kiểm tra gần trùng và khóa đủ đầu vào mới chạy một lượt chung. Lưu dự đoán thô trước khi mở đáp án. Gộp ghi chú trùng trong cùng ngữ cảnh, xáo thứ tự và ẩn phương pháp. Hai người rà nghĩa độc lập, ghi mức đồng thuận trước phân xử và kiểm tra riêng các vị trí trống hoặc thiếu. Nếu chưa đủ điều kiện, dừng ở báo cáo phát triển và giữ kín đề.
- [x] Ghi báo cáo `grammar-clause-competition-evaluation.md` cạnh [báo cáo Clause](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-evaluation.md). Cập nhật [đặc tả](../../features/FEAT-002-multi-engine-translation-and-dictionary/spec.md), [danh mục phương pháp](../../../packages/grammar/README.md) và [bằng chứng kiểm thử](../../operations/traceability.md#offline-passage-card-grammar-experiment) theo phần thực sự đã chạy. Từ gốc repo, chạy `bun run check:docs`, `bun run typecheck`, `bun run test` và kiểm thử grammar có và không có mô hình. Tất cả phải trả mã 0.

## Quy tắc kết luận đặt trước

**Câu hỏi chính về chọn nghĩa.** Trên 140 cặp thuộc bảy cấu trúc, so DM với M. Một cặp đạt khi cả hai câu khớp đủ mọi ghi chú, khoảng và nghĩa, không phát thừa. Báo riêng 70 cặp đổi nhãn, 35 cặp cùng dương và 35 cặp cùng loại trừ. Với từng cặp, tách trường hợp sửa nhãn sai, bỏ đúng ghi chú thừa và làm mất ghi chú đúng. Ghi nhận lợi ích khi cận dưới khoảng 95% của chênh lệch tỷ lệ cặp đạt lớn hơn 0 và recall toàn bộ không giảm quá 2 điểm phần trăm trên mỗi tập. So D với L để biết mức thay đổi khi chưa mở rộng từ loại.

**Câu hỏi phụ về độ phủ.** So DM với D trên các lần xuất hiện có từ đích chưa được từ điển gốc nhận đúng loại. Xác định tập con từ nhãn độc lập và từ điển đã khóa trước khi đọc dự đoán. Báo chênh lệch recall, precision và số báo nhầm mới, kèm đối chiếu M với L. Không kết luận nếu thiếu mẫu số. Báo riêng từng nhóm, kể cả nhóm suy giảm.

**Điều kiện đề xuất DM.** Giữ [ngưỡng Clause](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-clause.md#5-phép-đo-và-quyết-định) sau rà nghĩa. Precision ≥ 95% và recall ≥ 70% trên từng tập, recall không thấp hơn A quá 2 điểm. Mỗi cấu trúc đạt ít nhất 14/20 ca dương, không báo nhầm nhãn đích ở 20 ca loại trừ, không đảo nghĩa. So riêng với L, R và A trên đoạn tự nhiên. Với mỗi đối chứng, cần tăng ≥ 2 điểm precision hoặc ≥ 5 điểm recall, cận dưới 95% của mức tăng trên 0 và chỉ số còn lại giảm tối đa 2 điểm trên mỗi tập. Giữ kiểm tra hai giả thuyết Clause cũ làm kiểm tra hồi quy. Chỉ đề xuất DM nếu đồng thời đạt câu hỏi chính và các điều kiện trên. Không ghép kết quả theo nhóm hoặc chuyển sang ứng viên khác sau khi xem điểm.

**Độ tin cậy.** Dùng 10.000 lượt lấy mẫu lại ghép cặp cùng seed `20270102`, giữ nguyên họ câu trong nhóm và cụm nguồn trong loại văn bản. Báo số lượt hợp lệ. Với từng nhóm trên đoạn đọc, dưới 20 lần xuất hiện hoặc 10 cụm dương thì ghi thiếu bằng chứng cho nhóm đó. Không lấy thêm đoạn theo lỗi. Đếm riêng sửa đúng, làm sai, ghi chú biến mất, từ chối, lỗi vai trò, lỗi vùng tô và lỗi giải thích. Chỉ kết luận lời giải thích tốt hơn nếu cận dưới 95% của tỷ lệ sửa đúng trừ làm sai trên các vị trí chung lớn hơn 0. Khi chưa đạt hoặc chưa đủ bằng chứng, giữ thử nghiệm cục bộ và công bố nguyên nhân.

## So sánh bốn phương pháp với cùng dictionary

**Ba câu hỏi của POC.** Khi bổ sung cùng một nguồn từ loại, mỗi phương pháp lấy lại được bao nhiêu ghi chú đúng và phát sinh bao nhiêu báo nhầm? Trên đoạn tự nhiên, phương pháp nào giữ được nhiều ghi chú đúng nhất ở mức precision yêu cầu? Riêng bước phân xử nghĩa của Clause Competition có đem lại lợi ích đủ lớn so với Clause để bù chi phí xử lý?

### Vì sao thử dữ liệu trước

Trên 480 câu và 180 đoạn đã mở, [báo cáo phát triển](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-competition-evaluation.md) cho thấy M trùng L và DM trùng D từng ghi chú. Trên đoạn tự nhiên, DM khớp 90/115 vị trí, ít hơn L bốn vị trí và vẫn báo nhầm ba lần. [Bộ hình thái hiện tại](../../../packages/grammar/experiments/clause-competition/morphology.md) kết hợp các danh sách nhỏ của grammar với 64 dạng bất quy tắc và 22 thân từ lấy từ dictionary. Phép đo cũ chưa thử toàn bộ mục từ Anh–Việt.

**Kiểm tra thăm dò ngày 02-01-2027.** Với 19 từ chọn từ các ca bỏ sót, [`evidenceFor`](../../../packages/grammar/experiments/clause-competition/engine/morphology.ts) trả về rỗng cho cả 19. Tra trực tiếp mục từ trong `en-vi.db` bản `2.0.0` tìm thấy nhóm cần kiểm tra ở cả 19. Để tái hiện, dùng [`createReader`](../../../packages/dictionary/src/snapshot.ts), gọi `lookup('en-vi', word)` và chỉ tính kết quả có `lemma === word` cùng nhóm tương ứng.

| Nhóm cần kiểm tra | Từ đã đối chiếu                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------- |
| Động từ (`v`)     | grind, unload, rehearse, shade, polish, stamp, house, summon, fear, whistle, snore, own, camp |
| Tính từ (`adj`)   | cynical, stubborn, hoarse, firm, opaque                                                       |
| Danh từ (`n`)     | applause                                                                                      |

Riêng `firm` có cả danh từ, tính từ, trạng từ và động từ. Từ điển cho biết những khả năng này. Vai trò trong câu còn phụ thuộc vào ngữ cảnh.

Mẫu đã chọn theo lỗi chỉ giúp kiểm tra đường đọc dữ liệu. Chưa biết mức tăng recall hay nguyên nhân của từng ghi chú bị mất. Không dùng 19 từ để tạo danh sách bổ sung, chọn luật hoặc tính tỷ lệ bao phủ chung.

### Thiết kế so sánh

Chạy **bốn phương pháp, mỗi phương pháp hai cấu hình** trên cùng 12 cấu trúc. Dùng [tên và mã hiện có](../../../packages/grammar/README.md#phương-pháp-nhận-diện). Trong bảng, dấu `+` chỉ bật dữ liệu bổ sung của dictionary. Cả hai cột đều giữ dữ liệu vốn có của từng phương pháp.

| Phương pháp        | Đối chứng | Bật dictionary | Cách nhận thông tin mới                                             |
| ------------------ | --------- | -------------- | ------------------------------------------------------------------- |
| Pattern            | A         | A+             | Thêm động từ nguyên mẫu vào bản sao của `lexicon.base`              |
| Contextual         | R         | R+             | Cung cấp từ loại theo từng token, để trống quan hệ cú pháp          |
| Clause             | M         | M+             | Gộp ứng viên với dữ liệu hình thái rồi chuyển thành nhãn cho Clause |
| Clause Competition | DM        | DM+            | Dùng cùng tập ứng viên như M+ và giữ bước phân xử nghĩa             |

Dùng M và DM để giữ cố định phần hình thái có sẵn khi bật dictionary. L và D vẫn chạy để kiểm tra hồi quy. Giữ kết quả spaCy làm tham chiếu riêng. Không đưa nhãn từ mô hình vào tám cấu hình.

1. **Tác dụng của dữ liệu.** So từng hàng trước và sau khi bật dictionary. Đây là bốn phép so sánh ghép cặp trên cùng văn bản.
2. **Tác dụng của cách xử lý.** So cả sáu cặp giữa A+, R+, M+, DM+. Ưu tiên DM+ so với M+ vì hai cấu hình dùng chung dữ liệu hình thái và chỉ khác bước phân xử. Đối chiếu mức chênh này với DM so với M để biết việc thêm dictionary ảnh hưởng thế nào đến lợi ích của bước phân xử.
3. **Kiểm tra độ nhạy.** Mỗi phương pháp tận dụng được các nhóm từ loại khác nhau. Chạy thêm một lượt chỉ bổ sung các động từ nguyên mẫu mà cả bốn cùng nhận được theo định dạng của Pattern. Giữ nguyên mọi dữ liệu cũ. Kiểm tra danh sách bổ sung trùng nhau trước khi gộp với dữ liệu từng phương pháp. A+ phải cho cùng kết quả như ở bảng chính. Báo riêng lượt này để thấy ảnh hưởng của việc nhận thêm danh từ và tính từ. Không chọn lượt có điểm cao hơn để thay bảng chính.

Đo chính trên 180 đoạn tự nhiên, báo riêng 480 câu. Với từng phương pháp, báo thay đổi recall trên đoạn kèm precision và số báo nhầm mới trên cả hai tập. Chấm đủ 12 cấu trúc và tách tám cấu trúc mà M và DM có thể thay đổi theo việc 6. Giữ nguyên cách tách từ, luật, vùng tô, lời giải thích, nhãn và ngưỡng. Phép so sánh giữa bốn phương pháp phản ánh cả thuật toán lẫn khả năng dùng tín hiệu của từng phương pháp. Chưa dùng bảng `forms` trong đợt này.

### Việc 9 · Xuất dữ liệu từ bản từ điển đã xác minh

- [x] Dùng [bản phát hành đã khóa](../../../scripts/dictionary-mode.ts) theo [ADR-011](../../architecture/decisions/ADR-011-read-only-bilingual-dictionary.md), tag `dictionary-v2.0.0`, schema `4`. Đối chiếu kích thước và SHA-256 của cả bốn tệp, rồi chạy [`verifySnapshot`](../../../packages/dictionary/src/snapshot.ts) trong thư mục chỉ chứa bốn tệp đó. Nếu thiếu hoặc sai bản, dừng phép so sánh và báo lỗi. Giữ nguyên cấu hình phát hành.
- [x] Khi tạo dữ liệu, dùng Node mở SQLite ở chế độ chỉ đọc. Duyệt toàn bộ 123.709 mục của `en-vi.db` bằng `decodeBlock`. Chỉ lấy khóa và nhóm `v`, `adj`, `n` khớp đúng một token theo [bộ tách từ grammar](../../../packages/grammar/src/tokens.ts). Giữ nhiều nhóm cho cùng khóa. Đếm mục được giữ, trùng sau chuẩn hóa và bị loại theo lý do. Không đọc câu kiểm thử khi xuất.
- [x] Ghi chỉ mục tra cứu cục bộ vào thư mục tạm riêng, kèm phiên bản nguồn, mã kiểm tra, quy tắc ánh xạ, số mục, dung lượng và nguồn ghi công theo `NOTICE.txt`. Xuất hai lần phải trùng SHA-256 của chỉ mục. Không lưu bản dịch, duy trì danh sách từ bằng tay hay đưa SQLite vào ứng dụng. Rà quyền sử dụng trước khi phân phối dữ liệu dẫn xuất.
- Khi dictionary đổi phiên bản, tạo lại chỉ mục và so sánh chênh lệch độ phủ, ghi chú và chi phí trước khi chọn bản mới cho grammar. Có thể quay về chỉ mục cũ hoặc tắt phần bổ sung để chạy lại cả bốn đối chứng. Việc thay luật grammar không yêu cầu phát hành lại dictionary.

### Việc 10 · Nối một chỉ mục vào bốn phương pháp

- [x] Đặt mã thử trong `packages/grammar/experiments/clause-competition/dictionary/` và `dictionary.test.ts` cạnh `morphology.test.ts`. Cả bốn dùng cùng tệp, SHA-256, cách chuẩn hóa và quy tắc ánh xạ đã khóa trước khi chấm. Dùng chung một hàm tra cứu để xác định tập ứng viên theo token, độc lập với phương pháp và nhãn của đề. Ghi riêng nhóm có trong nguồn, ứng viên đủ điều kiện, tín hiệu từng phương pháp nhận và tín hiệu bị bỏ qua.
- [x] Chỉ thêm ứng viên `VB`, `JJ`, `NN` khi mục từ và dạng chữ phù hợp với nhãn. Không suy ra thì, phân từ hay số của danh từ chỉ từ nhóm từ điển. Giữ các khả năng đồng thời, loại trùng theo `lemma` và `pos`, giữ thứ tự cũ rồi thêm theo thứ tự cố định. Đếm những lần [`lexicalAnnotation`](../../../packages/grammar/experiments/clause-competition/engine/morphology.ts) phải thu hẹp nhiều khả năng.
- [x] **Pattern.** Dùng [`createAnalyzer`](../../../packages/grammar/src/index.ts) với bản sao dữ liệu. Hợp nhất ứng viên `VB` hợp lệ theo [định dạng lexicon](../../../packages/grammar/src/data.ts) vào `base` trước khi chạy. Đếm từ không biểu diễn được. Giữ nguyên các nhóm có vai trò cụ thể như `state`, `predicateAdjective` và `existentialNoun`. Biết một từ là tính từ chưa đủ để kết luận nó chỉ trạng thái sau `turn`.
- [x] **Contextual.** Truyền `lexicalAnnotation` của riêng phần bổ sung qua [`analyze(p, annotations)`](../../../packages/grammar/experiments/contextual/engine/index.ts), dùng `dep: '_'` làm giá trị trống. Không tạo quan hệ cú pháp. Ghi nguồn dictionary trong báo cáo riêng, tránh nhầm với [nhãn spaCy trong dấu vết cũ](../../../packages/grammar/experiments/contextual/engine/context.ts).
- [x] **Clause và Clause Competition.** Gộp cùng ứng viên với `evidenceFor` cũ rồi truyền cùng hàm cho [`analyze(p, arm, { evidenceFor })`](../../../packages/grammar/experiments/clause-competition/engine/index.ts) với `arm` lần lượt là M và DM. Kiểm tra hai bên nhận cùng dữ liệu từng token. Bốn cấu trúc ngoài phạm vi phải trùng L, riêng `turn-change` phải trùng giữa M+ và DM+.
- [x] Kiểm thử từ đa loại, từ trùng dạng bất quy tắc, từ lạ, cụm nhiều từ, lệch token và dữ liệu không hợp lệ. Tắt bổ sung hoặc không có ứng viên phù hợp phải khôi phục từng trường của đối chứng tương ứng. Đổi thứ tự chạy, bật tắt dấu vết và chạy không có Python phải cho cùng ghi chú. Không sửa dữ liệu toàn cục, đọc SQLite hay gọi mạng khi phân tích.

### Việc 11 · Đo chất lượng, chi phí và quyết định bước sau

- [x] Tái hiện từng trường của A, R, L, D, M, DM theo [kết quả đã khóa](../../../packages/grammar/experiments/clause-competition/development.sha256) trước khi so sánh. Chỉ đưa `{id,text}` vào suy luận. Giữ nhãn gốc, kể cả [ca tranh chấp](../../../packages/grammar/experiments/clause-competition/annotation-guide.md) `t17-3`. Chạy hồi quy 1.630 mẫu có nhãn, tách 217 lượt thăm dò khỏi điểm.
- [x] Lưu dự đoán, dấu vết, chi phí và mã kiểm tra riêng theo phương pháp và cấu hình. Giữ [sáu khóa cũ](../../../packages/grammar/experiments/clause-competition/evaluation/protocol.ts) và mọi tệp đã khóa. Dừng phép so sánh nếu thiếu một cấu hình, khác đầu vào, sai phiên bản chỉ mục hoặc đối chứng không khớp.
- [x] Công bố bảng tám cấu hình, bảng chênh lệch ghép cặp và lượt chỉ thêm động từ. Báo precision, recall, số đúng, báo nhầm, bỏ sót theo tập, loại văn bản và cấu trúc. Dùng cùng 10.000 lượt lấy mẫu theo cụm, seed `20270102`, cho khoảng 95% của các chênh lệch. Báo tỷ lệ đạt trên 140 cặp trọng tâm và toàn bộ 240 cặp. Các khoảng trên đề đã mở chỉ có giá trị mô tả.
- [x] Đối chiếu từng vị trí thay đổi, gồm bốn ghi chú đúng DM từng làm mất so với M trên đoạn. Đếm ghi chú đúng mới, đúng bị mất, báo nhầm mới và báo nhầm đã loại. Tách lỗi thiếu mục từ, không nhận được nhãn, chọn sai nghĩa và lỗi vùng tô. Thiếu nhãn từ loại độc lập thì để chỉ số đúng theo từ loại là `null`.
- [x] Đo từng cấu hình trong tiến trình riêng trên cùng máy. Tách chi phí xuất và nạp chỉ mục khỏi p50/p95 phân tích, CPU và RSS. Báo byte thô và nén của dữ liệu chung một lần, kèm chi phí riêng từng phương pháp. Lưu báo cáo phát triển cạnh báo cáo cũ, kèm lệnh tái hiện, phiên bản và kết quả kiểm thử ở việc 8.

**Cách đọc kết quả.** Đối chiếu chất lượng trên cả hai tập với [ngưỡng đã đặt](#quy-tắc-kết-luận-đặt-trước) trước khi cân nhắc chi phí. Nếu nhiều phương pháp cùng đạt và chất lượng tương đương theo biên đã đăng ký trước khi xác nhận, ưu tiên phương pháp đơn giản, ít tốn tài nguyên hơn. Khoảng ước lượng rộng hoặc chênh lệch chưa rõ thì ghi thiếu bằng chứng. Không ghép phương pháp theo từng cấu trúc để nâng điểm.

Nếu lỗi chủ yếu do thiếu dạng biến đổi, thử riêng các liên kết `forms` ở lượt sau, tuân thủ `pos_mask` và chỉ dùng `priority` cho thứ tự tra cứu. Nếu đã có đúng từ loại mà vẫn bỏ sót hoặc chọn sai, rà quan hệ trong mệnh đề và quy tắc chọn nghĩa trước khi mở rộng dữ liệu.

**Giới hạn kết luận.** Giữ `decision: null` trên đề phát triển. Giao thức cũ chỉ xác nhận DM. Trước khi mở đề độc lập ở việc 8, đăng ký riêng ứng viên, đối chứng, giả thuyết chính, cách xử lý nhiều phép so sánh và ngưỡng cho đợt mới. Khóa mã, chỉ mục, phiên bản dictionary và cách chấm. Giữ các yêu cầu chất lượng, hai người rà độc lập và quy trình chạy một lần. Không thay ứng viên sau khi xem điểm xác nhận.
