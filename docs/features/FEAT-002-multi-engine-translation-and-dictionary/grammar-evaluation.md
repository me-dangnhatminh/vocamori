---
id: DOC-GRAMMAR-EVAL-001
title: Kết quả thử nghiệm ngữ pháp trên Passage Card
type: report
status: draft
owner: backend
version: 1.0.0
last_reviewed: 2027-01-02
implementation_state: existing
evidence_level: observed
depends_on:
  - PLAN-002
  - FEAT-002
related_docs:
  - FEAT-006
  - DOC-TRACE-001
---

# Đánh giá 12 cấu trúc tiếng Anh trên Passage Card

**Đề xuất giữ ở mức thử nghiệm.** Trên 240 câu, bộ nhận diện phiên bản 0.1.0 đạt 92,0% precision, thấp hơn mục tiêu 95% của [kế hoạch](plan.md). Recall đạt 87,8%, vượt mục tiêu 70%. Sáu nhóm đạt cả hai tiêu chí riêng. Nên xử lý những trường hợp có thể dạy sai nghĩa trước khi mở rộng lên 50 cấu trúc.

## Cách đọc kết quả

- 160 [ca phát triển](../../../packages/grammar/tests/development.json) gồm 36 ca thăm dò ban đầu. Các ca này phục vụ sửa lỗi. Tỷ lệ khớp trên tập phát triển không tính vào điểm đánh giá.
- [240 câu](../../../packages/grammar/evaluation/cases.json) và [30 đoạn](../../../packages/grammar/evaluation/passages.json) do một agent khác với agent viết quy tắc biên soạn. Bộ đáp án được giữ ngoài workspace đến khi chốt bộ nhận diện. Có kiểm tra trùng văn bản. Các mẫu vẫn có thể chia sẻ từ vựng hoặc cấu trúc với tập phát triển. Đây là ngữ liệu tự soạn mô phỏng tình huống đọc, chưa qua thẩm định của giáo viên.
- Một lần khớp đòi hỏi đúng ID và toàn bộ các khoảng UTF-16 trên văn bản đã trim và chuẩn hóa NFC. Thừa một từ cũng tính một lần báo nhầm và một lần bỏ sót. Có 11 ca loại trừ nhãn đích nhưng cần nhận một nhãn khác, nên 240 câu chứa 131 đáp án.
- Các điểm dưới đây đo tự động ID và vị trí. Đã rà các mẫu giải thích theo nhóm và các ca sai. Chưa có người đánh giá độc lập từng lời giải thích tiếng Việt. Ngay cả khi mọi lời giải thích khớp vị trí đều đúng, precision trên 240 câu vẫn dưới ngưỡng.

| Tập     | Khớp | Báo nhầm | Bỏ sót |       Precision |          Recall |
| ------- | ---: | -------: | -----: | --------------: | --------------: |
| 240 câu |  115 |       10 |     16 | 115/125 = 92,0% | 115/131 = 87,8% |
| 30 đoạn |   38 |        0 |      8 |    38/38 = 100% |   38/46 = 82,6% |

Trên 10 đoạn mỗi loại, số lần nhận đúng là 14/17 cho văn xuôi, 8/11 cho phụ đề và 16/18 cho tài liệu kỹ thuật. Chưa có báo nhầm trên 30 đoạn ngắn này. Cỡ mẫu quá nhỏ để kết luận chất lượng ngoài thực tế.

## Kết quả từng nhóm trên 240 câu

Ba cột đầu đếm mọi lần xuất hiện. Hai cột sau chỉ xét 20 câu được giao cho từng nhóm. Điều kiện giữ lại là đúng ít nhất 7/10 ca dương và không báo nhầm nhãn đích trong 10 ca loại trừ.

| ID                         | Khớp | Thừa | Thiếu | Đúng / 10 | Nhầm / 10 | Đề xuất sau thử nghiệm                      |
| -------------------------- | ---: | ---: | ----: | --------: | --------: | ------------------------------------------- |
| existential                |    8 |    0 |     2 |         8 |         0 | Giữ, thử thêm trạng ngữ đầu câu             |
| present-perfect            |   15 |    3 |     2 |        10 |         2 | Sửa cách nhận ra tính từ bổ nghĩa danh từ   |
| as-time                    |   10 |    1 |     0 |        10 |         1 | Bỏ qua khi còn có cách hiểu nguyên nhân     |
| turn-change                |    9 |    0 |     1 |         9 |         0 | Giữ, kiểm tra thêm trạng ngữ sau màu sắc    |
| purpose                    |    8 |    2 |     3 |         8 |         1 | Sửa cách chọn động từ chính và điểm dừng    |
| contrast                   |   10 |    0 |     0 |        10 |         0 | Giữ, kiểm tra thêm `yet` trước mạo từ       |
| manner                     |   10 |    0 |     0 |        10 |         0 | Giữ, bổ sung các trường hợp chỉ đường       |
| used-to                    |    9 |    2 |     2 |         9 |         2 | Tách cách dùng công cụ khỏi thói quen cũ    |
| be-used-to                 |    9 |    0 |     2 |         8 |         0 | Giữ, thử thêm cụm danh từ và trạng từ       |
| present-perfect-continuous |    9 |    1 |     1 |         9 |         1 | Phân biệt động từ tiếp diễn và danh động từ |
| modal-passive              |   11 |    0 |     0 |        10 |         0 | Giữ, sửa đảo ngữ với `this`                 |
| too-to                     |    7 |    1 |     3 |         7 |         1 | Loại thành ngữ mang nghĩa sẵn lòng          |

