# Vai trò trong mệnh đề và ghi chú trên Passage Card

[Thử nghiệm cục bộ](../../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/grammar-poc-clause.md) chỉ thay quyết định cho `purpose` và `present-perfect`. [Hàm analyze](index.ts) chạy [đối chứng theo ngữ cảnh](../../contextual/engine/index.ts) một lần trên cùng văn bản để giữ nguyên kết quả cuối và dấu vết của mười nhóm còn lại. Chi phí đo được gồm cả lượt chạy này. Mã mới dùng lại từ kích hoạt, lớp câu, từ điển và mẫu tiếng Việt qua import. Không có thay đổi trên ứng dụng.

## Cách chạy

Từ gốc repo, có thể chạy `clause` bằng Bun. [Hàm prepare](../../shared/passage.ts) bỏ khoảng trắng hai đầu, chuẩn hóa NFC và giới hạn 2.000 đơn vị UTF-16.

```sh
bun -e 'import {prepare} from "./packages/grammar/experiments/shared/passage.ts";
import {analyze} from "./packages/grammar/experiments/clause/engine/index.ts";
console.log(analyze(prepare({id:"demo",text:"To repair the pump before lunch, we packed our tools."}),undefined,{trace:true}))'
bun test --timeout 60000 packages/grammar/experiments/clause/engine.test.ts
```

Đặt `GRAMMAR_PYTHON` theo [môi trường đã ghim](../../pattern/README.md#tái-lập) để chạy cả kiểm thử với mô hình. `clause-syntax` nhận nhãn và quan hệ của từng câu từ cùng tiến trình phân tích cú pháp với đối chứng. Khi thiếu nhãn, sai số token, lỗi mô hình hoặc hết hạn, chỉ câu lỗi quay về luật TypeScript. `fallback` liệt kê lý do theo thứ tự câu. Tắt bằng `signals: false` bỏ cả tín hiệu và lỗi.

## Từ ứng viên tới ghi chú

1. [Vai trò](roles.ts) dùng chỉ số token từ 0 trong từng câu. Mọi từ kích hoạt đều có ứng viên, kể cả khi động từ chưa có trong từ điển. `roles` lưu động từ đích, vị ngữ chính, chủ ngữ, chuỗi trợ động từ, từ chi phối, tân ngữ, loại bổ ngữ, đảo ngữ, câu hỏi, từ hỏi và phủ định. Giá trị `null` biểu thị vị trí chưa xác định. Khi không có cú pháp, vị trí danh ngữ có thể chỉ là từ đại diện. [Dữ liệu bổ sung](lexicon.json) nhóm trạng từ mức độ, trạng từ có thể gây đảo ngữ phủ định, động từ nhận mệnh đề, danh từ nhận nguyên mẫu và động từ dễ dẫn đến cách đọc kết quả.
2. [Mục đích](purpose.ts) tìm hành động bên trái qua cụm địa điểm hoặc tìm mệnh đề sau cụm mở đầu. Ví dụ, thêm trạng ngữ trước dấu phẩy trong câu chạy thử vẫn giữ được hành động `packed`. Luật kiểm tra dấu hiệu bổ ngữ bắt buộc, câu hỏi gián tiếp, mức độ, thói quen và công dụng trước khi chấp nhận quan hệ hành động và mục tiêu. Dấu hiệu tường minh như `in order to` có thể xác nhận mục đích khi chưa xác định được chủ ngữ.
3. [Hiện tại hoàn thành](perfect.ts) kiểm tra từ chi phối `have`, chủ ngữ, trạng từ và vai trò của phân từ. Nhãn trợ động từ gắn với VBN và tân ngữ cùng phụ thuộc vào VBN là bằng chứng cho cách đọc động từ. Danh ngữ sau phân từ vẫn có thể chỉ sở hữu. Luật giữ ưu tiên cho cách đọc tiếp diễn đã được đối chứng chọn tại cùng từ kích hoạt. Chủ ngữ xen giữa cho phép tô rời. Trong `Never have I seen this.`, đảo ngữ mang nghĩa phủ định nên lời giải thích không nói đây là câu hỏi.
4. [Dựng khoảng](spans.ts) chỉ chạy sau chọn nghĩa. Cụm mục đích giữ tiểu từ, tân ngữ liệt kê hoặc vị ngữ trong mệnh đề bổ ngữ khi nhận diện được. Khoảng của thì hoàn thành giữ các trạng từ xen giữa và bỏ chủ ngữ đảo. Mỗi khoảng là đoạn nửa mở trên văn bản NFC. Bước cuối chọn mẫu theo nghĩa, phủ định, loại câu và từ hỏi.
5. `trace: true` ghi riêng bằng chứng và nguồn. `failure` phân biệt thiếu vai trò (`role`), bỏ qua cách đọc (`abstention`) và lỗi dựng khoảng (`span`). Lỗi cuối giữ `sense` và `spanError`, để trống các khoảng và không phát ghi chú. Dấu vết có thể chứa trích đoạn gốc, chỉ lưu cục bộ.

## Đo riêng từng bước

- `stage: "sense"` lấy khoảng theo ngữ cảnh tại đúng từ kích hoạt. Nếu đối chứng không có ghi chú thì chỉ tô từ kích hoạt.
- `stage: "span"` dùng khoảng mới. Cả hai bước trên dùng mẫu chung của nhóm khớp mẫu cho hai cấu trúc trọng tâm.
- `stage: "explain"` là mặc định, giữ nguyên khoảng và thứ tự của bước dựng khoảng. Mười nhóm khác luôn giữ nguyên ghi chú cuối của đối chứng theo ngữ cảnh.

[Kiểm thử](../engine.test.ts) đối chiếu vai trò và nghĩa qua ba bước, kiểm tra mô hình hỗ trợ động từ lạ, bằng chứng trái chiều, tắt tín hiệu, khoảng lặp, emoji, gạch nối và xuống dòng. [Hồi quy](../regression.ts) kiểm tra trên dữ liệu phát triển đã mở.

## Giới hạn đã thấy trên dữ liệu phát triển

Cửa sổ tìm vị ngữ và bổ ngữ có giới hạn. Ngay cả khi mô hình liên kết được trợ động từ, VBN và tân ngữ, cách đọc sở hữu vẫn có thể đúng. Chẳng hạn nhánh cú pháp nhận nhầm `have lined jackets in stock` và `have exposed beams` theo nhãn tạm. Nhánh TypeScript có thể bỏ sót động từ theo sau bởi một tân ngữ ngắn không có từ hạn định. Nhánh cú pháp có thể bỏ mất trạng từ chỉ hướng ở cuối cụm. Nhãn tạm còn chờ rà và phân xử độc lập. Các quy ước thử về ranh giới, công dụng và sở hữu chưa giải quyết [câu hỏi mở](../../../../../docs/features/FEAT-002-multi-engine-translation-and-dictionary/spec.md#20-open-questions) cho đợt xác nhận.
