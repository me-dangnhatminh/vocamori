# Báo cáo: Deck và trang học YouTube

Ngày kiểm chứng: 2026-10-26.

## Kết quả

- Đổi thuật ngữ `Book` thành `Deck` trong schema nguồn hiện có, API, kiểu dùng chung, giao diện web, extension và tài liệu. Không tạo migration mới; schema database cục bộ được đổi trực tiếp và dữ liệu đã có vẫn được giữ.
- Triển khai màn luyện `/learning/youtube/{id}` theo [wireframe](../wireframe/youtube-learning.html), gồm transcript độc lập có thể đổi độ rộng, cue controls, lựa chọn Video/Shadowing/Dictation và bố cục màn hẹp.
- Thêm `lucide-react@1.61.0` vào web. Icon Lucide được dùng cho playback, seek, ghi âm, lưu/copy cue, transcript, chọn chế độ, sidebar và liên kết ngoài; nhãn truy cập vẫn mô tả hành động.

## Kiểm tra

- `pnpm build:web` — đạt sau khi thêm icon; Next.js biên dịch, kiểm kiểu và sinh API `/api/decks` cùng route `/learning/youtube`. Page `/decks` được gỡ sau đợt kiểm chứng này; xem [báo cáo tinh gọn route](web-route-and-ui-tokens.md).
- `pnpm typecheck` — đạt sau khi đổi thuật ngữ Deck.
- `pnpm --filter @lingora/extension test` — 61/61 đạt sau khi đổi thuật ngữ Deck và thêm test từ điển.
- `supabase/tests/learning_center.sql` chạy trên database Supabase cục bộ sau khi đổi schema — đạt.
- Chromium trên desktop và viewport 390×844 — danh mục có 5 liên kết video và icon Lucide; mở bài học theo ID, transcript có 36 cue, chọn mốc 00:12 và hoàn thành Dictation với độ chính xác 100%; cả hai kích thước không tràn ngang.

## Giới hạn

YouTube iframe có lúc hiện ảnh đại diện, có lúc hiện nền đen trong Chromium headless; phát video thật, micro Shadowing và tra từ chưa được xác nhận đầu cuối. Mục kiểm tra này vẫn mở trong [trạng thái dự án](../STATES.md).

## Cập nhật: danh mục video và route theo ID

- `/learning/youtube` hiện là danh mục; mỗi thẻ mở `/learning/youtube/{id}`. Trang theo ID giữ workspace luyện hiện có, và URL người học nhập trong player cập nhật route. Điều hướng YouTube vẫn active ở cả danh mục lẫn trang theo ID.
- `pnpm typecheck`, `pnpm build:web` và kiểm tra Chromium cho cả danh mục lẫn route theo ID — đạt sau khi hoàn thiện OntoLex. Việc phát video thật vẫn thuộc giới hạn ở trên.

## Cập nhật: căn lại màn luyện theo wireframe

- Đối chiếu cấu trúc trong wireframe với trang theo ID: giữ header 72px, vùng video/phụ đề bên trái và transcript bên phải khoảng 36%, thanh điều khiển ở đáy cột trái, sidebar cuộn riêng và xếp dưới player trên màn hẹp.
- Gộp điều khiển Video thành thanh tiến trình và một hàng phát/chuyển cue/tự tạm dừng/thời gian; Shadowing và Dictation dùng hàng điều khiển ba vùng. Giữ nguồn video, tốc độ, cài đặt phụ đề và menu chế độ thật.
- Đưa Dictation vào vùng phụ đề: nhập trực tiếp lên các ô ký tự, hiện ký tự đúng/sai và gợi ý lần lượt từng từ đầu câu, chấm bằng phép chấm văn bản hiện có, cho thử lại. Shadowing vẫn ghi âm/nghe lại và so khớp transcript.
- Sidebar có bốn mục cùng nhịp với wireframe. Mục thứ tư mở nguồn transcript và biểu mẫu nhập thực tế; không sao chép Summary hoặc AI transcribe mô phỏng của wireframe. Words/Sentences tiếp tục dẫn đến bộ sưu tập thật.
- Giữ trạng thái rỗng, nhập SRT/VTT, lưu/copy câu, tra từ, đổi video, thu gọn sidebar và resize bằng chuột/bàn phím. Chuyển về Video khi đổi video hoặc bỏ transcript để không kẹt ở chế độ luyện không có cue.

### Kiểm chứng cập nhật

- `pnpm --dir apps/web exec next build` — đạt, gồm biên dịch CSS, kiểm kiểu và route `/learning/youtube/[id]`.
- `pnpm --dir apps/web typecheck` — đạt khi chạy sau build.
- `node --test apps/extension/tests/workspace-boundaries.test.cjs` — đạt.
- `git diff --check` — đạt.

Đã chạy Chromium cache với thư viện hệ thống cục bộ, chụp ảnh desktop/mobile và kiểm tra chọn cue, chấm Dictation. Sửa hướng dẫn dưới player khi transcript đã tải nhưng thời điểm video chưa rơi vào cue nào. Một lần build có cache `.next` lỗi runtime; sau khi làm sạch thư mục build, Next.js build và phục vụ route trên máy chủ production thành công.

### Kiểm chứng bổ sung cho bản căn lại

- Build Next.js trong bản sao cô lập tại `/tmp` đạt. Kiểm tra ở đó để tránh tiến trình `next dev` khác ghi đè thư mục `.next` của repo khi Playwright đang chạy.
- Playwright với tài khoản, bản dịch và player mô phỏng tại 1440×900, 390×844, 320×700: header 72/64px, sidebar khoảng 36% ở desktop và xếp dưới player ở mobile, không tràn ngang, transcript cuộn riêng, resize bằng phím, phát/tạm dừng, lưu cue, Dictation che đáp án/gợi ý/chấm/thử lại, Shadowing chấm và tự cuộn kết quả vào tầm nhìn, Sources mở biểu mẫu nhập, đổi sang video không transcript và vô hiệu hóa chế độ luyện — đều đạt. Ảnh chụp ba kích thước được đối chiếu với wireframe; lỗi header xuống hàng ở 320px được sửa sau lần chụp đầu.
- IFrame YouTube thật của bài NASA `l_hKP_WhKi4` tải với thời lượng 2:26. Sau khi bấm Play trong iframe, nút Pause/Play của trang dừng ở 0:04 rồi tiếp tục tới 0:05; bấm cue 0:12 đưa video đến 0:12 và phụ đề hiện đúng câu. Không có lỗi JavaScript hoặc thông báo lỗi player trong lần thử.
- Phát hiện ở thời điểm 0 trước cue đầu 10ms: vùng phụ đề rỗng dù transcript đã tải. `cueIndexForStudyTime` nay giữ cue đầu hoặc cue trước đó trong khoảng trống; test hồi quy cho trước cue đầu, giữa cue và sau cue cuối đạt. `node --test apps/extension/tests/learning-center.test.cjs` và `pnpm --dir apps/web typecheck` đều đạt sau sửa.

Giới hạn còn lại: trong Chromium headless, nút Play của trang chưa khởi phát video từ trạng thái chưa từng phát; lần đầu cần bấm Play trong iframe. Chưa kiểm tra micro Shadowing, provider tra từ, hoặc xác thực/lưu dữ liệu end-to-end với Supabase thật; Playwright ở trên dùng tài khoản và API phụ trợ mô phỏng. Các mục này vẫn mở trong [trạng thái dự án](../STATES.md).