### Đối chiếu với core đang dùng

[Core cũ](../../../packages/dictionary/src/analysis.ts) không trả vùng tô. So sánh hẹp trên 100 câu có nhãn tương ứng, chỉ xét có hay không nhãn đích. Gộp hai nhóm hiện tại hoàn thành ở phép so sánh này vì core cũ chỉ có một nhãn chung. Mỗi ô ghi số ca dương nhận đúng và số ca âm báo nhầm. Riêng nhóm hoàn thành có 27 ca dương và 13 ca âm, các nhóm còn lại đều có 10 ca mỗi loại.

| Nhóm             | Core cũ (đúng / nhầm) | POC (đúng / nhầm) |
| ---------------- | --------------------: | ----------------: |
| There + be       |                 5 / 5 |             8 / 0 |
| Hoàn thành (gộp) |                13 / 6 |            26 / 2 |
| Tương phản       |                6 / 10 |            10 / 0 |
| Cách thức        |                 2 / 3 |            10 / 0 |

## Các lỗi cần ưu tiên

Các mã dưới đây trỏ đến trường `id` trong hai tệp đánh giá. Đây là phân tích nguyên nhân dự kiến dựa trên [quy tắc](../../../packages/grammar/src/rules.ts), [xử lý token](../../../packages/grammar/src/tokens.ts) và [dữ liệu từ](../../../packages/grammar/data/en/lexicon.json).

| Ca                                                                | Hiện tượng và hướng kiểm tra                                                                                                                                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `present-perfect-18`, `-20`                                       | `have heated floors` và `has faded patches` diễn tả sở hữu. Từ đuôi `-ed` bổ nghĩa cho danh từ phía sau.                                                                                |
| `as-time-16`, `too-to-19`                                         | `As the office is closed on Sundays` nêu lý do. `only too happy to help` diễn tả sẵn lòng. Gán nghĩa thời gian hoặc khó thực hiện ở đây có thể làm người học hiểu ngược.                |
| `purpose-05`, `-07`, `-14`, `used-to-18`                          | Tô thêm `better` sau `to hear her`, thiếu động từ `rescue`, nhầm `train` là hành động trong `The next train to arrive is yours` và bỏ qua mục đích sau `used my phone`.                 |
| `used-to-09`, `-12`, `-13`, `be-used-to-12`                       | Câu hỏi có chủ ngữ là cụm danh từ và từ `fish` làm động từ bị bỏ qua. Cụm bổ nghĩa cho `cable` và câu hỏi về công cụ bị hiểu là thói quen.                                              |
| `present-perfect-continuous-09`, `-18`, `-19`                     | `building` bị loại cả khi là động từ. `finding` sau `His only concern has been` là bổ ngữ. `finished training` bị loại như tính từ trước danh từ.                                       |
| `existential-04`, `-07`, `turn-change-10`, `be-used-to-01`, `-09` | Bỏ sót sau trạng ngữ đầu câu, thiếu `restless`, `rough seas` và trường hợp có `quite`.                                                                                                  |
| `too-to-04`, `-07`, `-09`                                         | Danh sách động từ chưa có `cancel`, `react`, `argue`.                                                                                                                                   |
| `prose-01`, `-03`, `subtitles-06`, `-07`, `technical-05`          | Thiếu `smell`, giới hạn từ theo sau màu sắc, loại `yet the`, bỏ qua cả hai câu hỏi `Can this be fixed?`, chủ ngữ nhiều từ trước `used to` và cụm thời gian trước `to avoid congestion`. |

**Đề xuất vòng sau.** Đưa các lỗi trên vào kiểm thử hồi quy. So sánh thêm thông tin từ loại trên các nhóm dễ nhầm động từ và danh từ. Với `as` và `only too happy`, kiểm tra nghĩa theo ngữ cảnh riêng. Không sửa đáp án để khớp đầu ra. Sau khi sửa quy tắc, cần tập mới để đo khả năng nhận diện trên văn bản chưa thấy.

## Bản xem thử

