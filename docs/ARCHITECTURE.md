# Kiến trúc hiện tại

## Ranh giới

| Thành phần | Trách nhiệm |
| --- | --- |
| `apps/web/src/app/` | Trang Next.js và các route `/api/*` |
| `apps/web/src/features/*/server.ts` | Xác thực đầu vào, quy tắc nghiệp vụ, provider và dữ liệu của từng tính năng |
| `apps/web/src/lib/supabase/server.ts` | Tạo Supabase client phía server và xác thực người dùng |
| `apps/extension/entrypoints/` | Khai báo WXT cho background, hai content scripts, popup và Side Panel; popup/Side Panel render React UI từ `src/ui/react/` rồi nối vào controller |
| `apps/extension/src/features/` | Logic extension theo tính năng; `src/content/` và `src/ui/` chứa controller TypeScript, React view và stylesheet đang được entrypoint dùng |
| `apps/extension/src/shared/` | Adapter API, Chrome Storage, messaging và type riêng của extension |
| `packages/shared/` | Hợp đồng dữ liệu và logic thuần túy dùng chung: SRS, Recall, Deck, ngôn ngữ/CJK, Practice, Preferences |
| `packages/ui/` | Nguồn token CSS, asset thương hiệu và component React dùng chung |
| `supabase/migrations/` | Lược đồ Postgres và chính sách RLS |

Route API gọi feature module; feature module dùng `apps/web/src/lib/` và `apps/web/src/types/`. `packages/shared` chứa hợp đồng `Session`, `SavedWord`, `SavedSentence`, cue luyện tập, hàng đợi đồng bộ cùng logic thuần túy cho SRS, Recall, Deck, ngôn ngữ/CJK, Practice và Preferences. Web và extension import các hợp đồng này trực tiếp; package không phụ thuộc Chrome, Next hoặc React DOM. `packages/ui` là nguồn token CSS của hai app, đồng thời cung cấp component React và asset. Package không import app; app không import app khác. `apps/web/src/types/database.ts` chỉ phục vụ web và phản ánh migrations; migration là nguồn chuẩn của lược đồ. Test `workspace-boundaries.test.cjs` kiểm ranh giới import.

## Dữ liệu và quyền truy cập

Extension gọi `/api/*` qua background service worker. API dùng token người dùng với Supabase và RLS; lời gọi provider cũng đi qua API. Extension giữ cài đặt, cache và hàng đợi offline trong Chrome Storage. Vocab chờ lưu nằm trong `savedWords`; xóa chờ gửi trong `pendingDeletions`; lượt ôn chờ gửi trong `pendingReviews` với mutation ID; câu chờ gửi trong `pendingSentences`. Hàng đợi gắn owner ID, thử đồng bộ sau đăng nhập, khi trang tải và khi kết nối mạng trở lại; cache từ và SRS tách theo tài khoản. Trang preview dùng dữ liệu mẫu riêng trong trình duyệt, không đọc từ vựng của extension.

Chỉnh sửa từ chưa gửi nằm trong `pendingWordEdits`; bản ghi bị từ chối với HTTP 400 chuyển vào `rejectedSyncItems` theo chủ sở hữu, còn lỗi tạm thời giữ trong hàng đợi. Preferences chờ gửi được tách theo user trong `pendingPreferencesByOwner`; dữ liệu `pendingPreferences` cũ không có chủ được tài khoản đăng nhập đầu tiên nhận. API từ/câu hỗ trợ cursor `(saved_at desc, id asc)` và offset cũ. `upsert_user_vocabs` ghi nội dung theo thời gian và giữ các trường không rỗng; PATCH chỉnh sửa có chủ ý giữ lịch ôn. Nghĩa và phiên âm nằm trên vocab theo tài khoản. Web cache preferences theo user; thay đổi gửi tuần tự qua `/api/preferences`.

Các migration SQL tạo `user_preferences`, `vocabs`, `decks`, `sentences`, `reviews` và mô hình từ điển đa ngôn ngữ `languages`/`lexemes`/`forms`/`senses`. Mỗi vocab liên kết đến lexeme và ngôn ngữ đích, giữ nguyên ID/SRS/deck cùng bề mặt từ phục vụ client cũ. Bảng từ điển chỉ cho phép người dùng đã xác thực đọc; hàm `ensure_lexemes` tạo mục từ/form còn thiếu khi lưu vocab. Trigger giữ danh sách deck đồng bộ khi lưu/chuyển vocab và khi extension cập nhật preferences. `rename_deck` và `delete_deck` cập nhật Deck, vocab và preferences trong một giao dịch theo chủ tài khoản. `review_vocab` lưu lịch ôn có mutation ID chống gửi lặp; `learning_overview` tổng hợp dữ liệu tài khoản cho `/home`. Vocab, review và RPC Learning Center ràng buộc dữ liệu theo người dùng. Thuật ngữ domain nằm trong [`../GLOSSARY.md`](../GLOSSARY.md).

