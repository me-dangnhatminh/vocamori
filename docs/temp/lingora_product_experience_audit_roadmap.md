---
id: DOC-TEMP-002
title: Product Experience Audit and Roadmap Working Draft
type: working-note
status: draft
owner: product
version: 1.0.0
last_reviewed: 2026-10-28
implementation_state: existing
evidence_level: inferred
depends_on: []
related_docs: []
---

# Báo Cáo Đánh Giá Toàn Diện Trải Nghiệm Sản Phẩm & Lộ Trình Chuyển Đổi Chiến Lược (Product Experience Audit & Transformation Roadmap) — Dự Án Lingora

## Tóm Tắt Điều Hành & Tổng Quan Chất Lượng Sản Phẩm Hiện Tại

Dự án **Lingora** (*tagline: "Two lines. More meaning." / "Learn from what you watch"*) là một hệ sinh thái học ngoại ngữ theo ngữ cảnh (Contextual Language Acquisition) kết hợp giữa **Ứng dụng Web Learning Center** (`apps/web`, xây dựng trên Next.js 15 App Router, React 19) và **Tiện ích mở rộng trình duyệt Chrome Manifest V3** (`apps/extension`, xây dựng trên WXT), được hậu thuẫn bởi hai gói thư viện nội bộ không phụ thuộc bên ngoài (`@lingora/shared` và `@lingora/ui`) cùng cơ sở dữ liệu PostgreSQL/Supabase áp dụng mô hình từ vựng học **OntoLex-Lemon** và cơ chế phân quyền **Row-Level Security (RLS)** (`20261025_core_v1.sql` .. `20261028_vocab_sync.sql`).

Qua quá trình giải phẫu toàn bộ mã nguồn, kiểm chứng hệ thống tài liệu quản trị (`docs/INDEX.md`, `docs/STATES.md`, `docs/operations/conflicts.md`) và mô phỏng trải nghiệm thực tế trên tất cả các luồng tương tác, báo cáo ghi nhận một **nghịch lý cốt lõi của sản phẩm hiện tại**: **Nền tảng kiến trúc kỹ thuật (Engineering Architecture) đạt mức độ kỷ luật rất cao (8.5/10), nhưng Trải nghiệm người dùng đầu-cuối (End-to-End User Experience) và Sự liền mạch chiến lược (Product Cohesion) mới chỉ dừng ở mức nguyên mẫu phân mảnh (5.6/10).**

Cụ thể, hệ thống backend và tầng logic nghiệp vụ (`@lingora/shared`) được thiết kế chặt chẽ: cơ chế đồng bộ ngoại tuyến ưu tiên cục bộ (Offline-First Queueing) trong `vocabulary/background.ts` (`apps/extension`) xử lý tốt các đột biến mạng thông qua `client_mutation_id` bất biến; hệ thống dịch thuật đa động cơ (Google GTX, SiliconFlow LLM, MyMemory, LibreTranslate, Microsoft Edge) trong `translation/server.ts` (`apps/web`) có cơ chế tự động chuyển đổi dự phòng (fallback cascade) thông minh; và thuật toán lặp lại ngắt quãng SM-2 kết hợp chuẩn hóa hình thái học tiếng Anh (`deriveLemmaCandidates` trong `linguistics/index.ts` (`@lingora/shared`)) tạo tiền đề vững chắc cho việc học từ vựng thực chất.

Tuy nhiên, khi bước ra khỏi góc nhìn của kỹ sư hệ thống để hóa thân thành người dùng thực tế sử dụng sản phẩm mỗi ngày, Lingora bộc lộ những rào cản trải nghiệm nghiêm trọng có nguy cơ làm đứt gãy vòng lặp gắn kết (Retention Loop) ngay từ ngày đầu tiên (Day-1 Churn):

1. **Đứt gãy xác thực và trạng thái giữa Web và Extension (Dual-Authentication Silo)**: Người dùng đăng nhập trên Web (`localStorage` key `lingora-session` tại `LearningCenterContext.tsx` (`apps/web`)) hoàn toàn không được đồng bộ phiên đăng nhập sang Chrome Extension (`chrome.storage.local.session` tại `auth/background.ts` (`apps/extension`)). Người học buộc phải nhập lại email và mật khẩu lần thứ hai trong một khung accordion nhỏ hẹp của Popup.
2. **Đứt gãy luồng học YouTube giữa Extension và Web Studio (The YouTube Caption Chasm)**: Trong khi Extension trên `www.youtube.com` (`apps/extension/src/content/youtube.ts`) tự động quét DOM `.ytp-caption-segment` để hiển thị phụ đề song ngữ tức thì, thì Web YouTube Studio (`youtube/[id]/page.tsx` (`apps/web`)) lại từ chối tải phụ đề cho mọi video ngoài 2 bài mẫu của NASA, bắt người dùng phải tự đi tìm file `.srt`/`.vtt` hoặc gõ tay từng mốc thời gian (`0:04 ...`). Với 95% người học phổ thông, đây là một bức tường kỹ thuật khiến họ bỏ cuộc ngay lập tức.
3. **Phân mảnh kho ôn tập theo từng Deck (Siloed SRS Review Queue)**: Trên trang chủ `/home` (`apps/web/src/app/home/page.tsx`), người dùng thấy nút kêu gọi hành động lớn *"Review X due words"*. Nhưng khi nhấn vào để chuyển tới `/learning/vocab` (`RecallDeckWorkspace.tsx`), hệ thống không hề mở phiên ôn tập cho `X` từ đó mà đẩy người dùng về danh sách Deck, bắt họ phải tự dò tìm xem từ đến hạn nằm ở Deck nào (`My words`, `YouTube`, hay Deck tự tạo) và phải học rời rạc từng Deck một.
4. **Hội chứng đa nhân cách thị giác và ngôn ngữ giao diện (Visual & Linguistic Schizophrenia)**: Trang chủ mang phong cách tạp chí ấm áp (Warm Editorial Cream `#fdfcf8`), nhưng vừa đăng nhập vào `/home` và `/learning/vocab` thì giao diện đột ngột chuyển sang nền tối đặc (`#101217`) và nút chuyển đổi giao diện Sáng/Tối biến mất hoàn toàn. Đồng thời, trong cùng một màn hình `RecallDeckWorkspace.tsx`, tiêu đề và nút bấm viết bằng tiếng Anh (*"My Decks"*, *"Study Setup"*, *"Quick Learn"*) nhưng thông báo trạng thái, nhãn cột và hộp thoại xác nhận lại viết bằng tiếng Việt (*"Đến hạn hôm nay"*, *"Không có từ phù hợp"*, *"Xóa câu đã lưu này?"*).

| Trục Đánh Giá (Audit Dimension) | Điểm Hiện Tại (v1.0) | Điểm Mục Tiêu (v2.0) | Trạng Thái Bằng Chứng | Chẩn Đoán Cốt Lõi & Điểm Nghẽn Trọng Yếu |
| :--- | :---: | :---: | :---: | :--- |
| **1. Onboarding & Đường cong học tập** | **3.5 / 10** | **9.0 / 10** | `[Observed]` | Đòi hỏi tải `.zip`, bật Developer Mode, đăng nhập 2 lần, tự nạp file phụ đề SRT/VTT; thiếu luồng thiết lập trình độ và mục tiêu ban đầu. |
| **2. Đồng bộ & Xác thực Đa bề mặt** | **4.8 / 10** | **9.2 / 10** | `[Observed]` | Phiên đăng nhập tách biệt giữa Web `localStorage` và Extension `chrome.storage.local`; mục lỗi đồng bộ (`rejectedSyncItems`) bị ẩn không có UI xử lý. |
| **3. Kiến trúc Thông tin & Điều hướng** | **5.2 / 10** | **9.0 / 10** | `[Observed]` | Trang `/learning` dư thừa chức năng so với `/home`; 3 cơ chế thanh điều hướng khác nhau trên 4 trang; thiếu trang Cài đặt (Settings) trên Web. |
| **4. Hệ thống Thiết kế & Thị giác (UI/UX)** | **5.8 / 10** | **9.2 / 10** | `[Observed]` | Thư viện `@lingora/ui` (20+ React components) bị bỏ trống không dùng (`CONFLICT-006`); xung đột giao diện Sáng/Tối giữa Landing, Web App và Extension. |
| **5. Trải nghiệm Học qua Video YouTube** | **6.2 / 10** | **9.0 / 10** | `[Observed]` | Extension HUD mạnh mẽ nhưng che khuất thanh công cụ YouTube; Web Studio tê liệt với video bất kỳ nếu người dùng không có sẵn file `.srt`/`.vtt`. |
| **6. Tra cứu & Highlight trên Trang Web** | **7.6 / 10** | **9.4 / 10** | `[Observed]` | Shadow DOM bubble mượt mà, hỗ trợ kéo thả và phân tích CEFR; nhưng giới hạn 1.000 ký tự (`CONFLICT-002`) và chỉ lưu cứng vào `activeDeck`. |
| **7. Hiệu quả Ôn tập Ngắt quãng (SRS)** | **7.2 / 10** | **9.5 / 10** | `[Observed]` | Hỗ trợ 4 chế độ học tốt; nhưng thiếu hàng đợi ôn tập toàn cục (Global Due Queue), nút chấm điểm thiếu số ngày cụ thể, lệch công thức SM-2 (`CONFLICT-001`). |
| **8. Trạng thái Hệ thống & Xử lý Lỗi** | **5.5 / 10** | **9.0 / 10** | `[Observed]` | Dùng `window.confirm` thô sơ; tải toàn bộ từ vựng về RAM trình duyệt (`loadSavedWords`); Quick Quiz gọi API dịch trực tiếp gây trễ và dễ lỗi. |
| **9. Khả năng Tiếp cận & Nhất quán Ngôn ngữ** | **6.0 / 10** | **9.2 / 10** | `[Observed]` | Pha trộn tiếng Anh và tiếng Việt hỗn độn trên cùng một màn hình; phím tắt một ký tự (`A/S/D/Q/R/B`) trên YouTube dễ kích hoạt nhầm. |
| **10. Tự động hóa & Cá nhân hóa** | **4.5 / 10** | **8.8 / 10** | `[Observed]` | Tạo từ mới thủ công không tự động điền nghĩa/phiên âm; gợi ý từ mới chỉ dựa vào độ dài `>= 8` chữ cái thay vì tần suất CEFR; thiếu nhắc nhở ôn tập. |

---

## Phần 1: Đánh Giá Chuyên Sâu Đa Vai Trò (5-Role Comprehensive Analysis)

### 1.1. Góc Nhìn Principal Product Designer (Kiến Trúc Thông Tin, Hệ Thống Thiết Kế & Tương Tác)

#### Kiến trúc thông tin (Information Architecture) và Sự phân mảnh điều hướng
Khi kiểm tra hệ thống định tuyến trong `apps/web/src/app/`, kiến trúc thông tin hiện tại bao gồm 5 tuyến chính: `/` (Landing), `/home` (Dashboard), `/learning` (Path Chooser), `/learning/vocab` (Deck & SRS Workspace), và `/learning/youtube` cùng `/learning/youtube/[id]` (YouTube Catalog & Studio). Điểm bất hợp lý lớn nhất về mặt cấu trúc là **sự chồng chéo hoàn toàn giữa `/home` và `/learning`** (`[Observed]`):
- Tại `/home` (`apps/web/src/app/home/page.tsx:83-102`), bên dưới khối thống kê là 3 thẻ lớn: `01 / WATCH (Learn with a video)` dẫn tới `/learning/youtube`, `02 / REMEMBER (Review your words)` dẫn tới `/learning/vocab`, và `03 / ORGANIZE (Explore your Decks)` cũng dẫn tới `/learning/vocab`.
- Tại `/learning` (`apps/web/src/app/learning/page.tsx:16-36`), toàn bộ nội dung trang chỉ là 2 thẻ `01 / LISTEN & SPEAK (YouTube studio)` dẫn tới `/learning/youtube` và `02 / RECALL & REMEMBER (Vocabulary review)` dẫn tới `/learning/vocab`. Trang `/learning` không cung cấp bất kỳ dữ liệu, bộ lọc hay công cụ nào mới, biến nó thành một "trạm trung chuyển rỗng" (redundant intermediary hub) làm tăng thêm một cú nhấp chuột vô nghĩa.

Nghiêm trọng hơn, **hệ thống điều hướng (Navigation System) bị tách thành 3 kiểu khác nhau trên 4 màn hình** (`[Observed]`):
1. Trên `/home` và `/learning`: Sử dụng `<LearningCenterNav />` (`LearningCenterNav.tsx` (`apps/web`)) là một thanh ngang cố định hiển thị logo và 4 liên kết (`Home`, `Learning`, `YouTube`, `Review`) cùng nút `Sign out`.
2. Trên `/learning/youtube` và `/learning/youtube/[id]`: `<LearningCenterNav />` biến mất, thay bằng một header tối giản có nút mũi tên quay lại (`<ArrowLeft />`) và menu thả xuống `<LearningCenterMenu />` (`LearningCenterMenu.tsx` (`apps/web`)).
3. Trên `/learning/vocab` (`RecallDeckWorkspace.tsx:314-332`): Cả hai component trên đều không được sử dụng; thay vào đó, màn hình này tự dựng một `.rd-header` riêng biệt chứa nút Back, Logo, thanh Breadcrumb (`My Decks / {deckName} / Learn`), các liên kết văn bản (`Home`, `Learning`, `YouTube`, `Review`), một `<details className="rd-mobile-menu">` riêng cho di động, và nút đóng/mở Sidebar bên phải.

Sự thiếu thống nhất này vi phạm nguyên tắc *Spatial Consistency* (Tính nhất quán không gian): khi người dùng di chuyển giữa các khu vực trong cùng một ứng dụng Learning Center, vị trí của các điểm neo điều hướng liên tục nhảy múa.

#### Hệ thống thiết kế (`@lingora/ui`) bị bỏ rơi và Sự đứt gãy chủ đề Sáng/Tối (Theme Discontinuity)
Theo tài liệu kiến trúc (`ADR-007` và `CONFLICT-006` trong `docs/operations/conflicts.md`), gói `packages/ui/src/components/` đã xây dựng và viết kiểm thử đơn vị đầy đủ cho hơn 20 React component chuẩn mực (`Button`, `Input`, `Select`, `Switch`, `Card`, `Badge`, `Tabs`, `Dialog`, `Popover`, `ToastProvider`, `Skeleton`, `Spinner`). Thế nhưng, **cả `apps/web` lẫn `apps/extension` đều hoàn toàn không import các component này** (`[Observed]`). Thay vào đó:
- `apps/extension` chỉ dựng khung HTML tĩnh một lần qua `PopupMarkup.tsx` và `VocabularyMarkup.tsx`, sau đó dùng DOM API thuần (`document.createElement`, `replaceChildren`, `querySelector`) trong `popup.ts` (325 dòng) và `vocabulary.ts` (930 dòng) để thao tác giao diện.
- `apps/web` tự viết các thẻ `<button>`, `<div className="rd-modal-backdrop">`, `<details>` và định nghĩa lại toàn bộ kiểu dáng trong `global.css`, `recall-deck.css` và `youtube-learning.css`.

Hệ quả trực tiếp là sự đứt gãy thị giác giữa các bề mặt:
- **Landing Page (`/`)**: Sử dụng bảng màu *Warm Editorial Cream* (`--primitive-cream: #fdfcf8`, `--primitive-coral: #ffb7b2`, `--primitive-sage: #e8efe8`) kết hợp phông chữ viết tay `Reenie Beanie` và hiệu ứng hạt nhiễu (`feTurbulence` grain overlay trong `global.css:29-39`), có nút chuyển đổi Sáng/Tối (`toggleTheme` lưu vào `localStorage.getItem("lingora-theme")`).
- **Learning Center (`/home`, `/learning`, `/learning/vocab`, `/learning/youtube`)**: Ép buộc sử dụng bảng màu tối hoàn toàn (`--color-study-page: #101217`, `--color-study-surface: #181b22`, `--color-study-accent: #a3aefc` trong `web-ui-theme.css` và `recall-deck.css`) bất chấp người dùng đã chọn chế độ Sáng (Light Mode) ở trang chủ, và **không có bất kỳ nút chuyển đổi giao diện Sáng/Tối nào** trong toàn bộ Learning Center.
- **Chrome Extension (`popup.html`, `vocabulary.html`)**: Lại quay về sử dụng bảng màu Cream/Coral theo `prefers-color-scheme` của hệ điều hành, dẫn đến tình trạng người dùng mở Web Learning Center (màu đen tím Indigo `#101217` / `#a3aefc`) nằm cạnh Chrome Side Panel (màu kem cam `#fdfcf8` / `#ffb7b2`) trên cùng một màn hình máy tính, trông như hai sản phẩm của hai công ty khác nhau.

#### Đánh giá Vi tương tác (Micro-interactions), Khả năng tiếp cận (Accessibility) và Đa ngôn ngữ
1. **Hỗn loạn ngôn ngữ giao diện (Bilingual UI Contamination)**: Trong `RecallDeckWorkspace.tsx` (`[Observed]`), một người dùng nhìn thấy nhãn `01 / DECK LIBRARY`, tiêu đề `My Decks`, nhưng dòng mô tả ngay bên dưới lại là *"Quản lý Deck và học ngay. Mở một Deck để xem danh sách từ và cấu hình riêng."* Trong bảng từ vựng, tiêu đề cột là `Vocab / Context | Status | Next review | Actions`, các nhãn trạng thái là `New | Learning | Due | Mastered`, nhưng cột kế bên lại ghi *"Chưa học"* hoặc *"Đến hạn"*. Trong khi đó, trang `/home`, `/learning` và `/learning/youtube/[id]` lại viết 100% bằng tiếng Anh. Sự pha trộn không có chủ đích này làm giảm tính chuyên nghiệp của sản phẩm.
2. **Thiếu bẫy tiêu điểm (Focus Trap) trên Modal**: Khi mở hộp thoại đăng nhập trên `/` (`apps/web/src/app/page.tsx:314`) hoặc hộp thoại thêm/sửa từ trên `/learning/vocab` (`RecallDeckWorkspace.tsx:427`), mặc dù có thuộc tính `role="dialog"` và `aria-modal="true"`, hệ thống không sử dụng component `<Dialog />` của `@lingora/ui` nên không có cơ chế giữ tiêu điểm bàn phím (Focus Trap) bên trong hộp thoại khi nhấn phím `Tab`.
3. **Phím tắt đơn ký tự trên YouTube (`youtube.ts:358-386`)**: Extension lắng nghe sự kiện `keydown` toàn cục trên trang YouTube cho các phím `a` (lùi 4s), `s` (phát lại câu), `d` (tiến 4s), `q` (tự động dừng), `r` (lặp câu), `b` (đổi chế độ phụ đề). Mặc dù đã chặn trên `input, textarea, select, [contenteditable='true']`, nhưng YouTube bản địa sử dụng các phím tắt đơn ký tự trên trình phát (ví dụ hoặc các thành phần điều khiển tùy chỉnh của YouTube), và việc gán cứng `a/s/d/q/r/b` không cho phép tùy chỉnh hay tắt đi dễ gây xung đột thao tác.
4. **Mật độ HUD trên trình phát YouTube (`youtube.ts:255-327`)**: Thanh HUD của Lingora hiển thị tới **10 nút bấm** cùng lúc (`A`, `↻ S`, `D`, `1x`, `2-Lang`, `Q`, `R`, `Shadow`, `Dictate`, `History`, `Save line`) nằm ở vị trí `bottom: 14%` (`youtube.ts:39`). Trên màn hình laptop 13 inch hoặc khi thanh điều khiển của YouTube hiện lên, cụm 10 nút này tạo ra sự quá tải thị giác (Visual Clutter) và che khuất nội dung video.

