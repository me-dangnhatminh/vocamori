# Chọn nghĩa và dựng ghi chú theo ngữ cảnh

[Kế hoạch](../../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-v3.md) giới hạn thử nghiệm ở máy cục bộ. [Danh sách SHA-256](../frozen.sha256) khóa mã suy luận, dữ liệu theo ngữ cảnh, [mô hình và cấu hình nhóm khớp mẫu](../../pattern/README.md) cùng các tệp dùng chung của `pattern`. Chưa hoàn tất hai lượt rà nghĩa độc lập và phân xử cho đợt so sánh khớp mẫu. Chỉ dùng điểm dưới đây để kiểm tra hồi quy. Giữ nguyên đáp án cũ.

## Chạy từ gốc repo

Dùng môi trường `GRAMMAR_PYTHON` của [nhóm khớp mẫu](../../pattern/README.md#tái-lập). Bước hồi quy cần `answers.json` đủ 540 văn bản theo [hướng dẫn chuẩn bị](../../pattern/evaluation/README.md). Có thể truyền thư mục khác làm đối số cho `regression.ts`. [59 câu thăm dò đã xem](probes.json) chỉ chứa ID và văn bản. Chỉ lệnh hồi quy đọc tệp này.

```sh
contextual=packages/grammar/experiments/contextual
(cd "$contextual" && sha256sum -c frozen.sha256)
bun test --timeout 60000 "$contextual/inference.test.ts"
bun "$contextual/regression.ts" .tmp/grammar-pattern > .tmp/grammar-contextual-regression.json
bun "$contextual/infer.ts" .tmp/grammar-pattern/inputs.json .tmp/grammar-contextual-traces.json > .tmp/grammar-contextual-predictions.json
```

[CLI](../infer.ts) đọc mảng JSON từ đường dẫn đầu tiên hoặc stdin. Mỗi phần tử chỉ có `id` duy nhất và `text`. [Bộ chuẩn bị văn bản dùng chung](../../shared/passage.ts) cắt khoảng trắng hai đầu, chuẩn hóa NFC và giới hạn 2.000 đơn vị UTF-16. Đầu ra theo thứ tự đầu vào gồm ID và bốn mảng [Note](../../../README.md#dữ-liệu-và-vị-trí) trước giới hạn hiển thị. A và C gọi nguyên [hàm so sánh nhóm khớp mẫu](../../pattern/infer.ts), gồm bước đối chiếu nhãn B của C. S nhận phân tích của tiến trình C trực tiếp. Nếu một câu bị lỗi, `fallback.C` ghi lý do C dùng A, `fallback.S` ghi lý do S dùng R. Mỗi trường chỉ xuất hiện khi có lỗi, liệt kê theo thứ tự câu lỗi và ngăn bằng dấu phẩy. Giữ mọi câu trong mẫu số.

R (`contextual`) chạy riêng bằng TypeScript mà không khởi động Python. Hàm [analyze](index.ts) chỉ đọc văn bản, token và tín hiệu được cấp. Đổi ID không ảnh hưởng đến ghi chú.

```sh
bun -e 'import {prepare} from "./packages/grammar/experiments/shared/passage.ts";
import {analyze} from "./packages/grammar/experiments/contextual/engine/index.ts";
console.log(analyze(prepare({id:"demo",text:"How far have they travelled?"}),undefined,{trace:true}))'
```

## Dữ liệu và giải thích

- [Ngữ cảnh](context.ts) dùng chung từ kích hoạt, tên cấu trúc và tập từ của pattern. [Từ điển 3.0.0](lexicon.json) bổ sung cách hiểu cạnh tranh và dấu hiệu từ vựng cho 12 nhóm. Từ kích hoạt tạo ứng viên trước khi kiểm tra động từ đã biết. Các cụm có nhiều từ kích hoạt như `the way` và `be … used` cần cả hai dấu hiệu.
- [Chuỗi trợ động từ](auxiliary.ts) xét chủ ngữ xen giữa, trợ động từ phía trước, tân ngữ sau phân từ, phủ định và vị ngữ hữu hạn khác. [Mệnh đề](clauses.ts) xét từ nối, vị trí danh ngữ, trạng thái và sự kiện. [Nguyên mẫu](infinitives.ts) kiểm tra động từ chi phối, từ hỏi và dấu hiệu mức độ. S có thêm nhãn từ loại và quan hệ phụ thuộc trong cùng các hàm này. Chẳng hạn VB có thể bổ sung động từ chưa biết, còn `acl` có thể bác cách đọc chỉ mục đích.
- [Dựng khoảng và ghi chú](index.ts) tách trợ động từ khỏi vị ngữ khi đảo ngữ. Cụm mục đích giữ tiểu từ nhận diện được và tân ngữ liệt kê. Phủ định bên ngoài vùng tô vẫn ảnh hưởng tới [mẫu tiếng Việt 3.0.0](templates.json). Chẳng hạn `How far` đổi câu hỏi có/không thành câu hỏi về quãng đường. Ghi chú được xếp theo vị trí đầu tiên.
- Đường dẫn thứ hai của CLI nhận dấu vết dưới dạng mảng `{id,R,S}`. Mỗi ứng viên có số câu từ 0, `conceptId`, khoảng `trigger`, `alternatives`, `reason`, bằng chứng `evidence` kèm nguồn, `sense` và `decision`. Khi bỏ qua, `sense` bằng `null` và `spans` rỗng. Khi phát ghi chú, `boundary` mô tả ranh giới, `template`, `variables`, `explanation` ghi mẫu, giá trị và câu hiển thị. Dấu vết chứa trích đoạn gốc, chỉ giữ cục bộ.

## Hồi quy trước rà nghĩa

[Hồi quy](../regression.ts) kiểm tra sâu cả thứ tự, mọi trường ghi chú và dấu vết. Tắt tín hiệu của S khôi phục R trên 1.029 văn bản ở cả ba bước. Bật ghi dấu vết giữ nguyên ghi chú. Không có lần C hoặc S phải quay về phương án dự phòng với mô hình đã ghim. 59 câu thăm dò không có đáp án độc lập nên được xuất riêng để đọc.

Mỗi ô dưới đây lần lượt là số khớp đúng, báo nhầm và bỏ sót theo ID cùng toàn bộ khoảng. Cột chọn nghĩa giữ khoảng của pattern tại cùng từ kích hoạt nếu có. Nếu pattern không nhận ra ứng viên, chỉ tô từ kích hoạt, nên thay đổi khi bật dựng khoảng gồm cả những ca chưa có ranh giới pattern. Hai bước đầu dùng mẫu cơ sở pattern. Bật mẫu theo ngữ cảnh giữ nguyên ID và khoảng. Cột cuối đếm số lời giải thích thay đổi ở R và S, chưa đánh giá đúng sai.

| Dữ liệu đã xem        | A         | C         | R chọn nghĩa | S chọn nghĩa | R dựng khoảng | S dựng khoảng | Đổi lời R / S |
| --------------------- | --------- | --------- | ------------ | ------------ | ------------- | ------------- | ------------- |
| 160 ca phát triển     | 80/0/0    | 80/0/0    | 80/0/0       | 80/0/0       | 79/1/1        | 79/1/1        | 73 / 73       |
| 240 câu pattern       | 115/10/16 | 130/4/1   | 116/15/15    | 116/15/15    | 131/0/0       | 131/0/0       | 118 / 118     |
| 30 đoạn pattern       | 38/0/8    | 44/0/2    | 38/5/8       | 39/5/7       | 43/0/3        | 44/0/2        | 41 / 42       |
| 480 câu nhóm khớp mẫu | 196/17/44 | 220/20/20 | 196/21/44    | 195/40/45    | 211/6/29      | 224/11/16     | 204 / 223     |
| 60 đoạn nhóm khớp mẫu | 21/4/14   | 28/5/7    | 20/6/15      | 20/11/15     | 23/3/12       | 25/6/10       | 24 / 29       |

### Giới hạn đã quan sát

- Trong tập phát triển pattern, cả hai phương án giữ `in` cuối cụm `to let fresh air in`. Đáp án cũ dừng ở `air`. [Bộ chấm](../../../scripts/score.ts) đếm một báo nhầm và một bỏ sót.
- Trong các câu thăm dò, cả R và S gán sai nghĩa thói quen cho “Which knife did you use to cut the bread?”. Bộ tìm ranh giới xem `which` là mốc mệnh đề nên mất dấu hiệu tân ngữ đứng trước. Cả hai bỏ sót cách đọc hoàn thành trong “We have lost contact.” do đề phòng cách đọc sở hữu trước danh từ.
- Cửa sổ tìm chủ ngữ và bổ ngữ có giới hạn. Từ điển hữu hạn, nhãn mô hình sai hoặc thiếu dấu câu vẫn có thể làm mất ứng viên hợp lệ, thay đổi vùng tô hay dẫn đến lời giải thích sai. [Kiểm thử](../inference.test.ts) kiểm tra các đối chiếu rõ nghĩa, đầu vào Unicode, từng lỗi mô hình và trường hợp cần bỏ qua. Chưa có căn cứ kết luận về nghĩa trên dữ liệu mới từ bảng hồi quy này.