Preferences cũ có thể bổ sung Deck nhưng không xóa Deck không còn trong snapshot; xóa chỉ thực hiện qua RPC Deck. `learning_overview` tách từ mới khỏi từ đã học đến hạn. API auth, dịch và dictionary dùng rate limit theo tiến trình, không phải bộ đếm dùng chung giữa các instance; khóa SiliconFlow của server chỉ dùng cho người có phiên hợp lệ.

Navigation Learning Center nối `/home`, hub `/learning`, danh mục `/learning/youtube`, màn luyện `/learning/youtube/{id}` và `/learning/vocab`; landing ở `/`. Ba page `/vocabs`, `/sentences`, `/decks` đã gỡ, còn API và dữ liệu từ/câu/Deck vẫn hoạt động. `/learning/vocab` dùng `RecallDeckWorkspace` riêng: tải mọi trang vocab qua `/api/words?offset=`, ghép với Deck (kể cả Deck rỗng) từ `/api/decks`, giữ tùy chọn ôn theo Deck trong localStorage và gửi đánh giá qua `/api/reviews` bằng mutation ID. Các page Learning Center dùng token màu/tương tác trong `packages/ui/src/styles/tokens.css` qua `apps/web/src/styles/web-ui-theme.css`, cùng icon Lucide. Trang luyện YouTube điều khiển IFrame player và đồng bộ với cue của hai VTT NASA nằm trong `apps/web/public/lessons/` hoặc transcript người học nhập. Parser và validation trong `apps/web/src/features/learning-center/captions.ts` nhận SRT/VTT và văn bản có mốc thời gian; `transcript-storage.ts` lưu bản đã áp dụng trong localStorage theo user/video/language/source, không đồng bộ lên Supabase. Danh sách video gợi ý là danh sách biên tập nhỏ trong web, lấy thumbnail từ YouTube và khai báo riêng video nào có transcript sẵn; extension chỉ đọc cue hiện hữu trên trang YouTube. Hai luồng dùng chung các kiểu hợp đồng và phép chấm trong `packages/shared`, không dùng chung DOM controller.

`/learning/vocab` có tab câu đã lưu tại `?tab=sentences`, thao tác quản lý Deck gọi `/api/decks` và form thêm từ nhận ngôn ngữ nguồn/đích. Sidebar bài học YouTube giữ bốn tab tại chỗ (Subtitles, Words, Sentences, Sources), lấy từ/câu đã lưu qua API và lọc theo video.

Hai trang YouTube dùng `LearningCenterMenu` gọn trong header, dùng chung danh sách route và icon với `LearningCenterNav` ở Home/Learning.
Card tra từ trong màn luyện được render qua React portal vào `document.body`, lấy vị trí từ chữ đã bấm và gọi API dictionary/translate hiện có; cách này tách card khỏi vùng cuộn player/transcript.
Trang luyện giữ trạng thái ghi âm và dọn `MediaRecorder`/microphone trong `use-shadowing-recorder.ts`; CSS riêng của trang nằm ở `youtube-learning.css`, tải giữa `global.css` và `web-ui-theme.css` để giữ thứ tự cascade. Content script web nạp stylesheet Shadow DOM từ `web-bubble-styles.ts` và các helper tạo nội dung thuần túy từ `web-bubble-helpers.ts`.

## Bản dựng extension

`pnpm build:ext` chạy WXT và module React để tạo `.output/chrome-mv3/`, rồi copy sang `apps/extension/dist/` cho Chrome Load unpacked và bộ đóng gói có kiểm tra asset/credential. Mã runtime trong `src/` dùng TypeScript/TSX; `src/ui/icons.ts` cung cấp icon cho hai controller qua module import, không cần script global trong HTML. `pnpm package:extension` tạo ZIP tải về tại `apps/web/public/`; `pnpm build:web` gọi bước đóng gói trước Next build. Manifest phát hành do `wxt.config.ts` tạo. Token CSS được import từ `@lingora/ui/tokens.css`. Vercel dùng Root Directory `apps/web`; `supabase/` và script Supabase ở gốc repo.
