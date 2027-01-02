# Thử ngữ pháp tiếng Anh trên Passage Card

Bộ nhận diện này chạy trên máy, tách khỏi luồng dịch và từ điển SQLite. Xem [12 cấu trúc](../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/plan.md) và [kết quả đánh giá](../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-evaluation.md).

## Tổ chức mã nguồn

- [src/index.ts](src/index.ts) là điểm vào duy nhất của `@vocamori/grammar`. Bộ nhận diện dùng dữ liệu trong [data](data/) và [locales](locales/).
- [experiments/shared](experiments/shared/) chứa phần chuẩn bị văn bản, tên phương pháp, tiện ích chấm điểm, lấy mẫu bootstrap, đo chi phí và dựng trang replay. Mỗi thí nghiệm giữ bộ suy luận, các phép so sánh và điều kiện chọn phương pháp riêng.
- [experiments/dictionary](experiments/dictionary/README.md) chạy bốn phương pháp với cùng chỉ mục. Chỉ bước xuất chỉ mục đọc bản phát hành SQLite.
- [scripts/browser.ts](scripts/browser.ts) chạy kiểm thử giao diện. [Các mô-đun trình duyệt](scripts/browser/) quản lý Chromium và kiểm tra thẻ, trang xem thử cùng các trang replay.

## Đối chiếu kết quả

Mốc trước khi sắp xếp lại mã là `d5fdccab2daa40247c1771b05119f6b3c4a80f8e`. [Danh sách SHA-256 lịch sử](experiments/baseline.sha256) ghi mã của 14 tệp khóa tại mốc đó. Để kiểm tra từ gốc repo mà vẫn giữ nguyên thư mục làm việc, chạy trong Bash.

```sh
set -eu
root=$PWD
old=$(mktemp -d)
git archive d5fdccab2daa40247c1771b05119f6b3c4a80f8e packages/grammar | tar -x -C "$old"
(cd "$old" && sha256sum -c "$root/packages/grammar/experiments/baseline.sha256")
bun -e 'import {protocol} from "./packages/grammar/experiments/clause-competition/confirmation.ts"; console.log(protocol())'
```

Lệnh cuối kiểm tra đệ quy các tệp khóa hiện tại của Clause Competition. Dùng mã giao thức tương ứng với phiên bản mã nguồn khi kiểm tra bằng chứng. Các tập dữ liệu, dự đoán và điểm số giữ nguyên. Với [lượt chạy từ điển](experiments/dictionary/README.md), chỉ trường `frozen` trong `result.json` đổi theo giao thức. Để kiểm tra đầu ra của bản cũ, dùng `experiments/clause-competition/dictionary/development.sha256` trong bản trích xuất.

## Phương pháp nhận diện

[Tên phương pháp](experiments/shared/methods.ts) và [các biến thể Clause Competition](experiments/clause-competition/methods.ts) dùng chung cho thẻ so sánh và báo cáo. Mã một hoặc hai chữ là khóa trong dự đoán đã lưu và các phép so sánh theo cặp. Giữ các khóa này để đọc được tệp cũ. Phiếu rà nghĩa ẩn cả tên và mã.

| Tên                             | Mã  | Cách ra quyết định                                                                   | Tín hiệu bổ sung                                                 |
| ------------------------------- | --- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `pattern`                       | A   | [Khớp mẫu](src/index.ts)                                                             | Không                                                            |
| `pattern-pos`                   | B   | [Khớp mẫu](experiments/pattern/signals.ts)                                           | Nhãn từ loại (POS)                                               |
| `pattern-syntax`                | C   | [Khớp mẫu](experiments/pattern/signals.ts)                                           | POS và quan hệ phụ thuộc                                         |
| `contextual`                    | R   | [Chọn nghĩa theo ngữ cảnh](experiments/contextual/engine/README.md)                  | Không                                                            |
| `contextual-syntax`             | S   | [Chọn nghĩa theo ngữ cảnh](experiments/contextual/engine/README.md)                  | POS và quan hệ phụ thuộc                                         |
| `clause`                        | L   | [Xác định vai trò trong mệnh đề](experiments/clause/engine/README.md)                | Không                                                            |
| `clause-syntax`                 | Y   | [Xác định vai trò trong mệnh đề](experiments/clause/engine/README.md)                | POS và quan hệ phụ thuộc                                         |
| `clause-competition`            | D   | [Phân xử các cách hiểu cạnh tranh](experiments/clause-competition/engine/resolve.ts) | Không                                                            |
| `clause-morphology`             | M   | [Clause](experiments/clause/engine/README.md)                                        | [Hình thái cục bộ](experiments/clause-competition/morphology.md) |
| `clause-competition-morphology` | DM  | [Phân xử các cách hiểu cạnh tranh](experiments/clause-competition/engine/index.ts)   | Hình thái cục bộ                                                 |

