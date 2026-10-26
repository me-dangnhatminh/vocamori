# Mô hình từ điển đa ngôn ngữ

Ánh xạ quan hệ theo core OntoLex-Lemon `LexicalEntry`/`Form`/`LexicalSense` và phân biệt canonical form với other forms; đây là mô hình quan hệ của ứng dụng, không phải RDF serialization. OntoLex-Lemon được công bố dưới dạng [báo cáo W3C Community Group](https://www.w3.org/community/ontolex/wiki/Final_Model_Specification), không phải W3C Standard.

## Mô hình chuẩn

- `languages` định danh ngôn ngữ bằng mã ISO 639; các biến thể vùng dùng BCP 47 ở `locale_tag`.
- `lexemes` lưu mục từ từ điển theo ngôn ngữ, lemma và từ loại; `forms` biểu diễn dạng canonical/other, khóa chuẩn hóa, vùng và đặc trưng hình thái. Mỗi lexeme có tối đa một form canonical.
- `pronunciations` cho phép nhiều IPA/audio theo locale và nguồn. `senses` tách nghĩa; `sense_glosses` lưu diễn giải theo ngôn ngữ; `sense_translations` lưu bản dịch có hướng và có thể liên kết nghĩa đích.
- `sense_examples` lưu ví dụ gốc; `example_translations` lưu bản dịch ví dụ. Nguồn và giấy phép được ghi trong `lexical_sources`.
- `vocabs` tiếp tục giữ ID/SRS/deck và bề mặt từ để tương thích API; mỗi bản ghi liên kết tới `lexeme_id` và `target_language_code`. Mỗi user có thể lưu cùng một lexeme theo các ngôn ngữ đích khác nhau.

## Ghi và đọc

- Khi lưu từ chưa có trong từ điển, hệ thống tạo hoặc dùng lại lexical entry theo ngôn ngữ gốc, lemma (hoặc form nếu chưa có lemma), từ loại; thêm form bề mặt nếu cần. Dữ liệu nghĩa và phát âm là tùy chọn, không tạo nội dung giả.
- Client cũ không gửi mã ngôn ngữ thì dùng `sourceLanguage`/`targetLanguage` trong cài đặt người dùng, sau đó fallback `en`/`vi`. Client mới có thể gửi mã ngôn ngữ rõ ràng.
- API trả thêm mã ngôn ngữ của vocab mà vẫn giữ `word`, `context`, `url`, `deck` và ID hiện hữu.
- Cập nhật trực tiếp hai file SQL schema hiện có và database cục bộ; không thêm file migration mới và không xóa dữ liệu vocab/SRS.
- Lookup hiện có qua Free Dictionary API chỉ có nguồn tiếng Anh; schema hỗ trợ nhiều ngôn ngữ nhưng không tự nhập từ điển đầy đủ.

## Kiểm chứng

- Kiểm tra tạo/sửa/xóa vocab giữ liên kết lexeme, từ loại/ngôn ngữ, deck và SRS.
- Kiểm tra các bảng từ điển có RLS đọc được cho người dùng đã xác thực, nhưng không cho người dùng sửa dữ liệu từ điển trực tiếp.
- Chạy kiểm tra SQL Learning Center, typecheck và build web.
