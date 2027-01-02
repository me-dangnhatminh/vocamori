---
id: PLAN-002
title: Thử nghiệm nhận diện 12 cấu trúc tiếng Anh cho Passage Card
type: feature-plan
status: draft
owner: backend
version: 1.0.1
last_reviewed: 2027-01-02
implementation_state: existing
evidence_level: proposed
depends_on:
  - FEAT-002
  - ADR-001
  - ADR-007
related_docs:
  - FEAT-006
  - ADR-004
  - ADR-011
  - DOC-CONTRACT-001
---

# POC ngữ pháp cho Passage Card

Đã có [bản thử cục bộ](../../../packages/grammar/README.md) và [báo cáo đánh giá](grammar-evaluation.md). Các ngưỡng dưới đây vẫn là đề xuất cho thử nghiệm.

## 1. Quyết định cần đưa ra

Với 12 cấu trúc tiếng Anh, liệu TypeScript và dữ liệu hình thái nhỏ, lưu riêng bằng JSON, có thể tạo ghi chú tiếng Việt **đúng cấu trúc, đúng nghĩa và tô đúng phần câu**? Kết quả sẽ xác định nhóm nào có thể mở rộng lên 50 cấu trúc, nhóm nào cần thử bộ gắn nhãn từ loại (POS) và nhóm nào còn thiếu ngữ cảnh để giải thích.

Đây là thử nghiệm cục bộ phục vụ [FEAT-002](spec.md) và [Passage Card của FEAT-006](../FEAT-006-web-page-highlighting-and-selection-bubble/spec.md), theo [REQ-007, REQ-020 và BR-ARCH-001](../../product/requirements.md). Phạm vi gồm bộ nhận diện, dữ liệu tự biên soạn, báo cáo đo lường và bản xem thử với dữ liệu sinh từ bộ nhận diện. Không thay đổi API, dịch vụ dịch, giao diện đang phát hành, SQLite hay Supabase trong POC.

### Điểm xuất phát đã quan sát

- [Bộ phân tích hiện tại](../../../packages/dictionary/src/analysis.ts) có bốn phép kiểm tra bằng regex và ghi chú chung khi không khớp. [Kiểm thử hiện có](../../../packages/dictionary/tests/analysis.test.ts) còn kiểm tra ghi chú chung này. Giữ nguyên đường chạy đó để đối chiếu.
- [Kiểu dữ liệu](../../../packages/shared/src/types/index.ts) và [OpenAPI](../../contracts/openapi.yaml) có `pattern` và `explanation`. [Passage Card hiện tại](../../../apps/ext/src/content/web/passage-card.ts) đánh dấu vị trí từng từ. [Prototype ba tab](../../prototype/passage-card-prototype.html) dùng ba ghi chú viết sẵn và tìm cụm từ theo chuỗi.
- 36 ca thăm dò ban đầu đã được dùng để phân tích lỗi. Khi triển khai, đưa chúng vào tập phát triển, rà lại nhãn và tách nhóm Perfect theo thì. Chỉ so sánh trực tiếp với core cũ trên phần nhãn trùng phạm vi. Ghi chú chung về độ dài câu không tính là nhận diện.

## 2. Danh mục và thứ tự thử

Mỗi hàng là một khái niệm. Khẳng định, phủ định, câu hỏi và dạng viết tắt có thể dùng các quy tắc khác nhau cho cùng một khái niệm. Chữ đậm là vùng mong đợi. Cột cuối chỉ loại nhãn của hàng đó.

| Đợt | ID và khái niệm                                              | Nên nhận diện                                                       | Câu dễ nhầm hoặc cần ưu tiên nhãn khác |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------------- | -------------------------------------- |
| 1   | `existential` · There + be chỉ sự tồn tại                    | **There are** two keys.                                             | The house over there is blue.          |
| 1   | `present-perfect` · Hiện tại hoàn thành                      | **Has** she **eaten** yet?                                          | I have red shoes.                      |
| 1   | `as-time` · As chỉ thời gian                                 | **As the sun rose**, the water slowly turned gold.                  | As you already know, we are moving.    |
| 1   | `turn-change` · Turn + tính từ chỉ thay đổi trạng thái       | The water slowly **turned gold**.                                   | She turned the key.                    |
| 2   | `purpose` · Nguyên mẫu chỉ mục đích                          | We set off at dawn **to catch the first light** over the mountains. | I want to catch the train.             |
| 2   | `contrast` · Nhượng bộ hoặc tương phản                       | **Although** it rained, we stayed.                                  | We haven't left yet.                   |
| 2   | `manner` · The way diễn tả cách thức                         | Do it **the way** I showed you.                                     | How many apples do we need?            |
| 2   | `used-to` · Thói quen trong quá khứ                          | I **used to swim** here.                                            | This tool is used to cut glass.        |
| 2   | `be-used-to` · Quen với điều gì                              | She **is used to working** late.                                    | She used to work late.                 |
| 3   | `present-perfect-continuous` · Hiện tại hoàn thành tiếp diễn | We **have been waiting** for an hour.                               | The files have been deleted.           |
| 3   | `modal-passive` · Bị động với động từ khuyết thiếu           | Records **must be encrypted**.                                      | Records must be available.             |
| 3   | `too-to` · Quá … để có thể …                                 | The box is **too heavy to lift**.                                   | I bought two boxes too.                |