Lệnh `grammar:preview` chạy riêng `pattern`. Bốn nhóm lệnh sau chạy đối chứng trên cùng đầu vào. Mỗi nhóm có `infer`, `score`, `review`, `replay`, `regression` và `bench`.

- [Khớp mẫu](experiments/pattern/evaluation/README.md) dùng `grammar:pattern:*` để so A/B/C.
- [Chọn nghĩa theo ngữ cảnh](experiments/contextual/README.md) dùng `grammar:contextual:*` để so A/C/R/S và xem lý do chọn hoặc bỏ qua ứng viên.
- [Vai trò trong mệnh đề](experiments/clause/README.md) dùng `grammar:clause:*` để so A/C/R/S/L/Y. Lệnh `grammar:clause:corpus` dành cho người chuẩn bị đề xác nhận.
- [Phân biệt nghĩa](experiments/clause-competition/README.md) dùng `grammar:competition:*` để so A/R/L/D/M/DM. [Kết quả phát triển](../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-competition-evaluation.md) giữ riêng điểm theo cặp và trên đoạn đọc.

Trong hồ sơ lịch sử, v1, v2, v3 lần lượt chỉ đợt đo ban đầu, đợt so tín hiệu và đợt so kiến trúc. Lệnh cũ `grammar:v2:*` và `grammar:v3:*` đổi tiền tố tương ứng thành `grammar:pattern:*` và `grammar:contextual:*`. Có thể truyền lại đường dẫn tệp cũ mà không đổi dữ liệu. Báo cáo mới thêm `methods` ánh xạ mã sang tên. Khi đủ điều kiện chấm, `decision.selected` ghi tên phương pháp. Tên `contextualBytes` thay cho `extraV3Bytes` trong bảng chi phí. Đường dẫn mặc định của bốn trang so sánh là `dist/pattern.html`, `dist/contextual.html`, `dist/clause.html` và `dist/competition.html`.

[Kết quả theo mệnh đề](../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-evaluation.md) chỉ đo trên dữ liệu phát triển đã mở.

## Dùng chung từ điển Anh–Việt

[So sánh bốn phương pháp](experiments/dictionary/README.md) dùng `grammar:dictionary:export`, `grammar:dictionary:run` và `grammar:dictionary:bench` để xuất chỉ mục, chấm điểm và đo chi phí. [Báo cáo phát triển](../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-dictionary-evaluation.md) tách kết quả trên câu, đoạn tự nhiên và lượt chỉ bổ sung động từ. Chưa tích hợp vào ứng dụng.

## Xem thử

Chạy từ thư mục gốc của repo.

```sh
bun run grammar:preview
bun run grammar:browser
```

Mở đường dẫn `file://` do lệnh đầu in ra. Tệp `packages/grammar/dist/passage-card.html` đã nhúng bộ nhận diện và dữ liệu. Trang mở ở tab **Ngữ pháp** của đoạn văn mẫu. Chọn một ghi chú bằng chuột hoặc dùng Tab và phím cách. Dùng phím mũi tên trái và phải trên thanh tab để đổi nội dung. Chọn **Tự nhập** để thử đoạn tiếng Anh khác, chẳng hạn `Has she eaten yet? I’ve gone. I’ve gone.` Bản dịch và từ vựng chỉ có sẵn cho các mẫu. Mở trực tiếp [HTML nguồn](../../docs/prototype/passage-card-prototype.html) sẽ chạy bản minh họa tĩnh.

Lệnh thứ hai dựng lại trang và thử tương tác ở 320 và 1.280 px. Nếu cần, đặt `CHROME_BIN` trỏ tới Chrome hoặc Chromium cục bộ.

## Dữ liệu và vị trí

[analyzeGrammar](src/index.ts) trả về danh sách `{conceptId, pattern, explanation, spans}`, có thể rỗng. Mỗi khoảng `[start, end)` dùng chỉ số UTF-16 trên `text.trim().normalize('NFC')` dài tối đa 2.000 đơn vị. Giữ cả khoảng trắng bên trong câu. Cùng một cụm lặp lại ở hai vị trí cho hai kết quả riêng.

