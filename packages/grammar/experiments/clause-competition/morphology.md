# Bằng chứng từ loại trong M và DM

## Nguồn và phạm vi

Cả hai nguồn đều là tệp mã hoặc dữ liệu đã có trong kho VocaMori. Thử nghiệm chỉ dùng lại nội bộ, ngoại tuyến. Hai tệp không ghi giấy phép tái phân phối riêng. Phạm vi kiểm tra ở đây không bao gồm quyền đóng gói vào sản phẩm hoặc phát hành bộ dữ liệu.

| Nguồn                                                                      |  Dung lượng | Phần dùng                                                                                                                                               |
| -------------------------------------------------------------------------- | ----------: | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Dữ liệu hình thái dictionary](../../../dictionary/src/morphology-data.ts) |  2.951 byte | 64 dạng bất quy tắc và 22 thân từ lược chữ e. Bỏ danh sách từ dừng và mẫu giải thích.                                                                   |
| [Từ điển grammar](../../data/en/lexicon.json)                              | 10.654 byte | 266 động từ nguyên mẫu, 125 phân từ, 61 mục danh ngữ sau there, 94 từ chỉ trạng thái và 16 tính từ vị ngữ. Các nhóm có thể giao nhau.                   |
| [Bản bổ sung 1.0.0](data/morphology.json)                                  |  2.249 byte | Hai trường trích từ dictionary, đường dẫn và SHA-256 từng tệp nguồn, SHA-256 của `JSON.stringify(data)` theo UTF-8. Grammar dùng lại các tập từ đã nạp. |

Từ thư mục này, chạy `bun build-morphology.ts` để xuất lại bản bổ sung và `bun test --timeout 60000 morphology.test.ts` để đối chiếu dữ liệu và mã kiểm tra với nguồn. Chỉ [bước xuất](build-morphology.ts) và kiểm thử đọc mã nguồn dictionary. Khi phân tích, [bộ hình thái](engine/morphology.ts) dùng TypeScript và JSON cục bộ, không đọc SQLite, không gọi máy chủ hoặc mô hình.

## Cách đối chiếu

M và DM nhận cùng danh sách nhãn theo từng token. Mỗi nhãn kèm từ gốc và phiên bản nguồn. Ví dụ, `work` có thể là NN hoặc VB, `worked` có thể là VBD hoặc VBN. Bộ phân tích thử khôi phục chữ e, đổi i thành y hoặc bỏ một phụ âm lặp. Chỉ trả nhãn nếu tìm thấy từ gốc trong nhóm từ phù hợp. Các quy tắc chính tả có giới hạn, có thể bỏ sót ngoại lệ hoặc nhận nhầm một từ trùng dạng. Các dạng bất quy tắc chỉ có nhãn VBN khi cùng có mặt trong danh sách phân từ của grammar.

[Bộ chuyển đổi](engine/index.ts) chạy lại Clause trên nhãn cục bộ cho tám cấu trúc. Clause nhận một nhãn chi tiết cho mỗi token, ưu tiên VBN khi có cả VBD và VBN. Trường từ loại rộng giữ thêm khả năng tính từ hoặc danh từ. Trường quan hệ dùng ký hiệu trống `_` và chỉ số của chính token để qua bước kiểm tra kích thước và chỉ số. Không có quan hệ cú pháp nào được xác nhận. Dấu vết nội bộ chỉ dùng để nhận diện vị trí ghi chú cần thay. Bốn cấu trúc ngoài phạm vi lấy nguyên ghi chú Clause khi chưa thêm nhãn.

M giữ quyết định của Clause. DM xét các nghĩa cạnh tranh với toàn bộ nhãn ở bảy cấu trúc, giữ quyết định của M cho `turn-change`. Khi tắt nguồn bổ sung, kiểm thử đối chiếu toàn bộ kết quả M với L và DM với D.

## Thăm dò phát triển

Số ghi chú `turn-change` trên từng [ví dụ tự soạn](morphology.probes.json). Mỗi cặp cột được [kiểm thử](morphology.test.ts) đối chiếu cả vùng tô và lời giải thích.

| Trường hợp                                         |   L |   D |   M |  DM |
| -------------------------------------------------- | --: | --: | --: | --: |
| Đã biết, `turned quiet`                            |   1 |   1 |   1 |   1 |
| Mới với luật trạng thái của Clause, `turned happy` |   0 |   0 |   1 |   1 |
| Cùng gốc quiet, `turned quieter`                   |   0 |   0 |   1 |   1 |
| Ngoài cả hai nguồn, `turned zufric`                |   0 |   0 |   0 |   0 |
| Hướng di chuyển, `turned right`                    |   0 |   0 |   0 |   0 |
| Có tân ngữ, `turned happy faces`                   |   0 |   0 |   0 |   0 |

Mỗi dòng chỉ có một câu. Cần nhãn độc lập và đủ mẫu trước khi kết luận về độ phủ.