- **Đợt 1 kiểm tra nền tảng.** Thử dạng bất quy tắc, khoảng tô rời nhau và hai ghi chú độc lập trong một câu. Chạy thử ngay trên câu có `As the sun rose` và `turned gold`. Nếu chưa phân biệt được nghĩa của `as`, ghi nhận bỏ sót và tiếp tục đánh giá các nhóm khác.
- **Đợt 2 kiểm tra nghĩa.** Thử `in order to` trước khi mở rộng sang `to + V`. Kiểm tra `yet` mang nghĩa tương phản và thời gian. Phân biệt `used to`, `be used to` và bị động chỉ công dụng. Tới đây phải có kết quả phân tích cho cả ba ví dụ prototype.
- **Đợt 3 kiểm tra quy tắc chồng lấn.** Với `have been waiting`, chỉ hiện ghi chú cụ thể hơn trên cùng cụm. Giữ cả hai lần xuất hiện của một cấu trúc ở hai câu khác nhau. Thêm văn bản kỹ thuật, phụ đề ngắn và câu dài.

## 3. Cách tổ chức thử nghiệm

1. **Chốt đáp án trước khi viết quy tắc.** Ghi câu gốc, ID, cách dùng, các khoảng ký tự và nhãn phải loại. Cho phép câu không có ghi chú. Ghi lý do với trường hợp mơ hồ. Dùng câu tự viết hoặc văn bản được phép sử dụng, không thu thập lịch sử dịch của người dùng.
2. **Tạo bộ thử độc lập.** Đề xuất `packages/grammar/` với `data/en/` cho khái niệm và quy tắc, `locales/vi/` cho lời giải thích, `src/` cho TypeScript và `tests/` cho các bộ câu. Manifest lưu phiên bản dữ liệu và định dạng. Kiểm tra ID trùng, tham chiếu thiếu, quy tắc sai và bản dịch thiếu trước khi chạy. Thử sửa một lời giải thích rồi quay về bản cũ mà không cần build lại từ điển.
3. **Dựng đường chạy tối thiểu.** Tách câu và từ, giữ vị trí, phân biệt dạng động từ, tạo ứng viên, áp dụng ngoại lệ và chọn lời giải thích. Phân biệt `gone` và `went` dù cùng quy về `go`. Khi chưa đủ căn cứ về nghĩa, bỏ qua nhãn đó. Không ghi cứng câu mẫu vào quy tắc.
4. **Kiểm tra trên bản xem thử cục bộ.** Cấp kết quả thật vào một bản thử của prototype. Mỗi kết quả có `conceptId`, `pattern`, `explanation` và `spans`. Dùng khoảng UTF-16 `[start, end)` trên đúng chuỗi `trim().normalize('NFC')` như [máy chủ](../../../apps/web/src/features/translation/server.ts). Nếu văn bản hiển thị khác, ánh xạ lại vị trí hoặc bỏ tô. Giữ câu gốc khi đổi tab. Thử bằng chuột và bàn phím, cả ở chiều rộng 320 px.
5. **Đóng băng quy tắc rồi đánh giá.** Ghi phiên bản mã, dữ liệu, bộ câu và môi trường đo. Xuất bảng kết quả theo từng ID, danh sách lỗi kèm lý do và đề xuất tiếp tục cho mỗi nhóm.

Ví dụ, với `Has she eaten yet?` cần hai khoảng `[0, 3)` và `[8, 13)`. Ghi chú giải thích việc hỏi xem hành động ăn đã xảy ra chưa. Không gắn nhãn tương phản cho `yet`. Các ca kiểm tra vị trí khác gồm emoji, Unicode tổ hợp, xuống dòng, từ viết tắt và cùng cụm xuất hiện hai lần.

## 4. Cách đo và ngưỡng đề xuất

| Bộ dữ liệu       | Quy mô dự kiến                                                  | Mục đích                                                                                           |
| ---------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Phát triển       | Tối thiểu 10 ca mỗi khái niệm, gồm cả ca nên nhận và nên loại   | Viết quy tắc, sửa lỗi và chạy hồi quy. Tận dụng 36 ca đã xem nếu phù hợp.                          |
| Đánh giá độc lập | 12 × (10 ca có cấu trúc + 10 ca dễ nhầm) = 240 ca               | Giữ kín đến khi chốt quy tắc. Tách theo đoạn nguồn và mẫu câu, tránh chỉ thay tên hoặc danh từ.    |
| Đọc thực tế      | 30 đoạn mới, chia đều cho văn xuôi, phụ đề và tài liệu kỹ thuật | Đánh dấu tất cả cấu trúc trong phạm vi. Rà lỗi ở cấp đoạn và so sánh với kết quả trên bộ cân bằng. |