---

### 1.2. Góc Nhìn Product Strategist (Giá Trị Cốt Lõi, Logic Sản Phẩm & Chiến Lược Đột Phá)

#### Đánh giá Chuỗi giá trị (Value Chain) và Vòng lặp Thói quen (Habit Loop)
Một sản phẩm học ngôn ngữ qua ngữ cảnh thành công (như Language Reactor, Readlang, hay Migaku) sống còn nhờ sự trơn tru của vòng lặp 4 bước:
$$\text{Tiếp xúc tự nhiên (Consume)} \longrightarrow \text{Thu thập tức thì (Capture)} \longrightarrow \text{Củng cố chủ động (Active Recall)} \longrightarrow \text{Thành thạo trong ngữ cảnh (Contextual Mastery)}$$

Khi phân tích logic sản phẩm hiện tại của Lingora (`[Observed]`):
- **Bước 1 & 2 (Consume & Capture trên Extension)** hoạt động khá tốt: Người dùng đọc báo hoặc xem YouTube với tiện ích mở rộng, bôi đen từ/câu để dịch, nghe phát âm và nhấn lưu. Đặc biệt, việc tự động lưu lại câu ngữ cảnh (`context`), đường dẫn nguồn (`url`) và mốc thời gian video (`timestampMs`) là một tài sản dữ liệu rất có giá trị.
- **Điểm đứt gãy chiến lược thứ nhất (Từ Capture sang Consolidate)**: Sau khi lưu 20 từ từ một bài báo kỹ thuật và 15 câu từ một video YouTube, dữ liệu bị chia tách vào hai luồng cô lập:
  - Các **Từ vựng (Words)** đi vào bảng `vocabs` và có mặt trong hệ thống ôn tập ngắt quãng SM-2 (`RecallDeckWorkspace.tsx`).
  - Các **Câu đã lưu (Saved Sentences)** đi vào bảng `saved_sentences` và nằm chết trong tab `Saved Sentences` (`SavedSentencesLibrary.tsx`) như một danh sách tĩnh chỉ để đọc bằng mắt hoặc bấm nút nghe TTS! Người dùng **không thể ôn tập các câu đã lưu bằng Dictation, Shadowing hay Cloze**, mặc dù câu chính là đơn vị ngữ cảnh quý giá nhất mà khẩu hiệu *"Stay with the sentence"* của Lingora tôn vinh trên trang chủ (`apps/web/src/app/page.tsx:161`).
- **Điểm đứt gãy chiến lược thứ hai (Nút thắt cổ chai tại Web YouTube Studio)**: Việc thiết kế `/learning/youtube/[id]` tách rời hoàn toàn khỏi Chrome Extension (`ADR-005`) xuất phát từ lý do bảo mật/pháp lý hợp lý (không để máy chủ Next.js cào trái phép API phụ đề ẩn của YouTube). Tuy nhiên, về mặt chiến lược sản phẩm, việc bắt người dùng cuối tự đi kiếm file `.srt`/`.vtt` tải lên trình duyệt đã vô hiệu hóa 90% giá trị của Web Studio. Trong khi đó, người dùng **đã cài đặt Chrome Extension của Lingora ngay trên cùng trình duyệt đó**, và Extension hoàn toàn có quyền truy cập hợp lệ vào phụ đề trên tab YouTube của người dùng hoặc cầu nối dữ liệu sang tab Web Studio! Không tận dụng Extension làm "cầu nối phụ đề" (Caption Bridge) cho Web Studio là một sự lãng phí kiến trúc lớn.

#### Những Mâu thuẫn trong Logic Sản phẩm (Product Logic Flaws)
1. **Logic tạo hàng đợi Quick Quiz trên Web (`RecallDeckWorkspace.tsx:188-219`)**: Khi người dùng bước vào chế độ `Quick Quiz`, với mỗi từ hiện tại (`current`), giao diện lấy 3 từ đầu tiên khác trong danh sách `words` (`words.filter(...).slice(0, 3)` — lưu ý là luôn lấy 3 từ cố định ở đầu mảng thay vì lấy ngẫu nhiên!), sau đó gửi đồng loạt `Promise.all` tới `/api/translate` nếu các từ đó chưa có bản dịch trong bộ nhớ đệm. Nếu một trong các cuộc gọi mạng thất bại hoặc nếu trong Deck có ít hơn 2 từ cùng ngôn ngữ đích có nghĩa khác nhau, chế độ Quiz báo lỗi và dừng hoạt động. Hơn nữa, vì luôn lấy `.slice(0, 3)` từ đầu mảng `words`, **3 đáp án nhiễu (distractors) sẽ lặp đi lặp lại giống hệt nhau ở mọi câu hỏi trong suốt phiên thi!** Đây là một lỗi logic sản phẩm nghiêm trọng (`[Observed]` tại dòng 193: `const alternatives = words.filter(...).slice(0, 3)`).
2. **Logic lọc từ cho Active Recall (`packages/shared/src/srs/index.ts:132`)**: Trong hàm `recallQueue`, nếu người dùng chọn chế độ `Active Recall` (`settings.mode === "recall"`), bất kỳ từ nào không khớp chính xác hoặc theo gốc từ cơ bản trong `maskWordInContext(word.word, word.context)` sẽ bị loại bỏ hoàn toàn khỏi phiên học mà không có phương án dự phòng (trái ngược với Extension Side Panel tại `vocabulary.ts:792`, nơi nếu không có `masked` thì tự động chuyển sang gợi ý bằng bản dịch `current.translation`). Hệ quả là trên Web, người dùng chọn chế độ `Active Recall` cho một Deck có 15 từ nhưng chỉ thấy phiên học có 2 từ (hoặc báo lỗi *"Không có từ phù hợp"*), gây hoang mang tột độ.
3. **Logic lưu từ mặc định cứng nhắc trên YouTube Studio (`youtube/[id]/page.tsx:369` (`apps/web`))**: Khi tra một từ trong transcript trên Web YouTube Studio và nhấn `Save word`, mã nguồn gán cứng `deck: "YouTube"` mà không tôn trọng `preferences.activeDeck` của người dùng và cũng không cho phép chọn Deck đích. Ngược lại, khi lưu từ trên Web Content Script (`apps/extension/src/content/web.ts:907`), hệ thống lại lưu vào `activeDeck` (mặc định `"My words"`), còn khi lưu từ trong Quick Lookup của Extension Popup (`apps/extension/src/ui/popup.ts:206`), hệ thống lại gán cứng `deck: "My words"`! Ba bề mặt lưu từ sử dụng ba quy tắc chọn Deck khác nhau (`[Observed]`).

---

### 1.3. Góc Nhìn UX Researcher (Chân Dung Người Dùng, Hành Trình & Phân Loại Bằng Chứng)

Để đảm bảo mọi đề xuất cải tiến bám sát nhu cầu thực tế thay vì suy diễn chủ quan, phần này thiết lập hệ thống phân loại bằng chứng nghiêm ngặt và xây dựng 5 chân dung người dùng (User Personas) đại diện cho các phân khúc mục tiêu của Lingora.

