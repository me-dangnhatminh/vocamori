# So sánh các phương pháp khớp mẫu trên máy

[AC-002-30 và kế hoạch so sánh](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-v2.md) giới hạn thử nghiệm ở bản xem trước. A gọi thẳng [bộ nhận diện pattern](../../src/index.ts) ở `411859c` với dữ liệu 0.1.0. B (`pattern-pos`) bổ sung nhãn từ loại. C (`pattern-syntax`) dùng thêm quan hệ phụ thuộc. Dừng thử nghiệm bằng cách dùng lại [các lệnh pattern](../../README.md). Không cần thay đổi ứng dụng hay dữ liệu phát hành.

Xem [cách chấm hai tập mới, rà nghĩa và mở thẻ so sánh](evaluation/README.md).

## Tái lập

Chạy từ gốc repo. Máy đo dùng Linux x86-64, Bun 1.4.5, CPython 3.12.3 và uv 0.13.9. Thư mục tạm giữ môi trường riêng. Lần cài đặt cần mạng để tải các gói. Các lệnh phân tích sau đó chỉ truyền văn bản qua luồng chuẩn trên máy.

```sh
pattern=packages/grammar/experiments/pattern
env_dir=$(mktemp -d)
uv venv --python 3.12.3 "$env_dir/venv"
export GRAMMAR_PYTHON="$env_dir/venv/bin/python"
uv pip sync --python "$GRAMMAR_PYTHON" "$pattern/requirements.txt"
uv pip check --python "$GRAMMAR_PYTHON"
(cd "$pattern" && sha256sum -c frozen.sha256)
bun test --timeout 60000 "$pattern/inference.test.ts" packages/grammar/tests
bun run grammar:pattern:regression
printf '%s\n' '[{"id":"demo","text":"Have the children in the red car ever visited?"}]' | bun run grammar:pattern:infer
bun run grammar:pattern:bench > "$env_dir/cost.json"
```

