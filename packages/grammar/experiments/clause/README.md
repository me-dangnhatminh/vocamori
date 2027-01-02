# Nhận diện theo mệnh đề trên Passage Card

[Thử nghiệm Clause](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-clause.md) giữ 12 cấu trúc, thay cách giải quyết cụm chỉ mục đích và thì hiện tại hoàn thành. [Bộ nhận diện](engine/README.md) chọn vai trò và nghĩa trước khi dựng vùng tô. [Kết quả phát triển](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-evaluation.md) dùng dữ liệu đã xem. Chưa chạy đề xác nhận độc lập.

## Chạy lại trên dữ liệu đã mở

Dùng Bun và [môi trường Python của nhóm khớp mẫu](../pattern/README.md#tái-lập) từ gốc kho mã, giữ biến `GRAMMAR_PYTHON`. Để chạy riêng `clause` chỉ cần [Bun](engine/README.md#cách-chạy). Dùng thư mục trống cho mỗi lần chạy. Nếu đã có đủ dữ liệu cũ thì bỏ hai dòng `prepare.py` và kiểm tra lại mã băm. Có thể thay `--download` bằng `--raw` kèm đường dẫn đến bản nguồn đã lưu của từng đợt. Xem [khớp mẫu](../pattern/evaluation/README.md) và [ngữ cảnh](../contextual/README.md) về nguồn, quyền sử dụng và lịch sử Git cần thiết.

```sh
root=$PWD
exp=packages/grammar/experiments
p=.tmp/grammar-pattern
c=.tmp/grammar-contextual
out=.tmp/grammar-clause
mkdir -p "$out"
(cd "$exp/clause" && sha256sum -c frozen.sha256 && sha256sum -c protocol.sha256)
(cd "$exp/pattern" && sha256sum -c frozen.sha256)
(cd "$exp/contextual" && sha256sum -c frozen.sha256 && sha256sum -c protocol.sha256)
python3 -B "$exp/pattern/evaluation/prepare.py" "$p" --download
python3 -B "$exp/contextual/corpus/prepare.py" "$c" --download
(cd "$p" && sha256sum -c "$root/$exp/pattern/evaluation/dataset.sha256")
(cd "$c" && sha256sum -c "$root/$exp/contextual/corpus/dataset.sha256")
bun run grammar:clause:infer "$c/inputs.json" "$out/traces.json" > "$out/predictions.json"
bun run grammar:clause:infer "$c/inputs.json" > "$out/no-trace.json"
cmp "$out/predictions.json" "$out/no-trace.json"
bun run grammar:clause:score "$c/answers.json" "$out/predictions.json" - "$out/traces.json" > "$out/result.json"
bun run grammar:clause:review "$c/answers.json" "$out/predictions.json" "$out/review.html"
bun run grammar:clause:replay "$c/answers.json" "$out/predictions.json" "$out/replay.html" "$out/traces.json"
bun run grammar:browser "$out/replay.html"
bun run grammar:clause:regression "$p" "$c" > "$out/regression.json"
(cd "$out" && sha256sum -c "$root/$exp/clause/development.sha256")
bun run grammar:clause:bench > "$out/cost.json"
```

Dừng khi có lỗi. [Bộ chạy](infer.ts) chỉ nhận mảng gồm `id` và `text`. Ba phương pháp dùng cú pháp chia sẻ kết quả phân tích. Khi lỗi, C dùng A, S dùng R và Y dùng L tại câu bị ảnh hưởng. Kiểm tra `fallback` trước khi đọc điểm. Không đưa dấu vết hay văn bản vào ứng dụng. Tệp HTML tự chứa văn bản và dự đoán, chỉ dùng cục bộ.

- Mở `replay.html` để đổi giữa [sáu phương pháp](../shared/methods.ts), lọc văn bản khác nhau, xem câu cùng cặp và căn cứ chọn hoặc bỏ qua. Mặc định so `clause` với `contextual`. Bỏ đối số dấu vết cuối nếu chỉ cần đối chiếu kết quả. Người rà nghĩa chỉ mở phiếu riêng theo [hướng dẫn chấm](evaluation/README.md).
- [Hồi quy](regression.ts) tách các bước chọn nghĩa, dựng khoảng và giải thích. `transitions` lưu các vị trí khớp thêm và mất ở từng bước. 126 lượt thăm dò chỉ kiểm tra tính nhất quán. [Phép đo Linux](benchmark.ts) lưu p50, p95, CPU, RSS, kích thước dữ liệu và ảnh hưởng của dấu vết. Thời gian thay đổi theo máy nên được ghi [riêng](cost.json).
- Chạy `bun run --filter '@vocamori/grammar' test` có và không có `GRAMMAR_PYTHON`. Để quay lại phương pháp cũ, dùng các [lệnh đối chứng](../../README.md#phương-pháp-nhận-diện).

## Chuẩn bị xác nhận độc lập

Chỉ người phụ trách dữ liệu thao tác trên thư mục riêng. Trước khi thu thập cần thống nhất [quy ước còn mở](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#20-open-questions), lưu biên bản và đối chiếu danh mục tác giả, tác phẩm, loạt phụ đề, dự án và họ câu với lịch sử đã mở. Không chia sẻ đề với người viết luật. Đây là hướng dẫn cho đợt tới.

1. Trong `$new`, chuẩn bị `items.json` theo [kiểu Item](evaluation/protocol.ts), bỏ `expected` và `exclude`. Mỗi dòng có mã ngẫu nhiên không tiết lộ nguồn hoặc nhóm, `text` NFC đã bỏ khoảng trắng hai đầu và `cluster` chung cho các nguồn liên quan. Câu đối chiếu có `target`, `pair`, `intent`, `relation` thuộc `flip|positive|negative` và `lengthClass` thuộc `short|embedded` cho hai nhóm trọng tâm. Đoạn đọc có `source` và `domain` thuộc `prose|subtitles|technical`.
2. Chạy `bun run grammar:clause:corpus audit "$new" "$p" "$c"`. [Bộ kiểm tra](corpus.ts) chặn văn bản trùng sau chuẩn hóa, cho phép khác dấu câu trong cùng cặp. `similarities.json` liệt kê cặp ID có hệ số Jaccard từ 0,2 giữa hai tập cụm năm từ. Rà thủ công cả cách diễn đạt lại, văn bản ngắn và quan hệ giữa nguồn. Chỉ chuyển `reading.json` đã xáo thứ tự cho hai người gán nhãn độc lập.
3. Mỗi tệp `first.json`, `second.json` có `reader` riêng và `labels` ánh xạ mọi ID sang `{expected, exclude?}`. Mỗi nhãn phải có `conceptId`, `trigger`, `spans`, `sense`, `required`, `avoid`. Dùng khoảng nửa mở UTF-16 `{start,end}`. Ghi lý do `exclude` khi không có nhãn hoặc thiếu nhãn đích. `adjudication.json` chỉ chứa các ID bất đồng với kết quả cuối và `reason` cho từng ID. Nếu đồng thuận toàn bộ thì ghi `{}`.
4. Trong `provenance.json`, khai báo `sources` với `id`, `origin`, `rights`, `sampling`, SHA-256 tệp gốc ở `sha256` và ba SHA-256 của văn bản UTF-8 theo thứ tự ở `excerpts`. Ghi nhận xét cho từng khóa từ `similarities.json` vào `similarityReview`. Chỉ xác nhận `independentLabels`, `labelsAdjudicated`, `sourcesVerified` khi đã kiểm tra thực tế. Chạy `bun run grammar:clause:corpus lock "$new" "$p" "$c"`. Lưu riêng `answers.json` và `lock.json` trước khi chuyển duy nhất `inputs.json` cho người chạy.
5. Chạy một lần lệnh suy luận như trên với đầu vào mới. Lưu dự đoán thô và dấu vết trước khi mở đáp án. Làm theo [quy trình chấm và phân xử](evaluation/README.md), lưu xác nhận `independentReviews`, `omissionsVerified` trong `attestation.json`. Chạy `bun run grammar:clause:corpus confirm "$new" "$p" "$c"` để đối chiếu mã, nhãn, nguồn, đầu vào và dự đoán. Truyền `evidence.json` vào cuối lệnh chấm đã rà. Các mã kiểm tra giúp phát hiện tệp thay đổi. Người phụ trách vẫn phải xác minh tính độc lập, quyền sử dụng, thời điểm khóa và mẫu nguồn.
