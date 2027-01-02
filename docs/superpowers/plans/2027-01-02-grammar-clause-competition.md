---
id: PLAN-002-CLAUSE-COMPETITION
title: POC Clause phân biệt các cách hiểu cạnh tranh
type: feature-plan
status: draft
owner: backend
version: 1.0.1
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

# Kế hoạch POC Clause phân biệt các cách hiểu cạnh tranh

> Khi triển khai, dùng `superpowers:subagent-driven-development` hoặc `superpowers:executing-plans` để thực hiện theo từng nhiệm vụ. Các ô bên dưới theo dõi tiến độ.

**Tiến độ ngày 02-01-2027.** Đã có [mã và hướng dẫn chạy](../../../packages/grammar/experiments/clause-competition/README.md) và [báo cáo phát triển](../../features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-competition-evaluation.md). Chưa phân xử nhãn cũ hoặc chạy đề xác nhận. Các ngưỡng dưới đây giữ nguyên.

**Mục tiêu.** Kiểm tra xem việc xét các nghĩa có thể có tại cùng một vị trí có giúp Passage Card giải thích đúng hơn mà vẫn giữ được các ghi chú hữu ích khi gặp từ mới hay không.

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