Chạy `bun run grammar:preview` và mở đường dẫn mà lệnh in ra. Bản HTML đóng gói kèm bộ nhận diện. Chọn **Tự nhập** để thử văn bản mới. Chỉ hai mẫu dựng sẵn có bản dịch và từ vựng minh họa.

[Kiểm tra Chromium](../../../packages/grammar/scripts/browser.ts) bằng `bun run grammar:browser` đã qua ở chiều rộng 320 px và 1.280 px. Bộ nhận diện trả đủ ba cụm `to catch the first light`, `As the sun rose` và `turned gold` từ cùng đoạn văn. Thao tác bằng chuột và bàn phím giữ nguyên văn bản khi đổi tab. Câu hỏi đảo ngữ có hai vùng tô. Hai lần xuất hiện của `I’ve gone` có vị trí riêng. Văn bản có dấu tổ hợp được chuẩn hóa và chuỗi HTML người dùng nhập được hiển thị như chữ.

Một giới hạn với phụ đề là xuống dòng khi thiếu dấu kết câu. Ví dụ, đặt `Has she eaten yet?` sau một dòng chỉ chứa `café` có thể làm bộ nhận diện bỏ qua câu hỏi vì vẫn coi hai dòng là một câu.

## Chi phí chạy cục bộ

[Bài đo](../../../packages/grammar/scripts/benchmark.ts) dùng Linux x64, Intel Core i7-1185G7 và Bun 1.4.5. Mỗi bộ phân tích chạy trong một tiến trình mới. Mỗi đầu vào được chạy làm nóng 40 lần rồi lấy 300 mẫu. Đơn vị ở bảng dưới là micro giây. Core thực hiện cả phân tích tổng quan, POC chỉ tạo ghi chú ngữ pháp. Không tính thời gian mạng hay hiển thị.

| Dữ liệu      | Ký tự | Core p50 | Core p95 | POC p50 | POC p95 |
| ------------ | ----: | -------: | -------: | ------: | ------: |
| Đoạn mẫu lặp |   100 |    11,61 |    25,81 |   12,94 |   28,24 |
| Đoạn mẫu lặp |   500 |    12,48 |    22,21 |   45,42 |   82,15 |
| Đoạn mẫu lặp |  2000 |    23,14 |    39,16 |  156,12 |  303,01 |
| Dấu câu      |   100 |     1,74 |     2,81 |    7,49 |   16,35 |
| Dấu câu      |   500 |     5,99 |     8,03 |   37,67 |   53,64 |
| Dấu câu      |  2000 |    21,17 |    26,58 |  127,25 |  323,19 |
| Từ lặp       |   100 |     5,30 |     8,31 |    8,57 |   16,96 |
| Từ lặp       |   500 |    22,62 |    28,75 |   38,61 |   93,95 |
| Từ lặp       |  2000 |    83,56 |    94,46 |  138,61 |  180,54 |

Dữ liệu JSON dùng lúc chạy chiếm **15.835 byte**, gồm manifest, quy tắc, danh sách từ và lời giải thích. Thời gian nạp module lần đầu là 3,107 ms cho POC và 6,323 ms cho core. RSS của toàn tiến trình trước khi nạp, sau khi nạp và cuối bài đo lần lượt là 27,8 → 32,5 → 67,0 MiB cho POC và 27,8 → 34,1 → 58,6 MiB cho core. RSS bao gồm cả bộ nhớ của Bun và các lần cấp phát khi đo. Một lần chạy cục bộ chưa dự đoán được độ trễ trên máy chủ.

## Kiểm tra lại

Chạy từ thư mục gốc với Bun 1.4.5. [Bộ chấm](../../../packages/grammar/scripts/score.ts) xuất cả ghi chú, vị trí và đáp án bị bỏ sót khi dùng `--json`. Nếu người rà soát bác một giải thích, dùng `--reject` theo hướng dẫn của bộ chấm để tính lại kết quả.

```sh
bun run grammar:score packages/grammar/evaluation/cases.json
bun run grammar:score packages/grammar/evaluation/passages.json
bun run grammar:bench
```

Dấu vết lần đo ngày 02/01/2027, mã nền `28d211e`, [manifest](../../../packages/grammar/data/manifest.json) phiên bản 0.1.0. SHA-256 của các tệp đầu vào giúp phân biệt lần chạy nếu dữ liệu thay đổi.

| Đầu vào                                                                                        | SHA-256                                                            |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `cases.json`                                                                                   | `7168c2bf1d2d1efd0d17d9cc8aa7158465242dc594e2c272e2db32ab5f44bd81` |
| `passages.json`                                                                                | `d39d6cd5a3d422dbe28c30099bb4582451c4e1979679990e4057898bb1156a48` |
| Ghép các tệp `src`, `data`, `locales` của package theo thứ tự đường dẫn tương đối (`LC_ALL=C`) | `9f8e41c33d80bf832c4eff17e867d58b9f64690e8ee0ca2366e3e0924cd0ae89` |