[Danh sách phiên bản](requirements.txt) ghim 42 gói, gồm spaCy 3.8.11 và trọng số tiếng Anh [en_core_web_sm 3.8.0](https://github.com/explosion/spacy-models/releases/tag/en_core_web_sm-3.8.0). Tệp cài đặt mô hình có SHA-256 trong URL. [Worker](worker.py) kiểm tra lại phiên bản và SHA-256 của từng tệp trọng số `tok2vec`, `tagger`, `parser` khi khởi động. [Danh sách SHA-256](frozen.sha256) khóa mã suy luận, môi trường và các tệp pattern dùng chung trước khi chạy đề mới.

Thông tin `METADATA` của spaCy và tệp `LICENSE` đi kèm mô hình ghi giấy phép MIT. Giữ thông báo bản quyền khi sao chép. Xem thêm `LICENSES_SOURCES` trong thư mục mô hình cho OntoNotes, ClearNLP và WordNet. Thử nghiệm chỉ chạy trọng số cài tại máy. Repo không chứa môi trường Python, mô hình hoặc dữ liệu huấn luyện.

## Đầu vào và kiểm soát tín hiệu

[CLI](infer.ts) đọc stdin hoặc đường dẫn JSON làm đối số đầu tiên. Mỗi phần tử chỉ có `id` chuỗi duy nhất và `text`. Lệnh trả mảng theo đúng thứ tự, mỗi phần tử gồm `id` và ba danh sách `A`, `B`, `C` theo [định dạng Note và vùng tô của pattern](../../README.md). Đầu vào chứa đáp án, ID trùng hoặc hơn 2.000 đơn vị UTF-16 sau khi chuẩn hóa bị từ chối.

- [Bộ chuyển đổi](model.ts) dùng `trim().normalize('NFC')`, từ và câu của [pattern](../../src/tokens.ts). Mỗi câu tạo một `Doc` với ranh giới đã cố định. Python đọc lại từ theo thứ tự trên văn bản có nguyên khoảng trắng, đổi vị trí điểm mã sang UTF-16. TypeScript kiểm tra từng vị trí đầu, cuối và chuỗi cắt ra.
- Cả hai tiến trình chạy `tok2vec → tagger → attribute_ruler` trên CPU. B loại `parser` khi nạp và từ chối kết quả có trường quan hệ. C chạy `parser` sau khi gắn nhãn. Cả hai bỏ NER, phân đoạn câu của mô hình và lemmatizer. Ba biến môi trường giới hạn OpenBLAS, MKL và OpenMP ở một luồng.
- Nếu từ hoặc nhãn khác nhau, B và C cùng dùng kết quả A cho câu đó. Trường `fallback` ghi một lý do cho mỗi câu quay về A, theo thứ tự, cách nhau bằng dấu phẩy. Các giá trị gồm `alignment`, `pos-mismatch`, `missing`, `timeout` và `model`. Khi cả hai bước gặp lỗi trên cùng câu, ghi lỗi của B trước. Mất tiến trình hoặc hết hạn 15 giây sẽ ngừng dùng tiến trình đó cho phần còn lại của lần chạy. Kiểm tra các lần quay về A trước khi đọc điểm.
- [Kiểm thử](inference.test.ts) dùng cả nhãn giả lập và mô hình thật. Khi thiếu `GRAMMAR_PYTHON`, hai bài tích hợp được bỏ qua. Với môi trường trên, sáu bài kiểm thử suy luận và [bộ kiểm thử chung](../../tests/) đều đạt. [Hồi quy](regression.ts) so sánh toàn bộ nội dung từng ghi chú khi tắt POS của B và quan hệ của C, kể cả lời giải thích, thứ tự và vùng tô rời.

### Tín hiệu có thể thay đổi kết quả

[Các quy tắc](signals.ts) dùng lại bộ phát hiện, danh sách từ, mẫu tiếng Việt và quy tắc ưu tiên của A. Không bổ sung từ điển. Vòng tạo ghi chú mô phỏng cách ghép của `pattern` để giữ mã đối chứng nguyên trạng. Bảng dưới mô tả lý do của từng thay đổi.

| Nhóm                                     | B dùng từ loại                                                                           | C dùng quan hệ                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Hiện tại hoàn thành và tiếp diễn         | Thử thêm VBN khi có dấu hiệu tân ngữ, phân biệt tính từ trước danh từ và VBG sau `been`. | Loại phân từ bổ nghĩa danh từ, kiểm tra bổ ngữ sau `been`, nối trợ động từ với phân từ khi chủ ngữ dài xen giữa.     |
| Tồn tại, thay đổi trạng thái, tương phản | Dùng EX với danh ngữ, động từ `turn` với tính từ và `yet` là liên từ CC.                 | Giữ B.                                                                                                               |
| Mục đích                                 | Mở rộng nguyên mẫu VB và kết thúc ở đại từ tân ngữ.                                      | Kiểm tra mệnh đề quan hệ, trạng ngữ và bổ ngữ của động từ chính. Dùng tân ngữ trực tiếp để chỉnh điểm cuối.          |
| Thói quen và sự quen thuộc               | Dùng VB sau `to`, VBD hoặc câu đảo với danh ngữ, giới từ IN trước danh ngữ hay VBG.      | Loại trường hợp `used` bổ nghĩa cho danh từ, có dấu hiệu mệnh đề hữu hạn thứ hai hoặc tân ngữ là danh từ đứng trước. |
| Bị động khuyết thiếu                     | Giữ A.                                                                                   | Kiểm tra động từ chi phối chung của chủ ngữ bị động, trợ động từ và `be` khi câu hỏi có chủ ngữ xen giữa.            |
| `too … to`                               | Mở rộng động từ nguyên mẫu VB.                                                           | Giữ B.                                                                                                               |
| `as` thời gian và `the way`              | Giữ A.                                                                                   | Giữ B.                                                                                                               |

## Kết quả hồi quy trên dữ liệu đã thấy

Các số trong bảng lần lượt là khớp đúng / báo nhầm / bỏ sót theo ID và vùng tô, trước khi rà nghĩa. [Bộ chấm pattern](../../scripts/score.ts) ghép theo từng ca. Hai câu trùng văn bản vẫn được chấm riêng. Cột cuối đếm ca trước đúng hoàn toàn và sau đó sai, theo thứ tự A → B và B → C.

| Tập               | A             | B           | C           | Ca bị mất |
| ----------------- | ------------- | ----------- | ----------- | --------- |
| 160 ca phát triển | 80 / 0 / 0    | 80 / 0 / 0  | 80 / 0 / 0  | 0 / 0     |
| 240 câu           | 115 / 10 / 16 | 129 / 8 / 2 | 130 / 4 / 1 | 0 / 0     |
| 30 đoạn           | 38 / 0 / 8    | 42 / 0 / 4  | 44 / 0 / 2  | 0 / 0     |

Trên 240 câu, B khớp thêm 14 lần và giảm 2 báo nhầm so với A. C khớp thêm 1 lần và giảm 4 báo nhầm so với B. Trên 30 đoạn, B khớp thêm 4 lần, C khớp thêm 2 lần, gồm hai lần xuất hiện của cùng một câu hỏi bị động trong một đoạn phụ đề.

Không có câu quay về A hoặc khác nhãn giữa B và C trong 430 ca. Trường `changes` của lệnh hồi quy ghi lại 19 lượt thay đổi trên tập câu và 4 lượt trên tập đoạn. Mỗi lượt ghi ID, văn bản, kết quả và số lỗi còn lại sau khi thêm tín hiệu. Cả 23 lượt đều không còn báo nhầm hoặc bỏ sót theo ID và vùng tô. B và C đều khôi phục phương án liền trước khi tắt tín hiệu tương ứng. Đây là dữ liệu dùng khi viết quy tắc. Kết quả trên tập này chưa chứng minh khả năng tổng quát hóa.

C loại được nhãn hoàn thành ở `have heated floors`, nhưng mô hình vẫn phân tích `has faded patches` như một hành động. Nó cũng coi `finding` là động từ chính sau `His only concern has been`. Vì thế C vẫn bỏ sót nhãn hoàn thành đơn ở câu đó. Cả ba phương án còn có thể gán sai nghĩa thời gian cho `as` hoặc mức độ cho `only too happy`.

## Chi phí

[Phép đo](benchmark.ts) chạy mỗi phương án trong một tiến trình Bun riêng. B và C mỗi phương án còn duy trì một tiến trình Python. Tại mọi thời điểm chỉ có một yêu cầu đang được xử lý trên cả ba phương án. Mỗi vòng xoay thứ tự ABC, BCA, CAB. Đo 10 lần từ trước khi tạo tiến trình mới tới khi đọc xong ghi chú cho 100 ký tự đầu của đoạn lặp. Sau đó giữ tiến trình sống, làm nóng 40 lần và đo 300 lần cho mỗi tổ hợp phương án, loại văn bản và độ dài.

Ba chuỗi lặp lấy từ [bài đo pattern](../../scripts/benchmark.ts). Mẫu `natural` ghép liên tiếp các [đoạn pattern do nhóm soạn](../../evaluation/passages.json) theo thứ tự có sẵn để tránh lặp chuỗi ngắn. Mỗi mẫu lấy 100, 500 hoặc 2.000 đơn vị UTF-16. Đổi khoảng trắng cuối thành dấu chấm nếu cần giữ đúng độ dài sau khi trim.

Sau khi làm nóng, độ trễ đo từ khi gửi JSON đến khi đọc xong ghi chú, gồm tách từ, trao đổi với Python, gắn nhãn, phân tích và áp dụng quy tắc. Không dùng bộ nhớ đệm kết quả hoặc nhãn tính sẵn. Lỗi suy luận làm dừng phép đo. CPU dùng chênh lệch thời gian CPU tích lũy của Bun và Python trong 300 lần đo. RSS là đỉnh tích lũy từng tiến trình đến hết cấu hình đó. Tổng hai đỉnh là cận trên của RSS đồng thời. Không cộng tiến trình điều phối phép đo vào CPU và RAM của bộ nhận diện.

### Kết quả đo

[Dữ liệu đo](cost.json) trên Intel Core i7-1185G7 gồm 30 lần khởi động và 10.800 lượt đo sau khi làm nóng. Mỗi cấu hình trong số 36 cấu hình có 300 lượt đo. Phân vị lấy theo thứ hạng làm tròn lên nên p95 khởi động là lần chậm nhất trong mỗi nhóm 10 lần. Ba phương án cùng dùng 15.835 byte JSON. B và C dùng chung mô hình 15.231.350 byte trên đĩa, chưa tính môi trường Python.

| Phương án | Khởi động p50 / p95 (ms) | RSS đỉnh Bun (MiB) | RSS đỉnh Python (MiB) | Tổng hai đỉnh (MiB) |
| --------- | -----------------------: | -----------------: | --------------------: | ------------------: |
| A         |          24,836 / 47,377 |              57,47 |                     — |               57,47 |
| B         |        720,228 / 950,699 |              70,63 |                129,31 |              199,94 |
| C         |      795,425 / 1.255,670 |              70,75 |                129,99 |              200,74 |

Với mẫu `natural` sau khi làm nóng, mỗi ô độ trễ ghi p50 / p95. Cột cuối ghi giây CPU cho 1.000 đoạn theo thứ tự A / B / C.

| Đơn vị UTF-16 |        A (ms) |          B (ms) |          C (ms) |   Giây CPU / 1.000 đoạn |
| ------------: | ------------: | --------------: | --------------: | ----------------------: |
|           100 | 0,301 / 0,442 |   3,785 / 7,726 |   4,777 / 8,911 |   0,256 / 4,506 / 5,726 |
|           500 | 0,452 / 0,581 |  7,466 / 10,061 |  9,092 / 12,012 |   0,425 / 7,850 / 9,519 |
|         2.000 | 0,929 / 1,477 | 28,869 / 55,319 | 33,679 / 56,906 | 1,301 / 32,888 / 37,781 |

Ở độ dài 2.000, chuỗi toàn dấu câu và khoảng trắng đẩy p95 của B lên 208,896 ms và C lên 223,667 ms. A mất 0,938 ms ở cùng phân vị. Mỗi cấu hình dùng lại một chuỗi cố định, nên các phân vị phản ánh độ biến thiên giữa các lượt chạy trên máy này.

Chưa có ngân sách p95 hoặc RAM, mức tải đích hay cấu hình triển khai. Với một yêu cầu đồng thời cần duy trì một tiến trình cho A hoặc hai cho B hay C. B và C cần có Python và mô hình nếu chạy ngoài thử nghiệm. Không quy đổi sang tiền hoặc suy ra số tiến trình cho mức tải khác.
