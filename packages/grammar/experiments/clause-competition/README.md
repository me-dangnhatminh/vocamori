# Clause Competition trên Passage Card

[Thử nghiệm](../../../../docs/superpowers/plans/2027-01-02-grammar-clause-competition.md) chạy ngoại tuyến, tách khỏi ứng dụng. [Báo cáo phát triển](../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-clause-competition-evaluation.md) dùng nhãn cũ. Chưa mở đợt xác nhận độc lập.

## Cách đọc

- A là [khớp mẫu](../../src/index.ts), R là [ngữ cảnh](../contextual/engine/index.ts), L là [Clause](../clause/engine/index.ts) đã khóa. Xem [mã phương pháp](methods.ts).
- D xét các cách hiểu của [use(d) to](engine/used.ts), [hoàn thành](engine/perfect.ts) và [way, as, but, though](engine/discourse.ts). M bổ sung [bằng chứng từ loại](morphology.md) cho Clause. DM bật cả hai. Chỉ M và DM có thể thay đổi `turn-change`. Bốn cấu trúc còn lại giữ nguyên kết quả L.
- [Bộ điều phối](engine/index.ts) thu thập ứng viên trước khi lọc. [Bộ chọn](engine/resolve.ts) chỉ quyết định khi có đúng một cách hiểu được quan hệ ngữ pháp ủng hộ và không bị phản bác. Một nghĩa có `conceptId: null` giải thích tại sao loại. `selected: null` ghi nhận chưa phân xử được. Nếu luật trả mảng rỗng, giữ quyết định cũ. [Bộ dựng](engine/render.ts) kiểm tra khoảng và tạo lời giải thích tiếng Việt. Không dựng được thì lưu `spanError`.
- [Suy luận](infer.ts) chỉ nhận mảng `{id,text}`. Dùng [quy ước vị trí](../../README.md#dữ-liệu-và-vị-trí). Tệp dự đoán có sáu mảng ghi chú. Dấu vết riêng ghi các quyết định cạnh tranh của D và DM. L và M không xét cạnh tranh nên hai mảng tương ứng trống.

## Chạy lại trên dữ liệu đã mở

Từ gốc kho mã, [tái hiện Clause](../clause/README.md#chạy-lại-trên-dữ-liệu-đã-mở) một lần để có các tập cũ và dự đoán đã khóa. Bước tái hiện có dùng spaCy. Sau đó sáu phương pháp ở đây chỉ cần Bun. Dừng khi có lỗi.

```sh
root=$PWD
x=packages/grammar/experiments/clause-competition
p=.tmp/grammar-pattern
c=.tmp/grammar-contextual
l=.tmp/grammar-clause
out=.tmp/grammar-competition
mkdir -p "$out"
(cd "$x" && sha256sum -c frozen.sha256 && sha256sum -c protocol.sha256)
bun run grammar:competition:corpus > "$out/audit.json"
env -u GRAMMAR_PYTHON bun run grammar:competition:infer "$c/inputs.json" "$out/traces.json" > "$out/predictions.json"
bun run grammar:competition:infer "$c/inputs.json" > "$out/no-trace.json"
cmp "$out/predictions.json" "$out/no-trace.json"
bun run grammar:competition:regression "$p" "$c" "$l" > "$out/regression.json"
bun run grammar:competition:score "$c/answers.json" "$out/predictions.json" - "$out/traces.json" > "$out/result.json"
(cd "$out" && sha256sum -c "$root/$x/development.sha256")
bun run grammar:competition:review "$c/answers.json" "$out/predictions.json" "$out/review.html"
bun run grammar:competition:replay "$c/answers.json" "$out/predictions.json" "$out/replay.html" "$out/traces.json"
bun run grammar:browser "$out/replay.html"
bun run grammar:competition:bench > "$out/cost.json"
```

Mở `replay.html` để xem các văn bản DM và L cho ghi chú khác nhau. Có thể đổi cặp so sánh hoặc mở toàn bộ. Bỏ đối số dấu vết để chỉ xem ghi chú. Các tệp HTML chứa văn bản gốc, chỉ dùng cục bộ. Người rà nghĩa mở phiếu riêng. Để dừng thử nghiệm, dùng lại [các lệnh Clause](../clause/README.md).

[Hồi quy](regression.ts) kiểm tra dữ liệu mở, ba đối chứng, các cấu trúc giữ nguyên và tính nhất quán khi bật dấu vết. [Câu thăm dò](probes.ts) không tính vào điểm. [Chi phí Linux](cost.json) phụ thuộc máy. [Đo thời gian](benchmark.ts) bao gồm truyền kết quả giữa các tiến trình.

## Quy trình cho người giữ đề mới

1. Thống nhất [hướng dẫn gán nhãn](annotation-guide.md). Theo [quy trình Clause](../clause/README.md#chuẩn-bị-xác-nhận-độc-lập), tách tác giả, dự án, tác phẩm và họ câu khỏi dữ liệu mở. Chuẩn bị `items.json` trong thư mục riêng `$new` với 240 cặp và 360 đoạn từ 120 nguồn. Chạy `bun run grammar:competition:corpus audit "$new" "$p" "$c"`. Rà gần trùng và phát riêng `reading.json` cho hai người đọc.
2. Chuẩn bị `first.json`, `second.json`, `adjudication.json` và `provenance.json` như Clause. Ghi riêng [nhãn từ loại](evaluation/protocol.ts) đã phân xử trong `lexical.json`. Mỗi ID ánh xạ sang mảng `{conceptId,trigger,target,pos,known,inflected,alternatives}` cho tám cấu trúc, kể cả vị trí loại trừ. Mảng trống khi không có vị trí liên quan. Ghi từ kích hoạt và từ đích theo khoảng token, từ loại theo ngữ cảnh, các nghĩa cạnh tranh và lý do loại. Xác định `known` theo từ loại đúng trong từ điển gốc trước khi xem dự đoán. Đánh dấu `inflected` riêng vì có thể giao với cả hai nhóm. Chỉ xác nhận thêm `guideAgreed` và `lexicalVerified` trong hồ sơ nguồn khi đã kiểm tra.
3. Chạy `bun run grammar:competition:corpus lock "$new" "$p" "$c"`. Giữ kín đáp án và phiếu. Chuyển riêng `inputs.json` và `lock.json` sang thư mục trống `$run`. Chạy một lần `bun run grammar:competition:corpus run "$run"`. Lưu nguyên `started.json`, `predictions.json`, `traces.json`, `receipt.json` và chuyển về `$new` trước khi mở đáp án. [Công cụ](intake.ts) từ chối ghi đè.
4. Dùng lệnh `review` như trên với dữ liệu mới. Hai người đọc độc lập hoàn tất [phiếu và rà bỏ sót](../clause/evaluation/README.md#rà-nghĩa-và-kiểm-tra-bỏ-sót), kể cả kết quả trống. Gộp phiếu bằng `bun run grammar:competition:review "$new/answers.json" "$new/predictions.json" "$new/decisions.json" "$one" "$two" "$tie"`. Bỏ đối số cuối khi không có bất đồng. Ghi nhận `independentReviews` và `omissionsVerified` trong `attestation.json`.
5. Chạy `bun run grammar:competition:corpus confirm "$new" "$p" "$c"` rồi `bun run grammar:competition:score "$new/answers.json" "$new/predictions.json" "$new/decisions.json" "$new/traces.json" "$new/evidence.json"`. Mã kiểm tra phát hiện thay đổi tệp. Người giữ đề chịu trách nhiệm xác minh tính độc lập, trình tự, quyền sử dụng và nội dung khai báo.

[Báo cáo](evaluation/report.ts) tách kết quả trước và sau rà, khoảng tin cậy ghép cặp và các trường hợp được hoặc mất ghi chú. `sets.cases.pairs.outcomes` ghi thay đổi từng cặp. `lexical`, `known`, `inflected` chỉ xét đúng cấu trúc tại từ kích hoạt đã đánh dấu, kể cả khi vùng tô thiếu từ đích. Thiếu nhãn hoặc mẫu số thì chỉ số tương ứng là `null`. Chỉ [xét chọn DM](evaluation/gates.ts) khi đủ hồ sơ xác nhận. Không chọn từng nhóm theo điểm đã xem.