Đếm theo từng lần xuất hiện, ghép mỗi dự đoán với tối đa một đáp án. Chỉ tính đúng khi ID, cách dùng, nội dung tiếng Việt và toàn bộ vùng tô đều đúng. Kiểm tra tự động ID và vị trí. Người đọc rà nghĩa và lời giải thích theo ngữ cảnh. Một ghi chú sai nghĩa vừa là dự đoán sai vừa bỏ sót đáp án đúng. Báo cáo riêng hai tập đánh giá và số lượng từng nhóm.

- **Độ chính xác (precision) ≥ 95%** trên tập 240 ca, tính bằng số ghi chú đúng chia cho tổng số ghi chú đã đưa ra. Tính trên đầu ra sau khi gộp trùng, trước khi UI giới hạn số dòng.
- **Độ bao phủ (recall) ≥ 70%** trên tập 240 ca, tính bằng số ghi chú đúng chia cho tổng số đáp án cần nhận ra. Báo riêng trường hợp bỏ qua vì mơ hồ. Không có dự đoán thì chưa đạt.
- **Từng cấu trúc** cần nhận đúng ít nhất 7/10 ca dương và không gắn nhầm nhãn đó trong 10 ca loại trừ để đề xuất giữ lại. Ghi rõ các nhóm thất bại dù điểm tổng cao. Không bỏ nhóm yếu khỏi mẫu số sau khi đo.
- **Trải nghiệm đọc** cần tái hiện ba ghi chú prototype bằng cùng bộ quy tắc dùng cho câu mới. Kiểm tra từng ghi chú tô đúng cụm, không nhảy sang lần xuất hiện khác, đổi tab giữ ngữ cảnh và danh sách rỗng không sinh ghi chú giả. Nếu còn thiếu, báo rõ phần chưa đạt.
- **Chi phí** đo thời gian khởi tạo, p50/p95 sau khởi tạo ở 100, 500 và 2.000 ký tự, kích thước JSON và bộ nhớ. Chạy cùng máy, cùng đầu vào với core hiện tại, tách thời gian gọi nhà cung cấp dịch. Ghi nhận cả trường hợp nhiều dấu câu hoặc từ lặp.

Đây là ngưỡng để quyết định bước thử tiếp theo. Với 10 ca dương mỗi nhóm, một lỗi đã làm recall nhóm thay đổi 10 điểm phần trăm. Cần mở rộng đánh giá trên ngữ liệu độc lập trước khi phát hành. Sau khi dùng tập đánh giá để sửa lỗi, chuyển các ca đã xem sang hồi quy và dùng bộ mới cho lần đo tiếp theo.

## 5. Quyết định sau POC và tương thích

- Khi đạt ngưỡng tổng, đối chiếu thêm 30 đoạn đọc thực tế. Chỉ mở rộng những nhóm đạt yêu cầu và không còn lỗi giải thích sai có hệ thống. Nếu thiếu ghi chú trong prototype, ghi rõ phần còn thiếu trước khi đề xuất tích hợp.
- Khi lỗi tập trung ở từ loại hoặc dạng động từ, thử đối chứng bộ gắn nhãn POS cục bộ trên cùng dữ liệu, đo lại độ chính xác, độ bao phủ và chi phí. Khi lỗi chủ yếu do nghĩa của `as` hay mục đích của `to`, thu hẹp điều kiện hoặc bỏ qua. POS riêng lẻ chưa đủ để kết luận nghĩa.
- Giữ thử nghiệm độc lập với [luồng dịch dự phòng](../../architecture/decisions/ADR-004-multi-engine-translation-fallback.md) và [bản từ điển SQLite](../../architecture/decisions/ADR-011-read-only-bilingual-dictionary.md). Không thêm dịch vụ bên ngoài hoặc phụ thuộc runtime vào `shared` và `ui`. Khi tạo package, cập nhật [kiểm thử ranh giới workspace](../../../apps/ext/tests/workspace-boundaries.test.ts) và kiểm tra [kiến trúc Extension](../../../apps/ext/tests/src-architecture.test.ts).
- Nếu tiến tới tích hợp, lập thay đổi riêng cho đặc tả, kiểu dùng chung, OpenAPI, [hợp đồng Extension](../../contracts/README.md) liên quan và [truy vết kiểm thử](../../operations/traceability.md). Giữ hai trường cũ, thêm ID và vị trí tùy chọn. Kiểm tra nguồn tiếng Anh, ngôn ngữ khác, dịch cùng ngôn ngữ, so sánh, dữ liệu lưu cũ và dự phòng phía Extension. Có thể quay lại bộ phân tích hiện tại nếu lỗi. POC cục bộ tự nó không thay đổi kết quả trả cho người dùng.