- Câu hỏi tách phần trợ động từ khỏi vị ngữ nếu có chủ ngữ xen giữa. Ví dụ `Has she eaten yet?` có hai khoảng `[0, 3)` và `[8, 13)`. Dạng rút gọn của trợ động từ bắt đầu từ dấu nháy. Cụm chỉ tồn tại giữ cả `there` và `be`.
- Cụm hoàn thành tiếp diễn thay thế nhãn hoàn thành chung tại cùng trợ động từ. Bị động hoàn thành giữ cả phân từ sau `been`. Bị động với động từ khuyết thiếu kết thúc ở quá khứ phân từ.
- Mệnh đề thời gian giữ từ `as` đến hết mệnh đề. `turn` đi tới hết tính từ. Cụm mục đích giữ động từ và tân ngữ trực tiếp, bỏ phần bổ nghĩa theo sau. Nhượng bộ hay tương phản chỉ tô từ nối. Cách thức giữ cả `that` hoặc `in which` nếu có sau `the way`.
- Thói quen quá khứ bắt đầu ở `use(d)`. Cụm chỉ sự quen thuộc bắt đầu ở `be` đã chia, kết thúc ở danh ngữ hoặc động từ đuôi -ing. `too … to` kết thúc ở động từ nguyên mẫu.

[Manifest](data/manifest.json) lưu phiên bản dữ liệu và định dạng. [Quy tắc](data/en/rules.json) ghép từ kích hoạt với hàm nhận diện cùng ID, kết hợp [dữ liệu hình thái và ngữ cảnh](data/en/lexicon.json) cùng [lời giải thích tiếng Việt](locales/vi/). Muốn thử sửa một câu giải thích, giữ biến `{phrase}`, sửa bản sao dữ liệu và gọi `createAnalyzer(copy)`. Dùng lại `createAnalyzer()` để quay về bộ gốc. [Kiểm thử](tests/analysis.test.ts) thực hiện cả hai bước. Sau khi sửa tệp JSON trên đĩa, cập nhật phiên bản dữ liệu và chạy lại lệnh dựng trang.

## Đo lường

```sh
bun test packages/grammar/tests
bun run grammar:score
bun run grammar:score packages/grammar/evaluation/cases.json --json
bun run grammar:score packages/grammar/evaluation/passages.json --json
bun run grammar:bench
```

[160 ca phát triển](tests/development.json) đã được gán nhãn trước khi viết quy tắc. Nhóm `probe-1` đến `probe-36` giữ nguyên 36 ca thăm dò từ bản `1a6f12c`. Hai ca trùng văn bản vẫn có mục tiêu khác nhau. Cả hai đều ghi đủ nhãn thời gian và thay đổi trạng thái. Ca `probe-19` loại nhãn tương phản và ghi nhận hiện tại hoàn thành. Các câu còn lại do nhóm thử nghiệm tự soạn.

Lệnh chấm nhận một mảng JSON. Mỗi ca có `id` riêng, `text`, `expected` gồm mọi lần xuất hiện với `conceptId` và `spans`. `target` xác định nhóm đang kiểm tra và `domain` mô tả loại văn bản. `expected: []` là câu không có ghi chú. Khi có `target`, mọi ca không có nhãn đó trong đáp án là ca loại trừ cho nhóm, kể cả khi có nhãn khác.

Bảng chính đếm từng lần xuất hiện. Cột `hits` đếm ca dương khớp đủ các lần xuất hiện của nhóm mục tiêu. `falseAlarms` đếm ca loại trừ có ít nhất một dự đoán nhầm nhóm. Điểm không có mẫu số hiển thị `null`. Bảng đối chứng chỉ đo sự hiện diện của nhóm mục tiêu trên bốn nhóm chung với core cũ, gộp hai dạng hiện tại hoàn thành. Ghi chú chung của core cũ được bỏ qua.

Để rà nghĩa, xuất `--json` và đọc `cases[].predictions` cùng câu gốc. Có thể chấm lại với `--reject=review.json` chứa mảng các dự đoán sai nghĩa, mỗi phần tử có `id` ca, `index` của dự đoán tính từ 0 và `reason`. Một dự đoán trùng vị trí nhưng sai nghĩa sẽ tính cả một dự đoán sai và một đáp án bỏ sót. Đối chứng với core cũ chỉ đo sự xuất hiện tự động. Sau khi dùng ca đánh giá để chỉnh quy tắc, cần bộ mới cho lần đo tiếp theo.

Lệnh đo thời gian chạy hai tiến trình Bun riêng, cùng đầu vào và không gọi dịch vụ dịch. Đo thời gian nhập mô-đun, bộ nhớ RSS của cả tiến trình và p50/p95 theo micro giây sau khởi động. Core cũ còn tính số từ, cấp độ và từ khóa. Phần thử nghiệm chỉ tính ghi chú ngữ pháp.