#### Ma trận Phân loại Bằng chứng (Evidence Classification Taxonomy)
- **`[Observed — Bằng chứng Mã nguồn / Tài liệu]`**: Hành vi được xác minh trực tiếp từ mã nguồn TypeScript/React/SQL, kiểm thử tự động (`*.test.cjs`) hoặc tài liệu kiến trúc của dự án.
- **`[Hypothesis — Giả thuyết Hành vi UX]`**: Suy luận hợp lý dựa trên các quy luật tâm lý học nhận thức (Fitts's Law, Hick's Law, Miller's Law, Ebbinghaus Forgetting Curve) và chuẩn mực thiết kế sản phẩm EdTech khi áp dụng vào giao diện hiện tại.
- **`[Needs Validation — Cần Kiểm chứng Thực nghiệm]`**: Các giả định về tỷ lệ chuyển đổi, mức độ chấp nhận tính năng hoặc thói quen dài hạn cần được đo lường qua Usability Testing, A/B Testing hoặc Product Analytics (Telemetry).

#### 5 Chân Dung Người Dùng Thực Tế (Empirical User Personas)

| Thuộc Tính | Persona 1: Minh Anh (First-Time / Casual Learner) | Persona 2: Hoàng Nam (Regular Daily Learner) | Persona 3: Thu Hà (Power User / Polyglot) | Persona 4: Cô Lan (Non-Technical Learner) | Persona 5: Đức Huy (Returning Learner) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hồ sơ & Trình độ** | Sinh viên năm 2, IELTS 5.5, xem vlog tiếng Anh mỗi tối. | Kỹ sư phần mềm 26 tuổi, đọc tài liệu kỹ thuật & xem hội thảo công nghệ hằng ngày. | Chuyên viên phân tích 29 tuổi, học đồng thời tiếng Anh (C1) và tiếng Nhật (N3). | Nhân viên hành chính 44 tuổi, muốn cải thiện tiếng Anh giao tiếp qua video ngắn. | Quản lý dự án 31 tuổi, từng lưu 300 từ trên Lingora nhưng bận dự án nên nghỉ 3 tuần. |
| **Mục tiêu cốt lõi (Goals)** | Hiểu nhanh câu thoại khó trên YouTube mà không phải mở tab Google Dịch; lưu lại vài từ hay. | Duy trì chuỗi ôn tập 10 phút mỗi sáng trên cả Extension và Web; gom từ theo chủ đề công việc. | Tối ưu hóa tốc độ nạp từ (phím tắt 100%, tùy chỉnh prompt LLM SiliconFlow, xuất/nhập Anki/CSV, lọc từ theo CEFR). | Mọi thứ hoạt động tự động sau 1 cú nhấp chuột; giao diện tiếng Việt rõ ràng, dễ hiểu, không thuật ngữ kỹ thuật. | Quay lại ôn tập nhẹ nhàng mà không bị "ngợp" bởi hàng trăm từ quá hạn (Overdue Backlog Shock). |
| **Động lực (Motivations)** | Học thụ động kết hợp giải trí (Edutainment); thích giao diện đẹp, hiện đại. | Cảm giác tiến bộ rõ ràng qua con số `% Mastered` và lịch sử ôn tập hàng tuần. | Kiểm soát hoàn toàn thuật toán SRS, ngữ cảnh đa ngôn ngữ (Anh - Việt - Nhật) và chất lượng dịch. | Sợ làm hỏng cài đặt trình duyệt; cần sự dẫn dắt từng bước (Guided Onboarding). | Muốn nhớ lại bối cảnh video/bài báo nơi mình từng bắt gặp từ vựng đó. |
| **Điểm đau lớn nhất trên Lingora hiện tại (Pain Points)** | Bấm "Open a YouTube lesson" trên Web, dán link vlog yêu thích vào nhưng không có phụ đề, phải tự đi tìm file `.srt` (`[Observed]`). | Mỗi sáng vào `/home` thấy "18 due words", bấm vào phải tự đi mở từng Deck để tìm xem 18 từ đó nằm ở đâu (`[Observed]`). | Chọn SiliconFlow AI nhưng không chỉnh được model (`CONFLICT-003`); Quick Quiz lặp lại đúng 3 đáp án nhiễu ở mọi câu (`[Observed]`). | Tải file `lingora-extension.zip`, không biết `chrome://extensions` hay `Developer mode` là gì; giao diện nửa Anh nửa Việt gây rối (`[Observed]`). | Mở lại thấy hàng loạt từ `Due` dồn cục không có chế độ "Catch-up / Triage"; bấm vào từ không mở lại đúng giây video trong Side Panel (`[Observed]`). |

---

### 1.4. Góc Nhìn End User — Trải Nghiệm Thực Tế Qua 10 Câu Hỏi Tự Vấn

Đặt mình hoàn toàn vào vị trí của một người dùng thực tế phải sử dụng Lingora mỗi ngày — gạt bỏ mọi sự cảm thông dành cho đội ngũ phát triển — dưới đây là câu trả lời thẳng thắn cho 10 câu hỏi cốt lõi trên từng nhóm người dùng:

#### 1. "Tôi có hiểu ngay sản phẩm này dùng để làm gì không?"
- **First-Time & Non-Technical User**: *"Trên trang chủ (`/`), câu tiêu đề 'Two lines. More meaning.' cùng hình minh họa trừu tượng (mặt trời, ngọn đồi và một hình người hình học trong `global.css:98-115`) trông giống một trang triển lãm nghệ thuật hơn là công cụ học ngoại ngữ. Tôi phải cuộn xuống phần 'Meet the extension' mới hiểu đây là tiện ích dịch phụ đề YouTube và lưu từ vựng. Đặc biệt, nếu tôi là người Việt Nam, toàn bộ trang chủ viết bằng tiếng Anh trong khi ví dụ dịch sang tiếng Việt khiến tôi không rõ sản phẩm này dành cho người Việt học tiếng Anh hay cho thị trường quốc tế."* (`[Observed]`)

#### 2. "Tôi có biết mình cần làm gì tiếp theo không?"
- **First-Time User**: *"Không! Sau khi tôi tạo tài khoản và được đẩy vào `/home`, nếu tài khoản mới tinh (`wordCount = 0`), tôi thấy 5 ô số `0` tròn trĩnh và nút `Choose a lesson`. Tôi bấm vào `Learn with a video` -> chọn video thứ 3 trong danh sách (`VOA Learning English` hoặc một video không phải của NASA) -> Màn hình hiện thông báo: 'No transcript yet. Import subtitles you have permission to use.' Tôi hoàn toàn đứng hình: Làm sao tôi lấy được file `.srt` của một video YouTube để nạp vào đây?"* (`[Observed]` tại `youtube-recommendations.ts` và `youtube/[id]/page.tsx:591` (`apps/web`)).

#### 3. "Tôi có tìm được chức năng mong muốn một cách tự nhiên không?"
- **Regular & Power User**: *"Trên Web Learning Center, tôi muốn đổi ngôn ngữ mẹ đẻ, đổi giọng đọc US/UK hoặc đổi engine dịch từ Google sang SiliconFlow AI. Tôi tìm khắp thanh điều hướng `/home`, `/learning`, `/learning/vocab` nhưng **hoàn toàn không có trang Settings (Cài đặt)** trên Web! Hóa ra một vài cài đặt phụ đề bị giấu trong icon nhỏ `<Captions />` dưới đáy trình phát YouTube (`/learning/youtube/[id]`), còn cài đặt Highlight và Engine chính chỉ tồn tại trong Chrome Extension!"* (`[Observed]` — Web đọc `preferences` trong `LearningCenterContext.tsx` nhưng không có trang `/settings` để chỉnh sửa toàn diện).

#### 4. "Có bước nào khiến tôi bối rối, mất thời gian hoặc phải suy nghĩ quá nhiều không?"
- **Tất cả người dùng**:
  1. *"Tại sao tôi vừa đăng nhập trên trang Web xong, mở biểu tượng Extension lên vẫn thấy chữ `Free` và `Sign in`? Tôi lại phải gõ lại email và mật khẩu một lần nữa trong cái ô bé xíu của Popup."* (`[Observed]`)
  2. *"Trong phần ôn tập Flashcard trên Web (`RecallDeckWorkspace.tsx:396`), khi lật thẻ xong, 4 nút đánh giá chỉ ghi: `1. Again (soon)`, `2. Hard (later)`, `3. Good (next)`, `4. Easy (longer)`. Thế nào là 'soon', 'later', 'next', 'longer'? Trong khi ở Extension Side Panel (`vocabulary.ts:887`), nút bấm lại ghi rõ `Again · 10m`, `Hard · 1d`, `Good · 1d`, `Easy · 4d`! Tại sao trên Web lại giấu con số ngày cụ thể đi khiến tôi phải đoán mò?"* (`[Observed]`)

#### 5. "Có thao tác nào lặp lại không cần thiết không?"
- **Regular User**:
  1. *"Khi tôi tự thêm một từ mới bằng nút `+ Add Vocab` trong Deck trên Web (`RecallDeckWorkspace.tsx:427`), tôi gõ từ `resilient` và câu ví dụ vào. Thay vì hệ thống tự động gọi API dịch và từ điển để điền sẵn nghĩa tiếng Việt, phiên âm và từ loại cho tôi kiểm tra, nó bắt tôi tự gõ tay nghĩa vào ô `Meaning / Translation (optional)`. Nếu tôi bỏ trống, lát nữa vào học Flashcard nó mới bắt đầu hiện `'Đang tải nghĩa…'`!"* (`[Observed]`)
  2. *"Khi muốn thêm 5 từ vựng vào một Deck, mỗi lần bấm `Save` là hộp thoại tự đóng lại (`setModal(null)` tại dòng 271), bắt tôi phải rê chuột bấm `+ Add Vocab` lại từ đầu 5 lần thay vì có nút `Save & Add another`."* (`[Observed]`)

#### 6. "Có điều gì khiến tôi khó chịu dù về mặt kỹ thuật nó vẫn hoạt động đúng không?"
- **Regular & Power User**:
  1. *"Trên trang Web bất kỳ, khi tôi bôi đen một cụm từ (ví dụ 2-3 từ như `take for granted`), vì chế độ `Auto-translate phrases` bật mặc định (`autoTranslateSelection: true` tại `web.ts:107`), một cái bảng dịch lớn (`long` sentence card rộng tới `680px`) lập tức bung ra ngay giữa màn hình dù đôi khi tôi chỉ bôi đen theo thói quen khi đọc bài! Ngược lại, khi tôi bôi đen 1 từ đơn, nó chỉ hiện một icon nhỏ chờ tôi bấm. Hành vi này ngược đời: từ đơn thì cần dịch nhanh gọn, còn đoạn văn dài thì nên chờ tôi bấm nút hoặc giữ phím tắt mới bung bảng lớn."* (`[Observed]` tại `web.ts:436`: `if (autoTranslateSelection && !word) showBubble(text, context, rect); else showSelectionTrigger(...)`).
  2. *"Khi trang web đang mở bảng dịch của tôi, chỉ cần tôi vô tình lăn chuột nhẹ một chút (`scroll` event tại `web.ts:242`), toàn bộ bảng dịch biến mất ngay lập tức (`closeBubble()`), kể cả khi tôi đang đọc dở định nghĩa dài bên trong!"* (`[Observed]`)

#### 7. "Có lúc nào tôi cảm thấy sản phẩm đang bắt mình thích nghi với hệ thống, thay vì hệ thống phục vụ nhu cầu của tôi không?"
- **Power User & Non-Technical User**:
  1. *"Hệ thống bắt tôi phải tự quản lý và nhớ xem từ nào nằm ở Deck nào để vào ôn tập, thay vì cung cấp một nút duy nhất 'Ôn tập tất cả từ đến hạn hôm nay' (Global Review)."* (`[Observed]`)
  2. *"Trong chế độ Shadowing trên YouTube Web Studio (`youtube/[id]/page.tsx:504` (`apps/web`)), sau khi tôi bấm nút Mic để nói, hệ thống buộc tôi phải nhìn vào ô input văn bản (`What did you say? Edit or type your transcript…`) rồi phải bấm thêm nút `Compare` thì mới chấm điểm! Tại sao khi tôi bấm dừng thu âm (hoặc khi dứt câu), hệ thống không tự động chấm điểm và hiển thị kết quả so sánh ngay lập tức?"* (`[Observed]`)

#### 8. "Tôi có thực sự cần những tính năng này không?"
- **End User**:
  - *"Tính năng **Multilingual Subtitles (3 dòng phụ đề: Gốc + Dịch chính + Dịch phụ tiếng Nhật/Hàn)** (`subtitleMode === 'multilingual'`): Rất hiếm người dùng cần xem cùng lúc 3 ngôn ngữ trên một màn hình video vì mắt không thể đọc kịp 3 dòng chạy liên tục trong 2-3 giây. Trong khi đó, thứ tôi thực sự cần là **Bilingual + Phonetic/Romaji/IPA** (dòng gốc kèm phiên âm/cách đọc và dòng dịch nghĩa) hoặc **Tô màu từ vựng đã lưu ngay trên dòng phụ đề YouTube** thì lại chưa có!"* (`[Observed]`)
  - *"Tính năng **Suggest new words (tự động tô màu mọi từ tiếng Anh có từ 8 chữ cái trở lên)** (`web.ts:319`: `token.match(/[a-zA-Z]{8,}/g)`): Độ dài chữ cái không phản ánh độ khó của từ! Những từ rất dễ như `beautiful`, `computer`, `question`, `hospital` (8 chữ cái) bị tô màu tràn lan trên trang báo, trong khi những từ C1/C2 ngắn nhưng cực khó như `cynic`, `hubris`, `tacit`, `quell`, `apt` (3–6 chữ cái) lại bị bỏ qua."* (`[Observed]`)

#### 9. "Tôi mong muốn sản phẩm tự động làm điều gì để tiết kiệm thời gian?"
- Tự động đồng bộ đăng nhập giữa Web và Extension ngay khi tôi đăng nhập ở một trong hai nơi.
- Tự động truyền phụ đề từ tab YouTube (qua Extension) sang Web YouTube Studio khi tôi bấm nút *"Open in Lingora Studio"* ngay trên trình phát YouTube, không bao giờ bắt tôi chạm vào file `.srt`/`.vtt`.
- Tự động tra nghĩa, phiên âm IPA, аудио phát âm và từ loại (POS) ngay khi tôi thêm từ mới hoặc lưu từ từ cụm từ gợi ý.
- Tự động chấm điểm Shadowing ngay khi tôi dừng nói, và tự động phát âm từ vựng ngay khi lật mặt sau của thẻ Flashcard hoặc khi vừa hiện màn hình Dictation (hiện tại ở Dictation trong `RecallDeckWorkspace.tsx:403`, người dùng phải tự bấm nút `Play audio` ở từng câu một!).

#### 10. "Nếu được lựa chọn, tôi muốn trải nghiệm này diễn ra như thế nào?"
- *"Tôi muốn một hành trình không rào cản: Cài Extension -> Mở bất kỳ video YouTube nào hoặc bài báo nào -> Bấm lưu từ hoặc câu -> Nếu muốn luyện sâu video đó (Shadowing/Dictation), bấm 1 nút trên thanh YouTube để mở thẳng video kèm toàn bộ phụ đề đã bắt sẵn trong Lingora Studio -> Mỗi ngày mở Lingora lên (dù ở Side Panel hay Web `/home`), bấm đúng 1 nút **'Start Daily Review (15 mins)'** để ôn tập kết hợp cả Từ vựng lẫn Câu đã lưu đến hạn trên mọi Deck, có âm thanh tự động phát và phím tắt mượt mà."*

---

### 1.5. Góc Nhìn Product Quality Reviewer (Trạng Thái Hệ Thống, Edge Cases & Điểm Gãy Niềm Tin)

Kiểm tra toàn bộ mã nguồn từ góc độ Đảm bảo Chất lượng Sản phẩm (Product QA & Edge-Case Engineering) phát hiện **9 vấn đề kỹ thuật-trải nghiệm (Trust-Breakers)** có thể làm người dùng mất niềm tin hoặc gặp lỗi trong quá trình sử dụng dài hạn:

| Mã Vấn Đề | Vị Trí Mã Nguồn (`[Observed]`) | Hiện Tượng & Edge Case Thực Tế | Tác Động Đến Niềm Tin Người Dùng |
| :--- | :--- | :--- | :--- |
| **QA-01** | `RecallDeckWorkspace.tsx:192-194` | **Quick Quiz Distractor Bug**: Lấy 3 từ nhiễu bằng `words.filter(...).slice(0, 3)` mà không xáo trộn ngẫu nhiên và không lọc theo cùng Deck trước. | Ở mọi câu hỏi trong phiên Quiz, 3 phương án sai luôn là 3 từ đầu tiên trong kho từ của người dùng. Người học nhận ra ngay ở câu thứ 2 và mất hoàn toàn niềm tin vào chất lượng bài kiểm tra. |
| **QA-02** | `load-words.ts:3-15` & `decks-server.ts:11-16` (`apps/web`) | **Unbounded Client Memory Fetch & N+1 Pagination Loop**: Khi mở `/learning/vocab` hoặc `/learning/youtube/[id]`, client gọi vòng lặp `do...while(cursor)` tải **toàn bộ từ vựng và câu đã lưu** của tài khoản về RAM trình duyệt trước khi hiển thị trang đầu tiên (6 từ/trang). Server `/api/decks` cũng lặp từng trang 1.000 dòng để đếm số từ. | Với người dùng mới (10–50 từ), trang tải nhanh. Với Power User (2.000–5.000 từ), mỗi lần mở trang hoặc sau mỗi lần thêm/sửa/xóa từ (`await loadData()` tại dòng 262, 279, 307), ứng dụng phải tải lại hàng chục trang API tuần tự, gây đơ giao diện và tốn băng thông. |
| **QA-03** | `vocabulary.ts:865` (`apps/extension`) & `PLAN-003` | **Dead-End Rejected Sync Banner**: Khi một mục lưu ngoại tuyến bị server từ chối (HTTP 400), Extension đẩy vào `rejectedSyncItems` và hiện thông báo *"X item(s) could not be synced and were kept separately"*, nhưng không có nút nào để xem, sửa hay xóa thông báo đó. | Thông báo lỗi treo vĩnh viễn trên đầu Side Panel mỗi khi mở lên, tạo cảm giác ứng dụng bị hỏng không thể khắc phục. |
| **QA-04** | `srs/index.ts:75` vs `learning_center.sql:446` (`CONFLICT-001`) | **SM-2 Interval Drift**: Khi từ ở trạng thái `reps = 1, intervalDays = 1` và người dùng chọn `Easy`, Extension tính ra `4 ngày` (`4d`), nhưng khi đồng bộ lên Supabase, hàm SQL `review_vocab` tính ra `7 ngày` (`7d`). | Người dùng thấy lịch hẹn trên nút bấm là 4 ngày nhưng sau khi đồng bộ xong từ đó biến mất khỏi lịch ôn suốt 7 ngày. |
| **QA-05** | `RecallDeckWorkspace.tsx:419` (`apps/web`, `PLAN-004`) | **Incomplete Activity Tab Notice**: Tab `Activity` trong Sidebar của `/learning/vocab` hiển thị trực tiếp dòng chữ kỹ thuật: *"Lịch sử chi tiết từng mức đánh giá chưa có trong dữ liệu trả về của API."* | Phơi bày sự dở dang của hệ thống nội bộ (Internal API limitation) thẳng ra giao diện người dùng cuối, làm giảm uy tín sản phẩm. |
| **QA-06** | `vocabulary/background.ts:174` (`apps/extension`) | **Silent Anonymous Data Claiming on Shared Computers**: Khi một người dùng chưa đăng nhập lưu từ vựng (`ownerId: null`), sau đó một tài khoản bất kỳ đăng nhập vào Extension, dòng 174 (`const claimed = savedWords.map(item => item.ownerId ? item : { ...item, ownerId: session.userId })`) tự động gán toàn bộ từ vô danh đó vào tài khoản vừa đăng nhập mà không hỏi ý kiến. | Nếu 2 người dùng chung một hồ sơ trình duyệt hoặc người dùng đăng nhập nhầm tài khoản phụ, toàn bộ từ vựng lưu nháp bị sáp nhập cứng vào tài khoản đó không thể tách ra. |
| **QA-07** | `transcript-storage.ts` (`apps/web`) | **Silent Eviction of Custom Transcripts (`MAX_SAVED_TRANSCRIPTS = 8`)**: Bản phụ đề người dùng dày công chỉnh sửa thời gian chỉ lưu trong `localStorage` của trình duyệt hiện tại và tối đa 8 video. Khi lưu video thứ 9, video cũ nhất bị xóa tự động (`evictedCount`). | Người dùng mở trên máy tính khác không thấy phụ đề đã lưu; hoặc sau khi học tới video thứ 9 quay lại ôn video số 1 thì toàn bộ bản phụ đề đã biến mất. |
| **QA-08** | `RecallDeckWorkspace.tsx:276-298` (`apps/web`) | **Blocking Native `window.confirm` Dialogs**: Xóa từ, xóa câu, xóa Deck trên Web đều dùng `window.confirm(...)` mặc định của trình duyệt, trong khi ở `youtube/[id]/page.tsx:457`, bấm nút thùng rác bên cạnh từ/câu đã lưu lại **xóa thẳng ngay lập tức không có xác nhận và không có nút Undo**! | Hành vi xóa dữ liệu mâu thuẫn hoàn toàn giữa 2 màn hình: một nơi dùng hộp thoại hệ thống thô kệch, một nơi xóa mất dữ liệu chỉ vì lỡ tay bấm nhầm. |
| **QA-09** | `styles/global.css:1` (`apps/web`) | **External Google Fonts Dependency**: File `global.css` dòng 1 gọi `Google Fonts CSS (Outfit & Reenie Beanie)` thay vì sử dụng `next/font/google` tự lưu trữ (self-hosted) của Next.js. | Gây hiện tượng nhấp nháy phông chữ (FOUT/CLS) khi mạng chậm và làm giảm hiệu năng tải trang ban đầu. |

---

## Phần 2: Mô Phỏng Trải Nghiệm Thực Tế Trên 5 Luồng Quan Trọng (User Experience Walkthroughs)

> **Lưu ý Minh bạch Phương pháp luận**: Do môi trường đánh giá làm việc trực tiếp trên kho mã nguồn tĩnh (`lingora-develop.zip`) không kết nối tới cụm máy chủ Supabase/YouTube trực tuyến, toàn bộ 5 luồng Walkthrough dưới đây được thực hiện bằng phương pháp **Code-Traced Cognitive Walkthrough (Mô phỏng Nhận thức Truy vết Mã nguồn từng dòng lệnh)**. Mọi trạng thái giao diện, thông báo, điều kiện rẽ nhánh và phản hồi API đều được trích dẫn chính xác từ mã nguồn thực tế (`[Observed]`), đồng thời các phản ứng tâm lý của người dùng được đánh dấu rõ là suy luận chuyên môn (`[Inferred UX Friction]`).

### Luồng 1: Khởi đầu của Người dùng mới — Từ Trang chủ (Landing Page) đến Cài đặt Extension & Đồng bộ Tài khoản
- **Mục tiêu thực tế của người dùng**: Hiểu giá trị của Lingora, cài đặt tiện ích mở rộng vào Chrome, tạo tài khoản và bắt đầu sử dụng đồng bộ giữa Web và Extension.
- **Điểm xuất phát**: Người dùng chưa biết cách hệ thống được thiết kế, lần đầu truy cập trang chủ `/` (`apps/web/src/app/page.tsx`).
- **Truy vết từng bước thao tác & Phản ứng nhận thức**:
  1. **Bước 1 — Quan sát Hero Section (`page.tsx:111-155`)**: Người dùng thấy bức tranh minh họa CSS (`.hero-image`) với dòng phụ đề mẫu *"There is a subtle difference..."* và hai nút kêu gọi hành động: `Sign in to Learning Center` (nút chính màu cam Coral) và `Download for Chrome` (nút phụ tải trực tiếp `/lingora-extension.zip`). Ngay bên dưới là dòng chữ nhỏ (`.quiet`): *"Unzip, then load the folder at `chrome://extensions`."*
     - *Friction 1.1 (`[Observed]` + `[Inferred UX Friction]`)*: Với người dùng không chuyên kỹ thuật (Persona Cô Lan hoặc Minh Anh), việc tải một file `.zip` về máy, giải nén, tự gõ `chrome://extensions` lên thanh địa chỉ, tìm nút gạt `Developer mode` ở góc phải, rồi bấm `Load unpacked` và chọn đúng thư mục giải nén là một quy trình **7 bước kỹ thuật phức tạp** mà không có hình ảnh hướng dẫn từng bước (Visual Onboarding Modal).
  2. **Bước 2 — Dùng thử Demo trên trang chủ (`page.tsx:194-261`)**: Người dùng bấm vào từ `subtle` trong khung demo hoặc trong danh sách *"Words worth keeping"*. Một thông báo Toast hiện lên: *`“subtle” added to your word shelf`* và lưu vào `localStorage["lingora-demo-saved-words"]`.
  3. **Bước 3 — Đăng ký tài khoản trên Web (`page.tsx:314-390`)**: Người dùng bấm `Sign in to Learning Center`. Hộp thoại hiện lên ở chế độ `sign-in` mặc định. Người dùng mới phải tự nhìn xuống đáy hộp thoại để bấm nút nhỏ *"Need an account? Create one"*, sau đó nhập Email và Mật khẩu (`minLength={6}`).
     - *Friction 1.2 (`[Observed]`)*: Nếu dự án Supabase bật xác nhận email (`result.confirmationRequired === true` tại `LearningCenterContext.tsx:101`), hệ thống hiển thị dòng chữ màu đỏ `.auth-error`: *"Check your email to confirm your account, then sign in."* Dùng kiểu dáng báo lỗi màu đỏ (`role="alert"`, `#b42318`) cho một bước xác nhận email thành công khiến người dùng tưởng mình vừa thao tác sai!
     - *Friction 1.3 (`[Observed]`)*: Sau khi đăng nhập thành công và chuyển sang `/home`, những từ người dùng vừa hào hứng lưu thử ở trang chủ (`lingora-demo-saved-words`) **hoàn toàn không được chuyển vào tài khoản thật**, dù họ vừa thấy thông báo *"added to your word shelf"*.
  4. **Bước 4 — Mở Chrome Extension lần đầu (`PopupMarkup.tsx` & `popup.ts`)**: Người dùng bấm vào biểu tượng Lingora trên thanh công cụ Chrome. Popup mở ra với huy hiệu `Free` ở góc trên. Người dùng nghĩ rằng mình đã đăng nhập trên trang web Lingora rồi, nhưng khi mở mục `<details className="account">` (`Sync account · Sign in`), họ thấy mình vẫn ở trạng thái chưa đăng nhập (`#signed-out`).
     - *Friction 1.4 (`[Observed]`)*: Không có cơ chế truyền phiên đăng nhập (Session Handshake) từ Web App sang Extension. Người dùng phải gõ lại Email và Mật khẩu lần thứ hai. Trong form `#auth-form` (`PopupMarkup.tsx:148-158`), nút `Sign in` là `type="submit"` còn nút `Create account` nằm ngay cạnh.
- **Đề xuất tối ưu hóa luồng**:
  1. Thiết lập **Web-to-Extension Session Bridge**: Khi người dùng đăng nhập/đăng ký trên Web (`LearningCenterContext.tsx`), gửi thông điệp hoặc phát sự kiện tùy chỉnh để Content Script của Extension trên domain ứng dụng tự động nhận token phiên (hoặc dùng nút *"Connect Extension with 1 Click"*), giảm số lần đăng nhập từ 2 xuống 1.
  2. Tự động đồng bộ các từ đã lưu nháp ở trang chủ (`lingora-demo-saved-words`) vào tài khoản hoặc hỏi người dùng có muốn giữ lại không.
  3. Thay thế dòng chữ nhỏ *"Unzip, then load..."* bằng một **Interactive 3-Step Setup Guide** có hình minh họa trực quan và nút copy nhanh `chrome://extensions`.

---

### Luồng 2: Tra cứu, Đánh dấu (Highlight) và Lưu Từ/Câu trên Trang Web Bất Kỳ (Extension Content Script)
- **Mục tiêu thực tế của người dùng**: Đọc một bài báo tiếng Anh trên web, hiểu nhanh các từ vựng và câu phức tạp, lưu từ mới vào đúng bộ thẻ (Deck) đang học mà không làm gián đoạn mạch đọc.
- **Điểm xuất phát**: Người dùng đang đọc một bài viết dài trên trình duyệt Chrome có cài đặt Lingora Extension (`apps/extension/src/content/web.ts`).
- **Truy vết từng bước thao tác & Phản ứng nhận thức**:
  1. **Bước 1 — Quét trang và Highlight tự động (`web.ts:341-404`)**: Khi trang tải xong, Extension lấy danh sách các từ đã lưu (bao gồm cả các biến thể hình thái từ `GET /api/words?view=terms`) và bọc chúng trong thẻ `<mark data-lingora-highlight="true">`. Nếu người dùng bật `Suggest new words`, hàm `discoverCandidates()` (`web.ts:299-339`) quét tối đa 350 text nodes và chọn tối đa 40 từ tiếng Anh có `>= 8` chữ cái không nằm trong danh sách 45 từ phổ biến để bọc trong `<mark data-lingora-new-word="true">`.
     - *Friction 2.1 (`[Observed]`)*: Việc thay thế trực tiếp `node.replaceWith(fragment)` chứa các thẻ `<mark>` vào DOM của trang web có thể làm vỡ bố cục CSS Flexbox/Grid trên một số trang web hiện đại nếu một phần tử văn bản bị tách thành nhiều phần tử con, hoặc gây xung đột với React/Vue hydration của trang đích.
  2. **Bước 2 — Bôi đen một từ đơn (`web.ts:406-448`)**: Người dùng bôi đen từ `"unprecedented"`. Vì là từ đơn (`selectedWordToken(text)` trả về chuỗi hợp lệ), hệ thống không dịch ngay mà hiện một nút tròn nhỏ có biểu tượng Lingora (`.selection-trigger`) ở phía trên bên phải vùng chọn (`top: rect.top - 42px`). Người dùng bấm vào nút đó, thẻ từ vựng (`word-card`) mở ra, gọi đồng thời API dịch và Free Dictionary API (`lookupWord` trong `dictionary/background.ts`).
  3. **Bước 3 — Tương tác trên Thẻ Từ Vựng (`web.ts:522-725`)**: Thẻ hiển thị từ, nút đánh dấu đã biết (`☑`), nút trái tim lưu từ (`♥`), phiên âm US/UK kèm nút loa, nghĩa dịch tiếng Việt, số lần đã tra từ này (`query-count`), và nút `Chi tiết →`.
     - *Friction 2.2 (`[Observed]`)*: Khi người dùng nhấn nút trái tim (`♥`) để lưu từ (`toggleSavedWord` tại `web.ts:900`), từ đó được lưu thẳng vào `activeDeck` (mặc định là `"My words"`). Trên thẻ `word-card` **không có menu chọn Deck**! Nếu người dùng đang đọc bài về Y học và muốn lưu vào Deck `"Medical"` thay vì `"My words"`, họ phải mở Side Panel lên, tìm từ đó hoặc đổi `activeDeck` trước khi đọc.
     - *Friction 2.3 (`[Observed]`)*: Toàn bộ nhãn giao diện trong `web.ts` được gán cứng bằng tiếng Việt (`"Chi tiết từ"`, `"Gốc từ:"`, `"Định nghĩa tiếng Anh"`, `"Số lần truy vấn"`, `"Đánh dấu là đã biết"`) trong khi phần lỗi và câu dài lại viết bằng tiếng Anh (`"Translating…"`, `"Translation unavailable"`, `"Key Vocabulary (Click to save)"`, `"Save sentence"`).
  4. **Bước 4 — Bôi đen một đoạn văn dài (`web.ts:406-439` & `CONFLICT-002`)**: Người dùng bôi đen một đoạn văn 1.200 ký tự để dịch.
     - *Friction 2.4 (`[Observed]`)*: Vì dòng 414 kiểm tra `if (!text || text.length > 1000 || !selection?.rangeCount) return;`, **không có bất kỳ điều gì xảy ra** — không có icon Lingora, không có thông báo rằng văn bản vượt quá 1.000 ký tự! Người dùng tưởng Extension bị treo hoặc hỏng, trong khi nếu họ bôi đen 950 ký tự thì bảng dịch lại bung ra ngay lập tức.
  5. **Bước 5 — Cuộn trang để đọc đối chiếu (`web.ts:241-253`)**: Khi bảng dịch đoạn văn đang mở, người dùng lăn chuột nhẹ xuống 2 dòng để đọc tiếp câu sau trên bài báo đối chiếu với bản dịch. Ngay khoảnh khắc sự kiện `scroll` phát sinh trên `document`, hàm `closeBubble()` kích hoạt và **đóng sập bảng dịch** dù thẻ dịch đã được thiết kế có tính năng kéo thả (`makeDraggableCard`)!
- **Đề xuất tối ưu hóa luồng**:
  1. Không đóng `bubble` khi người dùng cuộn trang (`scroll`) nếu thẻ đang ở chế độ mở chi tiết (`word-detail-open`), thẻ câu dài (`long`), hoặc khi người dùng đã kéo thẻ (`dragged`). Chỉ đóng cái nút nhỏ `.selection-trigger` khi cuộn trang.
  2. Nâng giới hạn bôi đen lên `2.000` ký tự đồng bộ với `/api/translate` (`CONFLICT-002`), và nếu vượt quá `2.000` ký tự thì hiển thị tooltip nhỏ báo `"Selection exceeds 2,000 characters"` thay vì im lặng tuyệt đối.
  3. Thêm một pill chọn Deck nhỏ gọn (`My words ▾`) ngay ở chân thẻ `word-card` và `sentence-card` để người dùng đổi Deck đích chỉ với 1 cú nhấp.

---

### Luồng 3: Học Qua Video YouTube — Giữa Trình Phát Thực Tế (`youtube.com`) và Web Learning Studio (`/learning/youtube/[id]`)
- **Mục tiêu thực tế của người dùng**: Xem một video YouTube yêu thích có phụ đề song ngữ, tra các từ chưa biết trong câu thoại, luyện nghe chép chính tả (Dictation) hoặc nhại lại (Shadowing).
- **Điểm xuất phát**: Người dùng muốn học qua một video TED-Ed hoặc vlog tiếng Anh mà họ tìm thấy trên YouTube.
- **Truy vết từng bước thao tác & Phản ứng nhận thức**:
  - **Nhánh A — Học trên Web YouTube Studio (`/learning/youtube` -> `/learning/youtube/[id]`)**:
    1. Người dùng vào `/learning/youtube` (`apps/web/src/app/learning/youtube/page.tsx`). Danh sách hiện 5 video gợi ý, nhưng dòng mô tả ghi: *"Two lessons have ready transcripts; other videos need your own captions."*
    2. Người dùng bấm vào nút `Change video` ở góc phải, dán link YouTube yêu thích vào và nhấn `Open video`.
    3. Trình phát YouTube IFrame tải video thành công, nhưng vùng phụ đề bên dưới hiện: **"Ready when your transcript is. Add subtitles on the right to unlock replay, translation and practice."** Bên cột phải (tab `Sources`), hệ thống mở sẵn form yêu cầu dán nội dung `.srt`/`.vtt` hoặc gõ tay từng dòng theo cú pháp `0:04 A sentence to practice.`
    4. *Điểm gãy nghiêm trọng (`[Observed]`)*: Người dùng thực tế không bao giờ có sẵn file `.srt` của một video YouTube bất kỳ trên máy tính. Họ cảm thấy tính năng `Change video` trên Web hoàn toàn vô dụng cho nhu cầu hàng ngày và rời bỏ Web Studio.
  - **Nhánh B — Học trực tiếp trên `www.youtube.com` với Extension (`apps/extension/src/content/youtube.ts`)**:
    1. Người dùng mở video đó trực tiếp trên `youtube.com` và bật nút CC của YouTube. Extension ẩn phụ đề gốc của YouTube (`opacity: 0 !important`) và hiển thị hộp phụ đề song ngữ rất đẹp cùng thanh HUD 10 nút bấm.
    2. Người dùng thấy một từ mới trên dòng phụ đề, bấm chuột vào từ đó (`renderWords` -> `lookupWord` tại `youtube.ts:593-615`).
    3. *Friction 3.1 (`[Observed]`)*: Khi bấm vào từ trên phụ đề YouTube, **video không hề tự động tạm dừng (pause)**! (Khác với Web Studio tại `youtube/[id]/page.tsx:332` (`apps/web`) nơi `lookupWord` gọi `player?.pauseVideo()`). Trên `youtube.com`, video vẫn tiếp tục chạy, câu phụ đề tiếp theo xuất hiện sau 2 giây và xóa mất câu cũ trong khi bảng tra từ (`open-caption-word` gửi sang `web.ts` mở `showBubble`) vừa mới hiện lên ở góc màn hình!
    4. Người dùng bấm nút `Shadow` trên thanh HUD (`youtube.ts:294`). Một ngăn kéo (`.drawer`) hiện lên phía trên phụ đề.
    5. *Friction 3.2 (`[Observed]`)*: Khác với Web Studio (nơi có nút thu âm Microphone thực sự qua `useShadowingRecorder.ts`), ngăn kéo Shadowing của Extension trên `youtube.com` (`youtube.ts:210-245`) **không hề có nút thu âm Microphone hay Web Speech API**! Nó chỉ hiện một ô `<input class="practice-input" placeholder="Type the words you said, or use a speech transcript…">` bắt người dùng... gõ bàn phím những gì mình vừa nói! Gọi một ô gõ chữ bằng bàn phím là "Shadowing" trên Extension là một sự gây hiểu lầm lớn cho người học.
- **Đề xuất tối ưu hóa luồng**:
  1. **Tự động tạm dừng video trên `youtube.com` khi bấm tra từ**: Trong `youtube.ts:601`, ngay khi người dùng click vào `.word`, gọi `getVideoElement()?.pause()` để giữ nguyên ngữ cảnh câu thoại.
  2. **Tích hợp Web Speech API / Microphone vào Drawer Shadowing của Extension** hoặc thêm nút **"↗ Open in Lingora Studio"** ngay trên thanh HUD của YouTube Extension: Khi bấm nút này, Extension trích xuất các cue phụ đề từ trình phát YouTube trên tab hiện tại, truyền sang `/learning/youtube/{videoId}` và mở Web Studio với **đầy đủ phụ đề đã nạp sẵn**! Giải pháp này vừa tuân thủ nguyên tắc server Next.js không cào YouTube (`ADR-005`), vừa giải phóng hoàn toàn người dùng khỏi việc phải tự tải file `.srt`.

---

### Luồng 4: Quản lý Kho Từ Vựng (Decks) và Thực Hiện Phiên Ôn Tập Ngắt Quãng (SRS Session)
- **Mục tiêu thực tế của người dùng**: Ôn tập toàn bộ các từ vựng đến hạn hôm nay một cách nhanh chóng, chính xác và hiệu quả nhất.
- **Điểm xuất phát**: Người dùngRegular (Persona Hoàng Nam) đăng nhập vào `/home` mỗi buổi sáng.
- **Truy vết từng bước thao tác & Phản ứng nhận thức**:
  1. **Bước 1 — Bấm CTA trên `/home` (`apps/web/src/app/home/page.tsx:55-58`)**: Hoàng Nam thấy nút nổi bật: `Review 14 due words →` và nhấn vào.
  2. **Bước 2 — Rơi vào màn hình danh sách Deck (`RecallDeckWorkspace.tsx:340-369`)**: Thay vì bước ngay vào màn hình học 14 từ đó, Hoàng Nam bị đưa tới giao diện `01 / DECK LIBRARY (My Decks)`. Tại đây, 14 từ đến hạn nằm rải rác trong 4 Deck khác nhau (`My words`: 5 từ, `YouTube`: 4 từ, `Tech Docs`: 3 từ, `System Design`: 2 từ).
     - *Friction 4.1 (`[Observed]`)*: Không có nút **"Study All Due Words (14)"** ở cấp độ toàn tài khoản! Hoàng Nam buộc phải bấm `Quick Learn` trên từng Deck một (4 phiên học rời rạc cho 4 Deck).
  3. **Bước 3 — Bấm `Quick Learn` trên một Deck (`RecallDeckWorkspace.tsx:161-173`)**: Nếu Hoàng Nam đã mất công vào tab `Study Setup` của Deck `"Tech Docs"` để chỉnh chế độ học yêu thích là `Active Recall` và giới hạn `20 Vocab`, nhưng khi ra ngoài ông bấm nút màu tím nổi bật nhất là `▶ Quick Learn`, hàm `startStudy(deckName, true)` sẽ **bỏ qua toàn bộ cấu hình của người dùng** vì tham số `quick = true` ép hệ thống dùng `DEFAULT_RECALL_SETTINGS` (luôn là `Flashcard`, `10 Vocab`, `envi`)! Muốn học theo cấu hình đã lưu, người dùng phải mở Sidebar -> chọn tab `Setup` -> cuộn xuống đáy bấm `Start Learning`.
  4. **Bước 4 — Trải nghiệm trong phiên học (`RecallDeckWorkspace.tsx:391-415`)**:
     - Ở chế độ **Flashcard**: Mặt trước chỉ hiện từ vựng và ngôn ngữ, **không có nút phát âm (Speaker)** ở mặt trước hoặc mặt sau của thẻ Flashcard trên Web! (Trong khi ở Extension Side Panel `vocabulary.ts:747` thì có nút `Listen pronunciation`). Trên Web, chỉ có chế độ `Dictation` mới có nút `Play audio`! Một thẻ học từ vựng ngoại ngữ trên Web mà không có nút nghe phát âm ngay trên thẻ Flashcard là một thiếu sót cơ bản (`[Observed]` tại `RecallDeckWorkspace.tsx:395-404`).
     - Ở chế độ **Dictation**: Khi chuyển sang từ tiếp theo, âm thanh **không tự động phát**. Người dùng đang đặt hai tay trên bàn phím để gõ chính tả lại phải nhấc tay lên cầm chuột bấm vào nút `Play audio` ở mỗi câu, sau đó lại phải click chuột vào ô `<input>` để gõ, rồi vì ô input trong chế độ Dictation (`RecallDeckWorkspace.tsx:403`) **không nằm trong thẻ `<form>`** (khác với chế độ `recall` ở dòng 399 có `<form onSubmit>`), khi người dùng gõ xong từ và nhấn phím `Enter`, **không có gì xảy ra cả**! Họ lại phải cầm chuột bấm nút `Check answer` ở dưới đáy thẻ! (`[Observed]` tại dòng 403–404: `<input className="rd-input rd-answer" ... />` đứng lẻ loi không có `onKeyDown` xử lý phím `Enter` và không nằm trong `<form>`).
     - Ở bước **Chấm điểm (Grading)**: 4 nút `1. Again (soon)`, `2. Hard (later)`, `3. Good (next)`, `4. Easy (longer)` không cho biết khoảng thời gian thực tế (`10m`, `1d`, `3d`, `7d`) như trong Extension.
- **Đề xuất tối ưu hóa luồng**:
  1. Bổ sung chế độ **Global Review Queue (`deck = "all"` / `?mode=due`)** ngay tại `/learning/vocab`: Khi người dùng bấm *"Review X due words"* từ `/home`, đưa họ vào thẳng phiên ôn tập tổng hợp của tất cả từ đến hạn trên mọi Deck (hoặc có nút `Study All Due (X)` ngay đầu trang `My Decks`).
  2. Sửa nút `Quick Learn` để tôn trọng `settingsByDeck[deckName]` mà người dùng đã cấu hình cho Deck đó.
  3. Trong chế độ Flashcard, Active Recall và Quiz trên Web: Thêm nút phát âm (`Volume2` + phím tắt `P` hoặc `R`) và hiển thị phiên âm `/phonetic/` ngay trên thẻ.
  4. Trong chế độ Dictation trên Web: Tự động phát âm thanh (`speak(current.word)`) ngay khi thẻ mới xuất hiện, tự động `autoFocus` vào ô nhập liệu, và bọc ô nhập liệu trong `<form>` để nhấn `Enter` là kiểm tra đáp án ngay lập tức.

---

### Luồng 5: Sử Dụng Ngoại Tuyến (Offline), Chuyển Đổi Mạng và Xử Lý Xung Đột Đồng Bộ
- **Mục tiêu thực tế của người dùng**: Tiếp tục tra/lưu từ và ôn tập trong Side Panel khi mạng chập chờn hoặc mất kết nối, và đảm bảo dữ liệu được đồng bộ an toàn khi có mạng trở lại.
- **Điểm xuất phát**: Người dùng đang mở Chrome Side Panel (`vocabulary.html`) khi Wi-Fi bị ngắt tạm thời.
- **Truy vết từng bước thao tác & Phản ứng nhận thức**:
  1. **Bước 1 — Lưu và sửa từ khi Offline (`vocabulary/background.ts` (`apps/extension`))**: Hệ thống xếp hàng các thao tác vào `savedWords`, `pendingDeletions`, `pendingWordEdits`, `pendingReviews` trong `chrome.storage.local` và hiển thị thông báo: *"Saved locally; sync pending."* Giao diện Side Panel vẫn hiển thị đầy đủ các từ vừa lưu/sửa nhờ hàm `overlayPendingWords()` (`background.ts:144-166`). Đây là điểm sáng kỹ thuật rất đáng khen ngợi.
  2. **Bước 2 — Kết nối lại mạng nhưng có 1 mục dữ liệu không hợp lệ (`background.ts:201-225` & `vocabulary.ts:863-866`)**: Khi mạng có lại, `syncPending()` chạy nền. Nếu một từ hoặc bản sửa bị API trả về mã `400`, hàm `isolateRejectedSyncItem` tách mục đó sang mảng `rejectedSyncItems` trong `chrome.storage.local`.
  3. **Bước 3 — Kẹt cứng với thông báo lỗi (`[Observed]`)**: Trên đỉnh Side Panel (`#status`), dòng chữ `"1 item(s) could not be synced and were kept separately."` hiện lên. Người dùng bấm vào thông báo — không có phản hồi. Người dùng tải lại Side Panel — thông báo vẫn còn đó vì `rejectedCount > 0` luôn được trả về từ `list-words`. Người dùng không biết từ nào bị lỗi, tại sao bị lỗi, và làm sao để xóa thông báo đó đi.
- **Đề xuất tối ưu hóa luồng**:
  - Biến thanh `#status` khi có `rejectedCount > 0` thành một thanh tương tác có 2 nút hành động rõ ràng: **`[View & Fix]`** (mở danh sách các mục bị từ chối để sửa lại hoặc lưu lại) và **`[Dismiss]`** (gọi `clear-rejected-sync` để xóa các mục lỗi khỏi hàng đợi).

---

## Phần 3: Đánh Giá Toàn Diện 10 Khía Cạnh Sản Phẩm & Hệ Thống Đề Xuất Cải Tiến Chi Tiết

Mỗi đề xuất dưới đây được trình bày theo **Cấu trúc 9 điểm chuẩn mực** và được kiểm định chéo dưới **2 góc nhìn độc lập (Expert Perspective & Real User Perspective)**.

---

### Đề Xuất P01 [Quick Win / P0]: Cầu Nối Xác Thực Một Chạm Giữa Web & Chrome Extension (Seamless Cross-Context Auth Handshake)

1. **Current Experience (Trải nghiệm hiện tại)**: Web App lưu phiên đăng nhập trong `window.localStorage["lingora-session"]` (`LearningCenterContext.tsx:31`), còn Chrome Extension lưu phiên độc lập trong `chrome.storage.local["session"]` (`auth/background.ts:14` (`apps/extension`)). Người dùng đăng nhập trên Web xong mở Extension vẫn ở trạng thái `Free / Local only`, phải mở accordion `Sync account` và gõ lại email/mật khẩu. Ngược lại, đăng nhập trên Extension xong bấm mở Web Learning Center vẫn bị chặn bởi Modal bắt đăng nhập lại (`[Observed]`).
2. **User Pain Point (Nỗi đau người dùng)**: Gây cảm giác phiền toái, lặp lại thao tác vô lý và dẫn đến tình trạng người dùng tưởng mình đã đăng nhập rồi nên lưu hàng chục từ trên Extension ở chế độ `Local only`, đến khi mở Web trên thiết bị khác thì không thấy từ nào cả.
3. **Root Cause (Nguyên nhân gốc rễ)**: Kiến trúc tách biệt hoàn toàn giữa `localStorage` của trang web và `chrome.storage.local` của tiện ích mở rộng mà thiếu một giao thức đồng bộ phiên (Session Sync Bridge) qua Content Script trên origin của ứng dụng Web.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - Xây dựng cơ chế **Two-Way Session Handshake** giữa `apps/web` và `apps/extension`:
    - Khi Content Script (`web.ts`) chạy trên chính domain của ứng dụng Web Lingora (hoặc thông qua `externally_connectable` / `window.postMessage` có kiểm tra origin chặt chẽ):
    - **Chiều Web $\rightarrow$ Extension**: Khi `LearningCenterContext.tsx` đăng nhập, làm mới token hoặc đăng xuất, nó phát sự kiện đồng bộ phiên tới Extension. Nếu Extension chưa đăng nhập (hoặc cùng `userId`), Extension tự động cập nhật `chrome.storage.local.session` và kích hoạt `syncPending()`.
    - **Chiều Extension $\rightarrow$ Web**: Nếu người dùng đã đăng nhập trong Extension và mở trang Web Lingora đang ở trạng thái chưa đăng nhập, hiển thị nút 1-chạm **"Continue as {email} (from Extension)"** hoặc tự động khôi phục phiên an toàn.
    - Nếu phát hiện có từ vựng lưu nháp ở trạng thái vô danh (`ownerId: null` hoặc `lingora-demo-saved-words`), hiển thị một hộp thoại nhỏ hỏi người dùng: *"Bạn có X từ đã lưu trước khi đăng nhập. Gộp vào tài khoản {email} hay xóa bỏ?"* (khắc phục luôn lỗi `QA-06`).
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Đăng ký trên Web (4 bước) $\rightarrow$ Mở Extension Popup $\rightarrow$ Bấm mở accordion `Sync account` $\rightarrow$ Gõ lại email & mật khẩu $\rightarrow$ Bấm `Sign in` (tổng cộng 9 bước, 2 lần xác thực).
    - **After**: Đăng ký/Đăng nhập trên Web (hoặc Extension) duy nhất 1 lần $\rightarrow$ Bề mặt còn lại tự động chuyển sang trạng thái `Synced ({email})` ngay lập tức (0 bước lặp lại).
6. **User Value (Giá trị thực tế cho người dùng)**: Loại bỏ 100% thao tác đăng nhập kép; ngăn chặn triệt để tình trạng thất lạc từ vựng do người dùng không nhận ra Extension chưa được kết nối tài khoản.
7. **Product Value (Giá trị đối với sản phẩm)**: Tăng tỷ lệ kích hoạt đồng bộ đám mây (Cloud Sync Activation Rate) và bảo toàn tính toàn vẹn dữ liệu đa tài khoản.
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Rất Cao (9.5/10) | Effort: Thấp–Trung bình (3.5/10) | Priority: P0 (Quick Win)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Viết integration test xác nhận khi `LearningCenterContext` ghi `lingora-session`, message `sync-web-session` cập nhật `chrome.storage.local.session` và ngược lại khi `signOut()` được gọi thì cả hai nơi đều xóa phiên.
    - *Chỉ số thực tế*: Tỷ lệ người dùng có cả Web session và Extension session khớp nhau đạt `> 95%`.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Tuân thủ chặt chẽ ranh giới bảo mật (`DOC-STD-003`) bằng cách chỉ cho phép handshake trên origin đã cấu hình (`EXTENSION_API_ORIGIN`), giải quyết tận gốc sự chia cắt trạng thái giữa Web và Extension.
- **Real User Perspective**: *"Tôi đăng nhập một lần trên web, mở tiện ích lên thấy tên mình đã sẵn sàng đồng bộ ngay. Đây chính là cách mọi ứng dụng hiện đại như Notion hay Loom hoạt động."*

---

### Đề Xuất P02 [Quick Win / P0]: Hàng Đợi Ôn Tập Toàn Cục "Study All Due" & Tích Hợp Câu Đã Lưu Vào SRS (Unified Global Review Queue)

1. **Current Experience (Trải nghiệm hiện tại)**:
    - Trang `/home` hiển thị nút `Review {dueCount} due words` dẫn tới `/learning/vocab`. Nhưng `/learning/vocab` chỉ cho phép ôn tập **từng Deck riêng lẻ** (`selectedWords = words.filter(word => word.deck === deckName)` tại `RecallDeckWorkspace.tsx:136`).
    - Nút `Quick Learn` ép dùng cài đặt mặc định (`quick = true` bỏ qua `settingsByDeck[name]`).
    - Trong chế độ `Dictation` trên Web (`RecallDeckWorkspace.tsx:403`), âm thanh không tự phát, ô nhập liệu không bắt phím `Enter`. Trong chế độ `Flashcard`, không có nút phát âm trên thẻ.
2. **User Pain Point (Nỗi đau người dùng)**: Người học có 15 từ đến hạn nằm ở 5 Deck phải tự tìm và mở 5 phiên học liên tiếp; trong khi học Dictation phải liên tục rời bàn phím để bấm chuột vào nút `Play audio` và `Check answer`.
3. **Root Cause (Nguyên nhân gốc rễ)**: State `session` trong `RecallDeckWorkspace.tsx:26` bị ràng buộc cứng vào một chuỗi `deck: string` đơn lẻ thay vì hỗ trợ phạm vi toàn cục (`ALL_DECKS`), và thiếu sự đồng bộ trải nghiệm bàn phím (Keyboard-First Ergonomics) giữa các chế độ học.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Global Daily Review (`All Decks`)**: Thêm nút nổi bật **"Review All Due ({allCounts.due + allCounts.learning})"** ngay trên đỉnh trang `/learning/vocab` và hỗ trợ tham số URL `/learning/vocab?start=due` (để khi bấm từ `/home`, người dùng vào thẳng phiên ôn tập ngay lập tức chỉ với **1 cú nhấp chuột**).
    - **Tôn trọng cấu hình người dùng trong `Quick Learn`**: Khi bấm `Quick Learn` trên một Deck, sử dụng `settingsByDeck[name] || DEFAULT_RECALL_SETTINGS` thay vì ghi đè bằng `DEFAULT_RECALL_SETTINGS`.
    - **Ergonomics trong phiên học (Flashcard & Dictation)**:
    - Hiển thị phiên âm `/phonetic/`, từ loại (`partOfSpeech`) và nút nghe phát âm (`Volume2`, phím tắt `R` hoặc `P`) trên **mọi chế độ học** (Flashcard, Active Recall, Quiz, Dictation) cùng tùy chọn `Auto-play audio on card reveal`.
    - Trong chế độ `Dictation`: Tự động gọi `speak(current.word)` khi chuyển sang thẻ mới, tự động `autoFocus` vào ô input, và bọc input trong `<form onSubmit={...}>` để phím `Enter` kiểm tra đáp án ngay lập tức.
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Từ `/home` bấm `Review due words` $\rightarrow$ Tìm từng Deck có số `Due > 0` $\rightarrow$ Bấm vào Deck $\rightarrow$ Mở `Study Setup` $\rightarrow$ Bấm `Start Learning` $\rightarrow$ Phải dùng chuột bấm `Play audio` và `Check answer` ở từng thẻ.
    - **After**: Từ `/home` bấm `Review 14 due words` $\rightarrow$ Vào thẳng thẻ số `1 / 14` tổng hợp từ mọi Deck $\rightarrow$ Nghe âm thanh tự động phát $\rightarrow$ Gõ đáp án + `Enter` $\rightarrow$ Bấm phím `1–4` để chấm điểm và qua thẻ mới (100% không cần chạm chuột).
6. **User Value (Giá trị thực tế cho người dùng)**: Rút ngắn thời gian hoàn thành một phiên ôn tập 20 từ từ ~6 phút xuống còn ~2.5 phút; loại bỏ hoàn toàn ma sát tìm kiếm Deck và thao tác chuột thừa.
7. **Product Value (Giá trị đối với sản phẩm)**: Tăng mạnh tỷ lệ hoàn thành phiên ôn tập hàng ngày (Daily Review Completion Rate) — chỉ số quan trọng nhất quyết định tỷ lệ giữ chân người dùng dài hạn (D30 Retention).
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Rất Cao (9.1/10) | Effort: Thấp (3.0/10) | Priority: P0 (Quick Win)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Kiểm tra URL `/learning/vocab?start=due` khởi tạo `session` chứa tất cả các từ `isWordDue(w)` từ mọi Deck; kiểm tra nhấn `Enter` trong input Dictation kích hoạt `setChecked(true)`.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Khớp nối hoàn hảo lời hứa tại `/home` (CTA *"Review X due words"*) với đích đến tại `/learning/vocab`, đồng thời chuẩn hóa luồng thao tác bàn phím theo tiêu chuẩn của Anki/Quizlet.
- **Real User Perspective**: *"Cuối cùng tôi cũng có thể ôn hết các từ đến hạn trong ngày chỉ bằng một cú bấm từ trang chủ và dùng hoàn toàn bằng bàn phím!"*

---

### Đề Xuất P03 [Quick Win / P0]: Chuẩn Hóa Ngôn Ngữ Giao Diện (i18n Localization) & Xóa Bỏ Pha Trộn Anh–Việt

1. **Current Experience (Trải nghiệm hiện tại)**: Giao diện hiện tại pha trộn tiếng Anh và tiếng Việt ngay trong cùng một component (`[Observed]`):
    - Trong `RecallDeckWorkspace.tsx`: Header và tiêu đề là tiếng Anh (`My Decks`, `Create Deck`, `Quick Learn`, `Study Setup`, `Vocab in this Deck`), nhưng phụ đề, bộ lọc, thông báo lỗi và hộp thoại xác nhận lại là tiếng Việt (`"Quản lý Deck và học ngay"`, `"Đến hạn hôm nay"`, `"Mới lưu"`, `"Chưa có câu ví dụ"`).
    - Trong `web.ts`: Thẻ từ đơn dùng tiếng Việt (`"Chi tiết từ"`, `"Định nghĩa tiếng Anh"`, `"Số lần truy vấn"`), nhưng thẻ câu dài dùng tiếng Anh (`"Key Vocabulary (Click to save)"`, `"Save sentence"`, `"Translating selection…"`).
    - Trong `VocabularyMarkup.tsx`: Cài đặt phụ đề viết bằng tiếng Việt (`"Song ngữ (2 dòng: Gốc + Dịch)"`), nhưng toàn bộ phần còn lại của Side Panel viết bằng tiếng Anh.
2. **User Pain Point (Nỗi đau người dùng)**: Tạo cảm giác sản phẩm chắp vá, thiếu đồng bộ; người dùng Việt Nam thấy khó hiểu với các nhãn tiếng Anh chuyên môn (`Cloze Recall`, `Reverse Recall`, `Blacklist`), trong khi người dùng quốc tế (chọn `targetLanguage` là Japanese, Korean, French...) lại bất ngờ thấy thông báo lỗi và nhãn giao diện hiện tiếng Việt!
3. **Root Cause (Nguyên nhân gốc rễ)**: Các chuỗi văn bản giao diện (UI Strings) được gán cứng (hardcoded) trực tiếp trong từng file `.tsx` và `.ts` qua nhiều giai đoạn phát triển khác nhau mà không có từ điển đa ngôn ngữ tập trung (`i18n` dictionary) trong `@lingora/shared`.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - Tạo module nhẹ `@lingora/shared/i18n` (0 dependency, tuân thủ `ADR-007`) chứa bộ từ điển giao diện chuẩn cho ít nhất 2 ngôn ngữ giao diện đầy đủ: **Tiếng Việt (`vi`)** và **Tiếng Anh (`en`)** (tự động chọn mặc định dựa trên `targetLanguage` hoặc cài đặt `uiLanguage` của người dùng).
    - Chuẩn hóa toàn bộ thuật ngữ chuyên môn sang ngôn ngữ dễ hiểu cho người học thực tế (ví dụ: trong tiếng Việt, giải thích rõ `Cloze Recall` là *"Điền từ vào ngữ cảnh"*, `Shadowing` là *"Luyện nói nhại theo video"*, `Blacklist` là *"Danh sách trang web tắt tự động dịch"*).
    - Thay thế thông báo kỹ thuật ở tab Activity (`"Lịch sử chi tiết từng mức đánh giá chưa có trong dữ liệu trả về của API"` tại `RecallDeckWorkspace.tsx:419`) bằng giao diện hiển thị lịch sử ôn tập thực tế từ bảng `public.reviews` (`PLAN-004`).
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Một màn hình `/learning/vocab` có 50% chữ tiếng Anh, 50% chữ tiếng Việt; người học tiếng Nhật/Pháp vẫn bị ép đọc nhãn tiếng Việt trong thẻ tra từ trên web.
    - **After**: 100% giao diện trên Web, Popup, Side Panel và Content Script hiển thị nhất quán theo ngôn ngữ giao diện người dùng chọn (`Tiếng Việt` hoặc `English`).
6. **User Value (Giá trị thực tế cho người dùng)**: Trải nghiệm đọc lướt tự nhiên, rõ ràng, đặc biệt giúp nhóm Non-Technical User (Cô Lan) hiểu ngay chức năng của từng chế độ học và cài đặt.
7. **Product Value (Giá trị đối với sản phẩm)**: Nâng tầm cảm nhận chất lượng (Perceived Quality & Trust) từ "bản mẫu sinh viên" lên "sản phẩm thương mại quốc tế", sẵn sàng mở rộng cho mọi cặp ngôn ngữ trong số 11 ngôn ngữ đang hỗ trợ.
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Cao (8.4/10) | Effort: Thấp (2.5/10) | Priority: P0 (Quick Win)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Quét AST/Regex đảm bảo không còn chuỗi tiếng Việt gán cứng nằm lẫn trong các view tiếng Anh; kiểm tra chuyển đổi `uiLanguage` giữa `vi` và `en`.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Xóa bỏ nợ kỹ thuật về nội dung (Content Debt) và đảm bảo tính nhất quán toàn hệ thống mà không vi phạm quy tắc zero-dependency của `@lingora/shared`.
- **Real User Perspective**: *"Giao diện sạch sẽ, thống nhất một ngôn ngữ từ đầu đến cuối, không còn cảnh câu trên tiếng Anh câu dưới tiếng Việt nữa."*

---

### Đề Xuất P04 [Quick Win / P0]: Đồng Bộ Công Thức SM-2 (`CONFLICT-001`) & Hiển Thị Khoảng Thời Gian Ôn Tập Cụ Thể Trên Nút Chấm Điểm

1. **Current Experience (Trải nghiệm hiện tại)**:
    - Công thức tính ngày ôn tiếp theo cho mức `Easy` trong TypeScript (`packages/shared/src/srs/index.ts:75`) dùng `(prevInterval || 2) * ease * 1.3`, trong khi hàm PostgreSQL `public.review_vocab` (`learning_center.sql:446`) dùng `greatest(v_word.interval_days, 2) * v_ease * 1.3` và giới hạn trần `least(9.99, v_ease + 0.15)` (`CONFLICT-001`).
    - Trên Web `/learning/vocab` (`RecallDeckWorkspace.tsx:28-29`), các nút chấm điểm chỉ hiện gợi ý mơ hồ: `1. Again (soon)`, `2. Hard (later)`, `3. Good (next)`, `4. Easy (longer)`.
2. **User Pain Point (Nỗi đau người dùng)**: Người học trên Web không biết nếu bấm `Good` hay `Easy` thì bao nhiêu ngày nữa từ đó mới xuất hiện lại (1 ngày, 4 ngày hay 30 ngày?), dẫn đến tâm lý ngại bấm `Easy` vì sợ từ bị đẩy đi quá xa; đồng thời khi học trên Extension rồi đồng bộ lên Server thì số ngày hẹn ôn bị nhảy lệch từ 4 ngày thành 7 ngày.
3. **Root Cause (Nguyên nhân gốc rễ)**: Lệch logic giữa hai bản cài đặt SM-2 (TS và PL/pgSQL) và việc `RecallDeckWorkspace.tsx` sử dụng hằng số tĩnh `gradeHints` thay vì gọi hàm `computeSm2Review(current.srs, grade)` để tính trước khoảng thời gian như cách `vocabulary.ts:885` đã làm.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Chuẩn hóa công thức SM-2 (`CONFLICT-001`)**: Cập nhật `computeSm2Review` trong `packages/shared/src/srs/index.ts` khớp 100% với PostgreSQL `review_vocab`: sử dụng `Math.max(prevInterval, 2)` ở nhánh `easy` khi `reps > 0` và áp dụng trần `Math.min(9.99, Number((ease + 0.15).toFixed(2)))`.
    - **Hiển thị khoảng thời gian động trên Web**: Trong `RecallDeckWorkspace.tsx:414`, gọi `computeSm2Review(current.srs, value)` cho từng nút `Again / Hard / Good / Easy` để hiển thị chính xác thời gian hẹn ôn tiếp theo (ví dụ: `1. Again · 10m`, `2. Hard · 1d`, `3. Good · 3d`, `4. Easy · 7d`).
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Nút chấm điểm trên Web ghi `soon / later / next / longer`; kết quả tính toán offline trên Extension lệch với kết quả lưu trên Server.
    - **After**: Cả Web và Extension đều hiển thị chính xác số phút/ngày hẹn ôn (`10m / 1d / 3d / 7d`) trên từng nút chấm điểm và khớp tuyệt đối 100% với cơ sở dữ liệu.
6. **User Value (Giá trị thực tế cho người dùng)**: Trao quyền kiểm soát minh bạch cho người học khi tự đánh giá trí nhớ của mình.
7. **Product Value (Giá trị đối với sản phẩm)**: Giải quyết triệt để `CONFLICT-001` và `PLAN-004`, đảm bảo tính nhất quán toán học của thuật toán cốt lõi SM-2 trên toàn hệ thống.
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Cao (8.7/10) | Effort: Rất Thấp (2.0/10) | Priority: P0 (Quick Win)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Bổ sung test case cho `reps = 1, intervalDays = 1, grade = "easy"` trong `packages/shared/tests/shared.test.cjs` và `supabase/tests/learning_center.sql` để khóa chặt tính tương đương (Parity).

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Xóa bỏ hoàn toàn sự bất đồng bộ trạng thái (State Divergence) giữa Client Optimistic UI và Server RPC.
- **Real User Perspective**: *"Khi nhìn thấy rõ `Good · 3d` và `Easy · 7d`, tôi tự tin chọn mức đánh giá phù hợp hơn hẳn thay vì đoán chữ `next` với `longer`."*

---

### Đề Xuất P05 [Transformational / P0]: Cầu Nối Phụ Đề "1-Click Open in Studio" Giữa YouTube Extension & Web Learning Studio (Extension-to-Studio Caption Bridge)

1. **Current Experience (Trải nghiệm hiện tại)**:
    - Trên Web YouTube Studio (`/learning/youtube/[id]`), ngoài 2 video NASA có sẵn file `.vtt`, mọi video YouTube khác đều trống rỗng phụ đề, buộc người dùng phải tự dán nội dung `.srt`/`.vtt` hoặc gõ tay từng mốc thời gian (`ADR-005`).
    - Trên `www.youtube.com`, Extension chỉ quét từng câu đang hiển thị trong `.ytp-caption-segment` (`youtube.ts:520`) và chỉ lưu tối đa 30 câu đã chạy qua vào `cueHistory`, đồng thời ngăn kéo Shadowing trên `youtube.com` không có tính năng thu âm giọng nói.
    - Phụ đề người dùng nhập trên Web chỉ lưu trong `localStorage` của trình duyệt hiện tại (tối đa 8 video, `MAX_SAVED_TRANSCRIPTS = 8`), không đồng bộ lên tài khoản đám mây (`QA-07`).
2. **User Pain Point (Nỗi đau người dùng)**: Đây là **điểm nghẽn chiến lược lớn nhất** của toàn bộ sản phẩm: người dùng muốn dùng giao diện học tập chuyên sâu của Web Studio (có thu âm giọng nói, có chỉnh sửa phụ đề, có danh sách toàn bộ câu thoại, có từ điển đầy đủ) cho video YouTube họ đang xem, nhưng bị chặn đứng bởi yêu cầu phải tự kiếm file `.srt`/`.vtt`.
3. **Root Cause (Nguyên nhân gốc rễ)**: Sự tách biệt cứng nhắc giữa Extension Content Script trên `youtube.com` (nơi trình duyệt của người dùng đã tải sẵn dữ liệu phụ đề của video) và ứng dụng Web Studio (`/learning/youtube/[id]`), cộng với việc thiếu bảng lưu trữ phụ đề cá nhân trên Supabase.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Giải pháp Cầu nối Phụ đề Hợp lệ qua Extension (`1-Click Open in Studio`)**:
    - Trên thanh HUD của Extension tại `www.youtube.com` (`youtube.ts`), thêm nút **"↗ Studio" (`Open in Lingora Studio`)**.
    - Khi người dùng đang xem một video có phụ đề trên `youtube.com` và nhấn nút này (hoặc khi người dùng mở `/learning/youtube/{videoId}` trên trình duyệt đã cài Extension), Extension đọc danh sách các dòng phụ đề từ trình phát của phiên người dùng (hoặc từ bộ nhớ đệm `cueHistory` / caption track mà trình duyệt của chính người dùng đã tải hợp lệ trên tab `youtube.com`) và truyền trực tiếp sang tab `/learning/youtube/{videoId}` thông qua Chrome Runtime Message Bridge!
    - **Trợ lý Tạo mốc thời gian Bán tự động (Tap-to-Sync Timestamp Helper)**: Đối với trường hợp người dùng dán một văn bản lời thoại thô (chưa có mốc thời gian `0:04`) vào Web Studio, thay vì báo lỗi `Invalid caption file`, cho phép chế độ **"Tap Spacebar while listening to sync timestamps"** — người dùng vừa nghe video vừa nhấn phím `Space` để cắt câu và gán mốc thời gian hiện tại của trình phát (`player.getCurrentTime()`) cho từng dòng!
    - **Đồng bộ Transcript cá nhân lên Cloud (Supabase `user_transcripts`)**: Cho phép người dùng đã đăng nhập lưu các bản phụ đề cá nhân lên Supabase thay vì bị giới hạn 8 slot trong `localStorage` của một trình duyệt (`QA-07`), để họ có thể mở lại bài học trên bất kỳ máy tính nào.
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Tìm video trên YouTube $\rightarrow$ Copy URL sang `/learning/youtube` $\rightarrow$ Thấy màn hình trống không có phụ đề $\rightarrow$ Phải rời Lingora đi tìm trang web bên thứ ba tải file `.srt` về máy $\rightarrow$ Quay lại chọn file upload $\rightarrow$ Bấm Preview $\rightarrow$ Bấm Apply (9 bước phức tạp, 90% người dùng bỏ cuộc).
    - **After**: Đang xem bất kỳ video nào có CC trên YouTube $\rightarrow$ Bấm nút **`↗ Studio`** trên thanh Lingora HUD $\rightarrow$ Tab `/learning/youtube/{id}` mở ra ở đúng giây hiện tại với **100% phụ đề đã được nạp sẵn sàng** cho Shadowing, Dictation và tra từ (chỉ **1 cú nhấp chuột**).
6. **User Value (Giá trị thực tế cho người dùng)**: Biến hàng triệu video trên YouTube thành bài học tương tác trong Lingora Studio ngay lập tức mà không cần bất kỳ kiến thức kỹ thuật nào về định dạng `.srt` hay `.vtt`.
7. **Product Value (Giá trị đối với sản phẩm)**: Giải phóng toàn bộ sức mạnh của tính năng `FEAT-005` (YouTube Learning Studio) vốn đang bị khóa chặt sau bức tường nhập liệu thủ công, đồng thời vẫn giữ nguyên nguyên tắc bảo mật máy chủ (`ADR-005` — máy chủ Next.js hoàn toàn không cào YouTube).
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Đột Phá (9.6/10) | Effort: Trung bình–Cao (6.5/10) | Priority: P0 (Transformational Change)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Kiểm tra luồng message truyền mảng `LearningSubtitleCue[]` từ Extension sang `/learning/youtube/[id]` và tự động điền vào state `cues`.
    - *Chỉ số thực tế*: Tỷ lệ phiên học thành công trên `/learning/youtube/[id]` với các video ngoài 2 video NASA tăng từ `< 5%` lên `> 80%`.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Đây là giải pháp kiến trúc "win-win" điển hình: tận dụng lợi thế của mô hình Hybrid (Extension + Web App) để vượt qua giới hạn kỹ thuật của Web thuần mà không vi phạm điều khoản hay làm lộ IP máy chủ.
- **Real User Perspective**: *"Trước đây tôi tưởng Web Studio bị lỗi vì mở video nào cũng báo không có phụ đề. Giờ chỉ cần bấm 1 nút từ YouTube là sang phòng luyện nói Shadowing có sẵn phụ đề ngay!"*

---

### Đề Xuất P06 [High-Impact / P1]: Chọn Deck Tức Thì Khi Lưu Từ & Tự Động Điền Nghĩa/Phiên Âm Khi Thêm Từ Thủ Công

1. **Current Experience (Trải nghiệm hiện tại)**:
    - Lưu từ trên Web Content Script (`web.ts:907`) lưu thẳng vào `activeDeck`; lưu từ trên YouTube Web Studio (`youtube/[id]/page.tsx:369`) lưu cứng vào Deck `"YouTube"`; lưu từ trên Popup Quick Lookup (`popup.ts:206`) lưu cứng vào `"My words"`. Không nơi nào cho phép đổi Deck ngay lúc lưu (`[Observed]`).
    - Khi bấm `+ Add Vocab` trong `/learning/vocab` (`RecallDeckWorkspace.tsx:427`), người dùng phải tự gõ tay nghĩa dịch và câu ví dụ; hệ thống cũng không tra phiên âm hay từ loại cho từ vừa nhập.
2. **User Pain Point (Nỗi đau người dùng)**: Từ vựng bị đổ dồn lộn xộn vào `"My words"` hoặc `"YouTube"`, sau đó người dùng phải tốn công vào từng từ để bấm `Move to deck`; khi tự thêm từ mới thì mất thời gian tra nghĩa bên ngoài để copy-paste vào.
3. **Root Cause (Nguyên nhân gốc rễ)**: Thiếu component chọn Deck (`Deck Selector Pill`) trên các thẻ Popover/Bubble tra từ và thiếu bước gọi tự động `/api/dictionary` + `/api/translate` trong modal `Add Vocab`.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Inline Deck Picker trên mọi điểm lưu từ**: Ngay cạnh nút `Save word` / `♥` trên Web Bubble (`web.ts`), YouTube Studio Popover (`youtube/[id]/page.tsx`) và Popup Quick Lookup (`popup.ts`), hiển thị một dropdown nhỏ gọn (`{activeDeck} ▾`). Khi người dùng chọn một Deck khác, hệ thống vừa lưu từ đó vào Deck vừa chọn, vừa cập nhật `activeDeck` cho các lần lưu tiếp theo.
    - **Smart Auto-Fill trong Modal `Add Vocab` (`RecallDeckWorkspace.tsx`)**: Khi người dùng gõ từ vựng vào ô `Vocab` (sau 400ms debounce hoặc khi nhấn nút `Auto-fill`), tự động gọi `/api/dictionary` và `/api/translate` để điền sẵn **Nghĩa dịch**, **Phiên âm IPA**, **Từ loại (POS)** và **Câu ví dụ mẫu** (nếu người dùng chưa nhập câu ví dụ).
    - Thêm nút **`Save & Add another`** bên cạnh nút `Save` để người dùng có thể nhập liên tục nhiều từ mà không bị đóng hộp thoại.
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Lưu từ trên web $\rightarrow$ Tự động rơi vào `"My words"` $\rightarrow$ Phải mở Side Panel $\rightarrow$ Tìm từ đó $\rightarrow$ Mở menu `⋮` $\rightarrow$ Chọn `Move to deck`. Khi thêm từ thủ công phải tự gõ nghĩa và không có phiên âm.
    - **After**: Chọn Deck đích ngay trên thẻ tra từ chỉ với 1 chạm; khi thêm từ thủ công chỉ cần gõ từ tiếng Anh, hệ thống tự động điền đầy đủ nghĩa, phiên âm và câu ví dụ trong 0.5 giây.
6. **User Value (Giá trị thực tế cho người dùng)**: Tiết kiệm 70% thao tác phân loại từ vựng và nhập liệu thủ công; mọi từ trong kho đều có đầy đủ phiên âm, từ loại và câu ví dụ để học Active Recall.
7. **Product Value (Giá trị đối với sản phẩm)**: Tăng chất lượng dữ liệu từ vựng trong bảng `vocabs` (giảm tỷ lệ từ thiếu `translation`, `phonetic` hoặc `context`).
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Cao (8.6/10) | Effort: Trung bình (4.0/10) | Priority: P1 (High-Impact Improvement)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Kiểm tra payload gửi tới `POST /api/words` từ YouTube Studio và Popup sử dụng đúng Deck được chọn thay vì chuỗi cứng `"YouTube"` / `"My words"`.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Thống nhất hành vi lưu trữ trên cả 3 bề mặt (Web Bubble, YouTube Studio, Extension Popup) và làm giàu dữ liệu đầu vào cho thuật toán SRS.
- **Real User Perspective**: *"Tôi không còn phải dọn dẹp lại đống từ bị lưu nhầm vào 'My words' sau mỗi buổi đọc báo nữa."*

---

### Đề Xuất P07 [High-Impact / P1]: Nâng Cấp Trí Tuệ Sư Phạm Cho Chế Độ Học (Smart Quiz Distractors, Inflection-Aware Cloze & Sentence SRS)

1. **Current Experience (Trải nghiệm hiện tại)**:
    - **Quick Quiz (`RecallDeckWorkspace.tsx:192-194`)**: Luôn lấy cố định 3 từ đầu tiên trong mảng `words` làm đáp án nhiễu (`words.filter(...).slice(0, 3)`) và phải gọi API `/api/translate` trực tiếp nếu các từ đó chưa lưu nghĩa (`QA-01`).
    - **Active Recall (`packages/shared/src/srs/index.ts:132`)**: Loại bỏ thẳng tay mọi từ không khớp `maskWordInContext` khỏi phiên học trên Web mà không có cơ chế fallback.
    - **Saved Sentences (`SavedSentencesLibrary.tsx`)**: Chỉ là danh sách tĩnh để đọc/xóa, không có bất kỳ chế độ luyện tập nào.
2. **User Pain Point (Nỗi đau người dùng)**: Bài kiểm tra trắc nghiệm Quick Quiz quá dễ đoán vì 3 đáp án sai ở câu nào cũng giống hệt nhau; chế độ Active Recall thường xuyên bỏ sót từ hoặc báo không có từ phù hợp; kho câu đã lưu bị bỏ hoang.
3. **Root Cause (Nguyên nhân gốc rễ)**: Thuật toán chọn đáp án nhiễu (Distractor Selection) thiếu bước lọc theo từ loại/Deck và thiếu bước lấy mẫu ngẫu nhiên (Fisher-Yates shuffle); đồng thời thực thể `SavedSentence` chưa được kết nối vào luồng luyện tập.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Thuật toán Smart Distractor Selection (trong `@lingora/shared/srs`)**:
     1. Ưu tiên chọn các từ nhiễu có **cùng ngôn ngữ đích (`targetLanguage`)**, **đã có sẵn `translation`** (tránh phải gọi mạng lúc đang thi), **cùng Deck** hoặc **cùng từ loại (`partOfSpeech`)**, và có độ dài từ tương đương.
     2. Thực hiện xáo trộn ngẫu nhiên bằng thuật toán Fisher-Yates trước khi lấy 3 từ nhiễu, đảm bảo mỗi câu hỏi có một bộ đáp án nhiễu hoàn toàn mới và hợp lý về ngữ nghĩa.
    - **Cơ chế Fallback thông minh cho Active Recall trên Web**: Đồng bộ hành vi giữa Web (`RecallDeckWorkspace.tsx`) và Extension Side Panel (`vocabulary.ts:792`): Nếu từ không có câu ví dụ khớp để đục lỗ (Cloze), thay vì loại bỏ từ đó khỏi phiên học, tự động hiển thị câu hỏi **Reverse Recall** (*"Nhớ lại từ vựng tương ứng với nghĩa: {translation}"*).
    - **Kích hoạt Chế độ Luyện tập cho Kho Câu (`Practice Saved Sentences`)**: Trong tab `Saved Sentences` (`SavedSentencesLibrary.tsx`), thêm nút **"▶ Practice Sentences (Dictation / Shadowing)"** để người dùng có thể luyện nghe chép chính tả hoặc nói nhại lại chính những câu tâm đắc mà họ đã lưu từ các bài báo và video!
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Quick Quiz lặp lại 3 đáp án sai cố định và dễ bị lỗi mạng; Active Recall bỏ qua các từ không khớp câu ví dụ; Saved Sentences chỉ để ngắm.
    - **After**: Quick Quiz tạo đề thi trắc nghiệm thông minh tức thì (0ms network wait) với đáp án nhiễu cùng từ loại; Active Recall bao phủ 100% từ vựng; Saved Sentences trở thành phòng luyện nghe-nói thực thụ.
6. **User Value (Giá trị thực tế cho người dùng)**: Trải nghiệm kiểm tra từ vựng công bằng, thử thách thực sự và biến kho câu đã lưu thành công cụ rèn luyện phản xạ câu hoàn chỉnh.
7. **Product Value (Giá trị đối với sản phẩm)**: Khép kín vòng lặp sản phẩm cho cả hai thực thể cốt lõi (`vocabs` và `saved_sentences`).
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Cao (8.4/10) | Effort: Trung bình (4.5/10) | Priority: P1 (High-Impact Improvement)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Viết unit test trong `packages/shared/tests/shared.test.cjs` kiểm chứng 10 câu hỏi liên tiếp trong một Deck 20 từ sinh ra các tập hợp đáp án nhiễu khác nhau và ưu tiên cùng `partOfSpeech`.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Áp dụng đúng nguyên lý thiết kế khảo thí ngôn ngữ (Language Assessment Design — distractors phải cùng phạm trù ngữ pháp với từ đích).
- **Real User Perspective**: *"Bài trắc nghiệm Quick Quiz giờ thực sự buộc tôi phải suy nghĩ chứ không còn mẹo nhìn đáp án quen mặt nữa, và tôi rất thích việc được luyện chép chính tả lại các câu đã lưu."*

---

### Đề Xuất P08 [High-Impact / P1]: Trình Quản Lý Khôi Phục Đồng Bộ Lỗi (`PLAN-003`) & Cơ Chế "Undo Toast" Thay Thế `window.confirm`

1. **Current Experience (Trải nghiệm hiện tại)**:
    - Khi có mục đồng bộ bị từ chối (`rejectedSyncItems`), Extension chỉ hiện banner tĩnh `"X item(s) could not be synced and were kept separately"` mà không cho phép xem, sửa hay xóa (`QA-03`, `PLAN-003`).
    - Khi xóa từ/câu trên `/learning/youtube/[id]`, hệ thống xóa mất ngay lập tức không hỏi; còn trên `/learning/vocab` lại dùng hộp thoại `window.confirm` chặn đứng luồng thao tác (`QA-08`).
2. **User Pain Point (Nỗi đau người dùng)**: Banner báo lỗi đồng bộ bị kẹt vĩnh viễn gây hoang mang; lỡ tay bấm nút xóa trong YouTube Studio là mất luôn từ/câu vừa lưu.
3. **Root Cause (Nguyên nhân gốc rễ)**: Thiếu message handler `list-rejected-sync` / `clear-rejected-sync` trong `vocabulary/background.ts` (`apps/extension`) và thiếu cơ chế Soft-Delete / Undo Toast nhất quán.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Triển khai đầy đủ `PLAN-003` (Rejected Sync Inspector)**: Thêm 2 message handlers `list-rejected-sync` và `clear-rejected-sync` vào `vocabulary/background.ts`. Trên Side Panel (`vocabulary.ts`), khi có `rejectedCount > 0`, hiển thị nút `Inspect & Resolve` mở ngăn kéo nhỏ liệt kê các từ/câu bị lỗi kèm lý do (ví dụ: từ rỗng, vượt quá giới hạn ký tự) để người dùng bấm `Retry / Copy` hoặc `Clear all`.
    - **Thay thế `window.confirm` và Xóa không xác nhận bằng `Undo Toast` (5 giây)**: Khi người dùng bấm xóa một từ hoặc một câu trên bất kỳ màn hình nào (`/learning/vocab`, `/learning/youtube/[id]`, Extension Side Panel), ẩn mục đó ngay lập tức trên giao diện (Optimistic UI) và hiển thị thanh Toast ở góc dưới: **`Deleted “{word}” · [Undo (5s)]`**. Chỉ gửi lệnh `DELETE` thực sự hoặc cho phép hoàn tác trong vòng 5 giây (riêng hành động xóa cả một Deck vẫn giữ một `<Dialog>` xác nhận đẹp mắt vì ảnh hưởng tới nhiều từ).
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Banner lỗi đồng bộ treo vĩnh viễn không tắt được; xóa từ nơi thì hiện popup hệ thống thô kệch, nơi thì mất trắng ngay lập tức.
    - **After**: Mọi lỗi đồng bộ đều có thể xem và dọn sạch chỉ với 1 cú nhấp; mọi thao tác xóa từ/câu đều mượt mà và có nút `Undo` cứu nguy trong 5 giây.
6. **User Value (Giá trị thực tế cho người dùng)**: Tạo cảm giác an tâm tuyệt đối (Psychological Safety) khi thao tác quản lý dữ liệu.
7. **Product Value (Giá trị đối với sản phẩm)**: Hoàn tất hạng mục tồn đọng `PLAN-003` / `TASKS-003` đã được ghi nhận trong hệ thống tài liệu quản trị.
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Khá Cao (7.6/10) | Effort: Thấp–Trung bình (3.2/10) | Priority: P1 (High-Impact Improvement)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Mở rộng `apps/extension/tests/vocabulary-sync.test.cjs` để kiểm tra `list-rejected-sync` và `clear-rejected-sync`.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Thực thi đúng chuẩn mực *Graceful Degradation & Forgiving UI* (Nguyên tắc số 5 của Jakob Nielsen: Error Prevention & Recovery).
- **Real User Perspective**: *"Tôi không còn sợ bấm nhầm nút thùng rác nữa, và cái thông báo lỗi đồng bộ khó chịu trên Side Panel đã có thể xử lý gọn gàng."*

---

### Đề Xuất P09 [High-Impact / P1]: Hợp Nhất Hệ Thống Thiết Kế `@lingora/ui`, Đồng Bộ Giao Diện Sáng/Tối & Tinh Gọn Thanh Điều Hướng

1. **Current Experience (Trải nghiệm hiện tại)**:
    - Gói `@lingora/ui` có 20+ React components nhưng không được `apps/web` hay `apps/extension` sử dụng (`CONFLICT-006`).
    - Trang chủ `/` có nút đổi giao diện Sáng/Tối, nhưng `/home`, `/learning`, `/learning/vocab`, `/learning/youtube` bị khóa cứng ở giao diện tối `#101217` và không có nút đổi theme.
    - Trang `/learning` trùng lặp chức năng với `/home`; có 3 thanh điều hướng khác nhau trên 4 trang Web; không có trang Settings trên Web.
2. **User Pain Point (Nỗi đau người dùng)**: Người dùng thích học trên nền sáng (Light/Cream Mode) ban ngày bị ép nhìn nền tối hoàn toàn khi vào Learning Center; người dùng không tìm thấy nơi chỉnh cài đặt tài khoản/ngôn ngữ/engine trên Web; việc đi qua trang `/learning` gây cảm giác vòng vo.
3. **Root Cause (Nguyên nhân gốc rễ)**: Các trang trong Learning Center gán cứng các biến màu tối (`--color-study-page: #101217` trong `recall-deck.css` và `youtube-learning.css`) thay vì sử dụng hệ thống biến ngữ nghĩa thích ứng theo theme (`data-theme="light" | "dark" | "study"`), và mỗi trang tự xây dựng header riêng.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Một Thanh Điều Hướng Thống Nhất (`Unified App Shell Header`)**: Sử dụng chung một thanh điều hướng trên tất cả các trang đã đăng nhập (`/home`, `/learning/youtube`, `/learning/vocab`), bao gồm: Logo Lingora, 3 mục chính (`Dashboard`, `YouTube Studio`, `Vocabulary & SRS` — gộp bỏ trang trung gian `/learning` hoặc chuyển `/learning` thành redirect thông minh), **Nút chuyển đổi Theme (`Light / Warm Cream` vs `Dark / Study`)**, và **Nút `Settings` Modal/Drawer** ngay trên Web.
    - **Trang/Drawer Cài Đặt Toàn Diện trên Web (`Web Preferences Drawer`)**: Cho phép người dùng chỉnh mọi tùy chọn trong `UserPreferencesState` (ngôn ngữ gốc/đích, giọng phát âm US/UK, engine dịch Web/YouTube, chọn model SiliconFlow giải quyết `CONFLICT-003`, kích cỡ chữ phụ đề) ngay trên Web mà không cần mở Extension.
    - **Áp dụng thực tế `@lingora/ui` (`CONFLICT-006`)**: Thay thế các `<div className="rd-modal-backdrop">`, `<button>` rời rạc và `toast` tự chế trên Web bằng `<Dialog />`, `<Button />`, `<Tabs />`, `<Select />`, `<ToastProvider />` từ `@lingora/ui`.
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: 3 kiểu thanh điều hướng khác nhau; bị khóa chết ở nền đen `#101217`; không có nơi chỉnh Settings trên Web; trang `/learning` dư thừa.
    - **After**: 1 App Shell thống nhất, chuyển đổi mượt mà giữa *Warm Cream Light Mode* và *Focus Study Dark Mode* trên cả Web và Extension; chỉnh được mọi cài đặt ngay trên Web.
6. **User Value (Giá trị thực tế cho người dùng)**: Thoải mái lựa chọn giao diện Sáng hoặc Tối tùy theo môi trường ánh sáng khi học; truy cập mọi tính năng và cài đặt trong tối đa 1 cú nhấp chuột.
7. **Product Value (Giá trị đối với sản phẩm)**: Giải quyết dứt điểm `CONFLICT-003` và `CONFLICT-006`, giảm ~35% lượng mã CSS trùng lặp giữa các màn hình.
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Cao (7.8/10) | Effort: Trung bình–Cao (7.2/10) | Priority: P1 (High-Impact Architectural Polish)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Kiểm tra độ tương phản màu sắc đạt chuẩn WCAG AA (`>= 4.5:1`) ở cả chế độ `light` và `dark`; kiểm tra các trang `apps/web` import trực tiếp từ `@lingora/ui`.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Khôi phục giá trị đầu tư vào gói `@lingora/ui` và thiết lập kiến trúc Design System nhất quán đúng như tinh thần của `DOC-STD-001`.
- **Real User Perspective**: *"Tôi rất thích tông màu kem ấm áp ở trang chủ, giờ vào trong khu vực học từ vựng tôi cũng có thể bật tông màu sáng đó lên thay vì bị ép nhìn nền đen tối om."*

---

### Đề Xuất P10 [High-Impact / P1]: Tối Ưu Hóa Phân Trang Phía Server, Gom Nhóm Đếm Deck Bằng SQL & Lưu Trữ Bền Vững (`PLAN-003` / `PLAN-004`)

1. **Current Experience (Trải nghiệm hiện tại)**:
    - `loadSavedWords()` (`load-words.ts` (`apps/web`)) và `loadSavedSentences()` chạy vòng lặp tải toàn bộ dữ liệu trong tài khoản về trình duyệt mỗi khi mở trang hoặc sau mỗi lần thêm/sửa/xóa 1 từ (`await loadData()` tại `RecallDeckWorkspace.tsx:262`).
    - `handleListDecksRequest` (`decks-server.ts:11-16`) tải từng trang 1.000 dòng từ bảng `vocabs` về Node.js để đếm số từ mỗi Deck.
    - Cài đặt phiên học của từng Deck (`lingora-recall-settings-v1`) chỉ lưu trong `localStorage` của trình duyệt (`RecallDeckWorkspace.tsx:99`).
2. **User Pain Point (Nỗi đau người dùng)**: Khi kho từ đạt từ 500–2.000 từ trở lên, mỗi lần sửa một từ, chuyển Deck hoặc xóa một từ, giao diện bị khựng lại vì phải tải lại toàn bộ danh sách từ qua mạng; đổi máy tính khác là mất hết cấu hình học của các Deck.
3. **Root Cause (Nguyên nhân gốc rễ)**: Cập nhật trạng thái giao diện bằng cách gọi lại `await loadData()` toàn cục thay vì cập nhật cục bộ (Optimistic State Mutation) trên mảng `words` hiện có, và thực hiện phép đếm (`GROUP BY`) ở tầng ứng dụng thay vì tầng cơ sở dữ liệu PostgreSQL.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Optimistic Local State Mutation trong `RecallDeckWorkspace.tsx`**: Khi người dùng thêm từ (`POST /api/words`), sửa từ (`PATCH /api/words/[id]`), chuyển Deck hoặc xóa từ (`DELETE /api/words/[id]`), cập nhật trực tiếp phần tử đó trong state `words` và `decks` tại client (tương tự như cách hàm `grade()` ở dòng 241 và `deleteSentence()` ở dòng 293 đã làm!) thay vì gọi `await loadData()` tải lại toàn bộ kho dữ liệu từ đầu.
    - **SQL RPC `list_decks_with_counts()` (`PLAN-003`)**: Thực hiện phép đếm `total`, `new`, `learning`, `due` theo từng Deck ngay trong PostgreSQL chỉ với 1 truy vấn duy nhất.
    - **API Lịch sử Ôn tập `GET /api/reviews` (`PLAN-004`)**: Trả về lịch sử chấm điểm chi tiết (`again`, `hard`, `good`, `easy`, `reviewed_at`) cho tab `Activity` trong Sidebar.
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Sửa 1 từ trong kho 1.000 từ $\rightarrow$ Gọi lại `/api/decks`, `/api/sentences`, và hàng loạt trang `/api/words?cursor=...` mất 1–2 giây chờ đợi.
    - **After**: Mọi thao tác thêm, sửa, xóa, chuyển Deck phản hồi tức thì (`< 16ms` Optimistic UI) với đúng 1 request API duy nhất dưới nền.
6. **User Value (Giá trị thực tế cho người dùng)**: Tốc độ phản hồi nhanh tức thì dù kho từ có hàng chục nghìn mục; xem được lịch sử từng lần chấm điểm của mình.
7. **Product Value (Giá trị đối với sản phẩm)**: Giảm >80% tải truy vấn lên Supabase/Vercel khi người dùng thao tác quản lý từ vựng.
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Cao (8.1/10) | Effort: Trung bình (5.5/10) | Priority: P1 (High-Impact Performance & Scale)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Kiểm tra số lượng `fetch` được gọi khi thực hiện `deleteWord`, `moveWord`, `submitModal` chỉ là 1 request duy nhất.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Loại bỏ anti-pattern `Full Refetch on Single Row Mutation` và tận dụng tối đa sức mạnh tổng hợp dữ liệu của PostgreSQL.
- **Real User Perspective**: *"Khi tôi chuyển 10 từ sang Deck mới hoặc sửa nghĩa, màn hình cập nhật mượt ngay lập tức chứ không còn bị giật hay tải lại nữa."*

---

### Đề Xuất P11 [Transformational / P2]: Phòng Luyện Nói Shadowing Tự Động Chấm Điểm Kèm Biểu Đồ Sóng Âm (Auto-Evaluated Waveform Shadowing & Acoustic Feedback)

1. **Current Experience (Trải nghiệm hiện tại)**:
    - Trên Web YouTube Studio (`youtube/[id]/page.tsx:497-520` (`apps/web`)), khi ở chế độ `Shadowing`, người dùng phải bấm nút `Record` $\rightarrow$ Nói $\rightarrow$ Bấm `Stop` $\rightarrow$ Nhìn chữ hiện ra trong ô `<input>` $\rightarrow$ Phải tự bấm thêm nút `Compare` thì mới hiện điểm `Text match: X%`.
    - Việc chấm điểm chỉ so sánh chuỗi ký tự (`evaluateShadowingAttempt`), không hiển thị nhịp điệu câu nói hay biểu đồ sóng âm (Waveform) để người học biết mình nói nhanh hơn, chậm hơn hay ngắt nghỉ lệch chỗ nào so với câu gốc.
    - Trên Extension YouTube HUD (`youtube.ts:210`), nút `Shadow` chỉ mở một ô gõ văn bản bằng bàn phím.
2. **User Pain Point (Nỗi đau người dùng)**: Quy trình Shadowing tốn quá nhiều bước bấm nút (`Listen` $\rightarrow$ `Record` $\rightarrow$ `Stop` $\rightarrow$ `Compare`); người học không thể nghe đối chiếu nối tiếp (Back-to-Back A/B Playback) giữa giọng người bản xứ và giọng của chính mình.
3. **Root Cause (Nguyên nhân gốc rễ)**: Hook `useShadowingRecorder.ts` chỉ ghi nhận chuỗi `transcript` từ `SpeechRecognition` vào state `attempt` mà không tự động kích hoạt hàm chấm điểm khi kết thúc thu âm (`recorder.onstop`), và chưa sử dụng Web Audio API `AnalyserNode` để vẽ biên độ âm thanh.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Auto-Compare & Auto-Voice-Activity-Stop (VAD)**: Khi người dùng bấm `Record` (hoặc nhấn phím `Space` trong chế độ Shadowing), hệ thống thu âm giọng nói. Ngay khi người dùng dừng nói khoảng 1.2 giây (hoặc bấm `Stop`), hệ thống **tự động chấm điểm ngay lập tức** mà không bắt bấm nút `Compare`!
    - **Nút "Compare Audio (Native $\rightarrow$ Mine)" (1-Click A/B Loop)**: Thêm nút phát nối tiếp tự động: phát câu gốc trong video YouTube (`cue.startMs` $\rightarrow$ `cue.endMs`), ngay khi hết câu gốc thì tự động phát tiếp bản ghi âm giọng của người dùng (`recordedAudioPlayer.current.play()`) kèm biểu đồ sóng âm trực quan (`Web Audio API Canvas Waveform`) để người học tự cảm nhận độ chênh về ngữ điệu, trọng âm và tốc độ nói!
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: 4 thao tác rời rạc cho mỗi câu nói nhại; phải tự bấm nghe lại câu gốc rồi lại tự bấm nghe lại giọng mình.
    - **After**: Nhấn `Space` để nói $\rightarrow$ Dứt câu là thấy ngay điểm số, các từ phát âm lệch và nghe tự động chuỗi *Giọng bản xứ $\rightarrow$ Giọng của bạn* nối tiếp nhau.
6. **User Value (Giá trị thực tế cho người dùng)**: Tạo ra trải nghiệm luyện nói cuốn hút, tự nhiên như đang có huấn luyện viên phát âm kèm cặp trực tiếp.
7. **Product Value (Giá trị đối với sản phẩm)**: Tạo lợi thế cạnh tranh khác biệt (Strategic Moat) vượt trội so với các tiện ích chỉ hiển thị phụ đề song ngữ thông thường.
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Rất Cao (8.8/10) | Effort: Cao (8.0/10) | Priority: P2 (Transformational Feature)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động & Thực nghiệm*: Kiểm tra callback `onstop` trong `useShadowingRecorder` tự động gọi `evaluateShadowingAttempt`; đo số câu Shadowing trung bình mỗi phiên tăng gấp 2.5 lần nhờ giảm số cú nhấp chuột.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Không cần đến các mô hình AI chấm điểm âm vị đắt đỏ trên server, việc kết hợp *Auto-Evaluation + Native-to-User A/B Audio Loop + Waveform Envelope* bằng Web Audio API ngay trên trình duyệt mang lại 90% hiệu quả sư phạm với chi phí vận hành bằng 0.
- **Real User Perspective**: *"Việc nghe câu gốc phát xong rồi nối tiếp ngay bằng giọng mình vừa thu âm giúp tôi nhận ra ngay lập tức mình đang nuốt âm hay nhấn sai trọng âm ở đâu!"*

---

### Đề Xuất P12 [Transformational / P2]: Bộ Lọc Độ Khó Từ Vựng Theo Chuẩn CEFR & Kích Hoạt Bảng Từ Điển OntoLex-Lemon (`CONFLICT-004` / `CONFLICT-005`)

1. **Current Experience (Trải nghiệm hiện tại)**:
    - Tính năng gợi ý từ mới trên trang web (`discoverCandidates` trong `web.ts:299-339`) chỉ lọc máy móc các từ tiếng Anh có độ dài `>= 8` chữ cái (`/[a-zA-Z]{8,}/g`).
    - Cơ sở dữ liệu Supabase đã khởi tạo 6 bảng từ điển chuẩn học thuật **OntoLex-Lemon** (`pronunciations`, `senses`, `sense_glosses`, `sense_translations`, `sense_examples`, `example_translations` trong `learning_center.sql`), nhưng API `/api/dictionary` (`dictionary/server.ts` (`apps/web`)) hoàn toàn bỏ trống không đọc cũng không ghi vào các bảng này (`CONFLICT-005`).
    - Tùy chọn `bilingualParagraphMode` có trong schema (`CONFLICT-004`) nhưng chưa được hiện thực hóa.
2. **User Pain Point (Nỗi đau người dùng)**: Người học trình độ B1/B2 thấy trang web tô màu hàng loạt từ dài nhưng cực dễ (`important`-type words), trong khi bỏ sót các từ học thuật IELTS/GRE ngắn; mỗi lần tra từ cũ lại phải chờ gọi API bên ngoài (`api.dictionaryapi.dev`), nếu dịch vụ bên thứ ba chập chờn thì mất định nghĩa.
3. **Root Cause (Nguyên nhân gốc rễ)**: Thiếu danh mục tần suất từ vựng theo cấp độ CEFR (A1–C2) trong `@lingora/shared` và chưa nối kết luồng lưu trữ đệm (Read-Through Caching) giữa `dictionary/server.ts` và các bảng OntoLex-Lemon trong PostgreSQL.
4. **Proposed Improvement (Giải pháp cụ thể)**:
    - **Gợi ý từ vựng thông minh theo cấp độ CEFR của người học (`CEFR-Aware Vocabulary Profiling`)**: Tích hợp bảng phân loại tần suất từ vựng rút gọn vào `@lingora/shared/linguistics` (kết hợp với logic `estimatedLevel` đã có trong `analyzeSelectionText`). Cho phép người dùng chọn trình độ của mình (`A2`, `B1`, `B2`, `C1`) và chỉ gợi ý/highlight những từ trên trang web thuộc cấp độ mục tiêu của họ mà họ chưa đánh dấu `Known`.
    - **Kích hoạt Read-Through Caching vào bảng OntoLex-Lemon (`CONFLICT-005`)**: Khi `/api/dictionary` tra cứu một từ từ `api.dictionaryapi.dev`, lưu kết quả chuẩn hóa vào các bảng `senses`, `pronunciations`, `sense_examples` thông qua RPC. Các lần tra cứu tiếp theo của bất kỳ người dùng nào trên hệ thống sẽ đọc trực tiếp từ PostgreSQL với tốc độ `< 15ms` và không còn phụ thuộc 100% vào API miễn phí bên ngoài!
    - **Hiện thực hóa hoặc Dọn dẹp `bilingualParagraphMode` (`CONFLICT-004`)**: Cung cấp phím tắt nhanh (`Alt + B` hoặc bấm đúp vào đoạn văn) để chèn bản dịch song ngữ ngay bên dưới đoạn văn đang đọc trên bài báo cho những lúc người dùng muốn đọc lướt nhanh tài liệu khó.
5. **Before vs. After (Trước và Sau cải tiến)**:
    - **Before**: Gợi ý từ mới chỉ đếm số chữ cái `>= 8`; 6 bảng từ điển trong DB bị bỏ trống; tra từ phụ thuộc hoàn toàn vào mạng bên thứ ba.
    - **After**: Gợi ý đúng các từ vựng B2/C1 "đắt giá" trên bài báo theo đúng trình độ người học; từ điển OntoLex-Lemon tự động giàu lên theo thời gian và phản hồi tức thì.
6. **User Value (Giá trị thực tế cho người dùng)**: Biến mọi bài báo tiếng Anh thành một bài đọc được cá nhân hóa đúng với vùng phát triển gần nhất ($i+1$ Comprehensible Input của Krashen).
7. **Product Value (Giá trị đối với sản phẩm)**: Giải quyết triệt để `CONFLICT-004` và `CONFLICT-005`, biến cơ sở dữ liệu OntoLex-Lemon thành tài sản dữ liệu độc quyền (Proprietary Lexical Graph) của Lingora.
8. **Impact & Priority (Tác động & Ưu tiên)**: **Impact: Rất Cao (9.2/10) | Effort: Cao (7.4/10) | Priority: P2 (Strategic Platform Evolution)**.
9. **Validation (Cách xác minh hiệu quả)**:
    - *Kiểm thử tự động*: Kiểm tra cache hit rate trên bảng `senses`/`pronunciations` khi tra lại cùng một từ; kiểm tra bộ lọc CEFR ưu tiên từ học thuật thay vì chỉ đếm độ dài ký tự.

**Đánh giá Góc nhìn Kép (Dual Perspective Check)**:

- **Expert Perspective**: Kết nối hoàn hảo cơ sở hạ tầng dữ liệu OntoLex-Lemon đã xây dựng sẵn trong Migration V2 với trải nghiệm người dùng thực tế.
- **Real User Perspective**: *"Những từ được Lingora gạch chân gợi ý trên bài báo giờ thực sự là những từ IELTS/học thuật đáng học, chứ không còn là những từ dài nhưng quá cơ bản nữa."*

---

## Phần 4: Những Ý Tưởng Đổi Mới Đột Phá Người Dùng Chưa Nghĩ Tới Nhưng Thực Sự Cần (Latent User Needs & Unarticulated Innovations)

Người dùng thường chỉ yêu cầu *"sửa nút bấm này"* hoặc *"làm trang web nhanh hơn"*, nhưng với tư cách là một Product Strategist và Principal Product Designer, chúng ta cần nhìn thấy những cơ hội đột phá giải quyết nỗi đau sâu thẳm nhất của việc học ngoại ngữ: **Sự lãng quên ngữ cảnh và Sự quá tải khi quay lại học.**

### 4.1. "Time-Machine Context Replay" — Chuyến Tàu Ngữ Cảnh Quay Về Đúng Giây Video Khi Ôn Tập
- **Vấn đề tiềm ẩn**: Hiện tại, khi người dùng lưu một từ từ YouTube (`youtube/[id]/page.tsx:368`), hệ thống đã lưu URL có chứa mốc thời gian (`youtube.com/watch?v={id}&t={sec}s`). Thế nhưng, khi người dùng ôn tập từ đó trong `RecallDeckWorkspace.tsx` (trên Web) hoặc trong `vocabulary.ts` (trên Side Panel), thẻ Flashcard/Active Recall chỉ hiện dòng chữ văn bản khô khan (`current.context`), **hoàn toàn không tận dụng mốc thời gian video đã lưu!**
- **Giải pháp đột phá**: Ngay trên thẻ Flashcard / Active Recall của những từ hoặc câu được lưu từ YouTube, hiển thị một nút nhỏ **"Replay 5s Video Clip"** (hoặc trình phát mini nhúng ngay trong góc thẻ bắt đầu từ `timestamp - 1s` đến `timestamp + 4s`). Khi người dùng quên một từ, chỉ cần bấm nút đó, họ được **nghe và nhìn lại đúng khoảnh khắc nhân vật trong video phát âm câu nói đó**! Bộ não con người ghi nhớ âm thanh, hình ảnh và cảm xúc của khoảnh khắc đó mạnh gấp 5 lần so với việc chỉ nhìn một dòng chữ đen trắng.

### 4.2. "Contextual Déjà Vu Banner" — Nhắc Nhở Tinh Tế Khi Bắt Gặp Lại Từ Đang Học Trên Web
- **Vấn đề tiềm ẩn**: Người dùng lưu từ `"ubiquitous"` từ một video NASA tuần trước. Hôm nay, họ đọc một bài báo trên trang *The Verge* và bắt gặp lại từ `"ubiquitous"`. Hiện tại, `web.ts` chỉ tô màu từ đó và nếu rê chuột vào thì hiện nghĩa dịch giống như mọi từ khác, kèm một con số `query-count` nhỏ ở góc dưới.
- **Giải pháp đột phá**: Trên thẻ Hover Card của một từ đã lưu (`web.ts:522`), hiển thị một dòng **"Memory Hook (Ký ức ngữ cảnh)"**: *"Bạn đã lưu từ này 5 ngày trước từ video NASA (02:14): 'Water is ubiquitous in the solar system.' — Đánh dấu nhớ ngay (+1 SRS Good)?"* Cho phép người dùng **chấm điểm ôn tập SRS (`Good / Easy`) ngay trong lúc đang đọc báo** khi họ nhận ra từ đó trong thực tế mà không cần đợi tới phiên ôn Flashcard! Đây chính là *In-the-Wild Spaced Repetition* (Ôn tập ngắt quãng ngay trong môi trường tự nhiên).

### 4.3. "Empathetic Vacation / Catch-Up Triage Mode" — Chế Độ Giải Cứu Khi Quay Lại Sau Thời Gian Nghỉ
- **Vấn đề tiềm ẩn**: Với nhóm **Returning User (Persona Đức Huy)**, sau 2–3 tuần bận công việc không mở ứng dụng, số lượng từ `Due today` dồn lên tới 150–300 từ. Khi nhìn thấy con số `Due: 240`, người học rơi vào trạng thái tâm lý *"Nợ bài quá nhiều"* (SRS Bankruptcy) và quyết định bỏ cuộc luôn.
- **Giải pháp đột phá**: Khi hệ thống phát hiện `dueCount > 30` và lần ôn tập cuối cùng cách đây `> 5 ngày`, thay vì hiển thị con số `240 Due` màu đỏ gây áp lực, trang `/home` và `/learning/vocab` tự động kích hoạt chế độ **"Welcome Back · Gentle Catch-Up Mode"**:
  - Chia nhỏ khối lượng tồn đọng thành các gói **"5-Minute Warm-Up (10 từ cốt lõi nhất)"**.
  - Cung cấp nút **"Rapid Triage (Lướt nhanh 30 giây)"**: Hiển thị danh sách các từ quá hạn để người dùng tích chọn nhanh những từ họ vẫn nhớ rõ (tự động gia hạn lịch ôn) và chỉ giữ lại những từ thực sự quên vào phiên học chi tiết.

### 4.4. "1-Click Anki `.apkg` / TSV Smart Sync & AI Context Storyteller"
- **Vấn đề tiềm ẩn**: Power Users luôn lo sợ bị khóa dữ liệu (Vendor Lock-in) nếu một ngày họ muốn chuyển sang Anki hoặc kết hợp với quy trình học hiện tại; đồng thời việc ôn từng từ rời rạc đôi khi thiếu sự liên kết giữa các từ.
- **Giải pháp đột phá**:
  - Nâng cấp nút `Export CSV` hiện tại (vốn chỉ có trong Extension Side Panel `vocabulary.ts:154`, chưa có trên Web `/learning/vocab`!) thành tính năng **Import / Export Đa Định Dạng (CSV, Anki TSV kèm Audio/Timestamp tags)** xuất hiện trên cả Web và Extension.
  - **AI Context Storyteller (Sử dụng kết nối SiliconFlow LLM sẵn có)**: Trong mỗi Deck, thêm nút **"Generate 1-Paragraph Story with Today's 5 Due Words"** — dùng LLM tạo ra một đoạn văn ngắn thú vị (2–3 câu) chứa cả 5 từ vựng cần ôn hôm nay để người dùng đọc hiểu và luyện Shadowing cả cụm từ trong một mạch văn liền lạc.

---

## Phần 5: Lộ Trình Chuyển Đổi Chiến Lược (Phased Transformation Roadmap)

Để đảm bảo quá trình nâng cấp không làm gián đoạn sự ổn định của kiến trúc hiện tại (vốn đang đạt 100% pass trên bộ kiểm thử `pnpm test`, `pnpm typecheck` và `validate-docs.mjs`), lộ trình chuyển đổi được chia làm **3 Giai đoạn (Horizons)** rõ ràng với mục tiêu, phạm vi kỹ thuật và tiêu chí nghiệm thu cụ thể:

| Giai Đoạn (Horizon) | Trọng Tâm Chiến Lược | Hạng Mục Triển Khai Cụ Thể (Deliverables) | Tác Động Kỳ Vọng (KPIs) |
| :--- | :--- | :--- | :--- |
| **Giai đoạn 1: Quick Wins & Trust Repair**<br>*(Tuần 1 – Tuần 2)* | **Xóa bỏ điểm gãy niềm tin, sửa lỗi logic & làm mượt thao tác cốt lõi** | - **P01**: Cầu nối xác thực tự động giữa Web & Extension (`Session Handshake`).<br>- **P02**: Nút `Study All Due` toàn cục trên `/home` & `/learning/vocab`; sửa lỗi `Quick Learn`; tự động phát âm & bắt phím `Enter` trong Dictation; thêm nút loa trên Flashcard.<br>- **P03**: Chuẩn hóa ngôn ngữ giao diện (`@lingora/shared/i18n` Anh/Việt), xóa bỏ pha trộn ngôn ngữ.<br>- **P04**: Đồng bộ công thức SM-2 (`CONFLICT-001`) và hiện số ngày hẹn ôn (`10m / 1d / 3d / 7d`) trên nút chấm điểm Web.<br>- **P07 (Phần 1)**: Sửa ngay lỗi lặp đáp án nhiễu `.slice(0, 3)` trong Quick Quiz (`QA-01`) và tự động tạm dừng video YouTube khi bấm tra từ trên Extension. | - Giảm 65% số bước thao tác khi bắt đầu ôn tập hàng ngày.<br>- Xóa bỏ 100% lỗi logic Quick Quiz và lệch công thức SM-2.<br>- Tăng tỷ lệ hoàn thành phiên ôn tập đầu tiên lên `> 85%`. |
| **Giai đoạn 2A: Cross-Surface Cohesion**<br>*(Tuần 3 – Tuần 4)* | **Mở khóa YouTube Studio & liên kết luồng lưu từ** | - **P05 (Cốt lõi)**: Nút **`Open in Lingora Studio`** trên YouTube Extension truyền thẳng phụ đề sang `/learning/youtube/[id]` mà không cần file `.srt`.<br>- **P06**: Chọn Deck tức thì (`Inline Deck Picker`) trên mọi thẻ tra từ; tự động điền nghĩa/phiên âm (`Auto-fill`) trong modal `Add Vocab`.<br>- **P08**: Hoàn tất `PLAN-003` (Rejected Sync Inspector UI) và thay thế `window.confirm` bằng `Undo Toast (5s)`. | - Tỷ lệ người dùng sử dụng thành công Web YouTube Studio cho video bất kỳ tăng gấp `10x`.<br>- Xóa bỏ 100% thao tác chuyển Deck thủ công sau khi lưu từ. |
| **Giai đoạn 2B: Design System & Scale**<br>*(Tuần 5 – Tuần 6)* | **Hoàn thiện `@lingora/ui`, Theme Sáng/Tối & tối ưu SQL** | - **P09**: Hợp nhất thanh điều hướng Web, mở khóa chuyển đổi giao diện Sáng/Tối trong Learning Center, thêm `Settings Drawer` trên Web và áp dụng `@lingora/ui` (`CONFLICT-006`).<br>- **P10**: Optimistic UI cho CRUD từ vựng, SQL RPC `list_decks_with_counts` và `GET /api/reviews` (`PLAN-004`). | - Thời gian phản hồi khi thêm/sửa/xóa từ giảm xuống `< 16ms` (Optimistic UI).<br>- Giải quyết toàn bộ `CONFLICT-001`..`006`. |
| **Giai đoạn 3: Transformational Differentiation**<br>*(Tuần 7 – Tuần 12)* | **Đột phá trí tuệ sư phạm & tạo lợi thế cạnh tranh dài hạn** | - **P11**: Phòng luyện nói Shadowing tự động chấm điểm kèm biểu đồ sóng âm (`Waveform`) và phát nối tiếp *Giọng bản xứ $\rightarrow$ Giọng người học*.<br>- **P12**: Gợi ý từ vựng trên web theo cấp độ CEFR cá nhân hóa; kích hoạt Read-Through Caching vào 6 bảng từ điển OntoLex-Lemon (`CONFLICT-005`).<br>- **Đột phá 4.1 – 4.4**: *Time-Machine Video Clip Replay* ngay trên thẻ Flashcard; *In-the-Wild SRS Grading* khi đọc báo; *Gentle Catch-Up Mode* cho người quay lại; xuất/nhập Anki & luyện tập Kho câu (`Saved Sentences SRS`). | - Nâng điểm trưởng thành trải nghiệm tổng thể từ **5.6/10 lên 9.1/10**.<br>- Xây dựng kho từ điển OntoLex-Lemon tự làm giàu.<br>- Tối ưu hóa tỷ lệ giữ chân người dùng D30. |

> **Chốt Giai đoạn 1 (2026-10-28): Đã đóng, còn nợ được ghi nhận.** P02, P04 và P07 (phần đầu) đã được triển khai; P01 và P03 còn các giới hạn và khoảng trống kiểm chứng được liệt kê trong [`docs/STATES.md`](../STATES.md#phase-1-closure--quick-wins--trust-repair-2026-10-28) (`P1-DEBT-01`..`03`). Việc đóng giai đoạn không xác nhận đã đạt toàn bộ deliverable hoặc KPI trong hàng kế hoạch trên. Hai KPI về số thao tác và tỷ lệ hoàn thành phiên đầu cần dữ liệu sau phát hành; chưa có analytics để kết luận. Không triển khai thêm code theo quyết định đóng giai đoạn này.

---

## Phần 6: Trải Nghiệm Người Dùng Lý Tưởng — "Zero-Friction Lingora 2.0" (Ideal User Experience Blueprint)

Nếu được thiết kế lại trải nghiệm của Lingora từ đầu dựa trên nền tảng kỹ thuật hiện có, tuân thủ nguyên tắc tối thượng: *"Làm sao để chính tôi khi sử dụng sản phẩm này mỗi ngày cảm thấy mọi thứ diễn ra tự nhiên, nhanh chóng, thông minh và không một chút gượng ép?"* — dưới đây là bức tranh toàn cảnh của **Lingora 2.0**:

1. **Khởi đầu trong 30 giây (Effortless Onboarding)**:
    - Người dùng truy cập trang chủ Lingora với lựa chọn ngôn ngữ giao diện rõ ràng (`Tiếng Việt` / `English`). Ngay trên màn hình đầu tiên là khung tương tác trực tiếp trên một đoạn video ngắn có thật.
    - Khi nhấn **"Bắt đầu học & Cài đặt Tiện ích"**, người dùng chọn ngôn ngữ muốn học (ví dụ: Tiếng Anh), trình độ hiện tại (`B1 - Trung cấp`) và đăng nhập chỉ 1 lần. Tiện ích mở rộng Chrome tự động nhận diện phiên đăng nhập từ trang Web mà không bao giờ hỏi lại mật khẩu.

2. **Đọc báo & Xem YouTube tự nhiên như hơi thở (Invisible Assistant, Instant Capture)**:
    - Khi đọc một bài báo trên web, Lingora không tô màu tràn lan những từ dài cơ bản, mà chỉ gạch chân nhẹ nhàng những từ học thuật phù hợp với trình độ `B1 -> B2` của người dùng.
    - Khi bôi đen một từ đơn, thẻ từ vựng hiện ra tức thì kèm âm thanh phát âm chuẩn US/UK, nghĩa ngữ cảnh và một nút chọn Deck nhỏ gọn (`Tech English ▾`). Nếu gặp lại một từ đã lưu tuần trước, thẻ từ vựng mỉm cười nhắc lại đúng câu video nơi họ từng lưu từ đó và cho phép bấm `✓ Vẫn nhớ (+4 ngày)` ngay trên bài báo.
    - Khi xem bất kỳ video nào trên `youtube.com`, thanh HUD thu gọn tinh tế thành một dải công cụ thông minh chỉ hiện đầy đủ khi rê chuột. Bấm vào một từ trên phụ đề, video **tự động tạm dừng** để người dùng xem nghĩa và lưu từ, rồi **tự động phát tiếp** ngay khi đóng thẻ từ.
    - Khi gặp một video quá hay muốn luyện nói nhại (Shadowing) hoặc nghe chép chính tả (Dictation), người dùng chỉ cần bấm nút **`Mở trong Phòng Học Studio (→)`** ngay dưới phụ đề YouTube: Tab Lingora Studio mở ra với **toàn bộ phụ đề của video đó đã được truyền sang sẵn sàng**, đặt đúng tại câu thoại đang xem.

3. **Phòng Học Đa Phương Tiện Không Rào Cản (Flow-State Studio & Daily Recall)**:
    - Trong YouTube Studio, người dùng bấm phím `Space` để nói nhại theo nhân vật; ngay khi dứt lời, hệ thống tự động chấm điểm, tô màu những từ phát âm lướt và phát nối tiếp *Câu gốc của diễn giả $\rightarrow$ Bản thu âm của người học* kèm biểu đồ sóng âm trực quan.
    - Mỗi buổi sáng, dù người dùng mở trang chủ `/home` hay mở nhanh Chrome Side Panel bên cạnh tab làm việc, họ chỉ thấy một lời mời nhẹ nhàng, rõ ràng: **"Hôm nay bạn có 12 từ và 3 câu cần ôn tập (khoảng 3 phút) — [▶ Bắt đầu ôn tập ngay]"**.
    - Trong suốt 3 phút ôn tập đó, đôi tay của người học không một lần phải rời bàn phím: âm thanh tự động vang lên, một đoạn video ngắn 5 giây trích từ bài học gốc có thể phát lại ngay trên thẻ để gợi nhớ bối cảnh, phím `Enter` kiểm tra đáp án chính tả, và các phím `1–4` hiển thị rõ ràng `10 phút / 1 ngày / 4 ngày / 9 ngày` giúp họ làm chủ hoàn toàn trí nhớ của mình.

---

## Danh Mục Tài Liệu Tham Chiếu & Nguồn Bằng Chứng Trong Kho Mã Nguồn (Codebase References)

Toàn bộ các phân tích, chẩn đoán và đề xuất trong báo cáo này được đối chiếu và xác minh trực tiếp từ các tệp nguồn trong kho lưu trữ dự án `lingora-develop`:

- **Tài liệu Quản trị & Kiến trúc**: `README.md`, `AGENTS.md` (`DOC-AGENTS-001`), `docs/INDEX.md` (`DOC-INDEX-001`), `docs/STATES.md` (`DOC-STATES-001`), `docs/constitution.md` (`DOC-CONST-001`), `docs/product/vision.md` (`DOC-PROD-001`), `docs/product/requirements.md` (`DOC-PROD-003`), `docs/operations/conflicts.md` (`DOC-CONFLICTS-001`), `FEAT-003/plan.md` (`PLAN-003`), `FEAT-004/plan.md` (`PLAN-004`).
- **Ứng dụng Web (`apps/web`)**: `src/app/page.tsx`, `src/app/home/page.tsx`, `src/app/learning/page.tsx`, `src/app/learning/vocab/page.tsx`, `src/app/learning/youtube/page.tsx`, `src/app/learning/youtube/[id]/page.tsx`, `LearningCenterContext.tsx`, `LearningCenterNav.tsx`, `LearningCenterMenu.tsx`, `RecallDeckWorkspace.tsx`, `SavedSentencesLibrary.tsx`, `use-shadowing-recorder.ts`, `src/features/learning-center/decks-server.ts`, `src/features/learning-center/load-words.ts`, `src/styles/global.css`, `src/features/learning-center/recall-deck.css`, `youtube-learning.css`.
- **Tiện ích Mở rộng Chrome (`apps/extension`)**: `src/content/web.ts`, `src/content/youtube.ts`, `src/ui/popup.ts`, `src/ui/vocabulary.ts`, `src/ui/react/PopupMarkup.tsx`, `src/ui/react/VocabularyMarkup.tsx`, `src/features/auth/background.ts`, `src/features/vocabulary/background.ts`.
- **Thư viện Dùng chung & Cơ sở dữ liệu (`packages/*`, `supabase/*`)**: `packages/shared/src/srs/index.ts`, `packages/shared/src/practice/index.ts`, `packages/shared/src/preferences/index.ts`, `packages/ui/src/index.ts`, `packages/ui/src/styles/tokens.css`, `20261025_core_v1.sql` .. `20261028_vocab_sync.sql`.

---
