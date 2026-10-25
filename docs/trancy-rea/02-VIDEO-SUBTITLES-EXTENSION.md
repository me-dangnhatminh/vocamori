# 02 — Video & Bilingual Subtitles — Browser Extension

**Phạm vi `[OBS]`:** YouTube, Netflix và nhiều nền tảng hỗ trợ; theater/read/practice; phụ đề gốc+dich; AI transcription, segmentation, export, lookup; cuối 2026 hỗ trợ Vimeo. **Kiến trúc adapter dưới đây là `[DESIGN]`.**

## 1. Entrypoint / lifecycle

- **VID-001** Trên URL của provider đã bật quyền, inject 1 content-script orchestrator và adapter tương ứng; kiểm tra video node, track state và permission.
- **VID-002** Giao diện activation ở player toolbar và shortcut `Cmd/Ctrl+E` khi được hỗ trợ. Không che nút player gốc. Không tự bật nếu setting disabled.
- **VID-003** SPA navigation phải hủy observers/listeners cũ, phân biệt `videoId` mới, reset timing state, phục hồi preferences.
- **VID-004** Khi host thay player DOM, không tạo nhiều toolbar; attach lại bằng bounded mutation observers.
- **VID-005** Khi nguồn phụ đề không được phép truy cập, hiển thị `NO_ACCESSIBLE_CAPTION`, hướng dẫn dùng track có sẵn hoặc AI transcript khi người dùng sở hữu/được quyền xử lý nội dung.

## 2. Adapter contract `[DESIGN]`

```ts
interface VideoAdapter {
  provider: string;
  supports(): boolean;
  getMedia(): HTMLMediaElement | null;
  getVideoIdentity(): { provider: string; mediaId: string; url: string } | null;
  getAvailableCaptionTracks(): Promise<CaptionTrackMeta[]>;
  readPermittedCues(track: CaptionTrackMeta): Promise<CaptionCue[]>;
  seekTo(seconds: number): Promise<void>;
  setPlaybackRate(rate: number): Promise<void>;
  getPlaybackState(): { time: number; duration?: number; paused: boolean };
  mountControlUi(slot: HTMLElement): () => void;
  teardown(): void;
}
```

**Ràng buộc:** track public/được phép, caption API hợp lệ, không lấy luồng mã hóa hay khai thác DRM. Với unsupported provider: `feature unavailable`, không fail âm thầm.

## 3. Caption canonical model

`Cue { id, startMs, endMs, sourceText, lang, trackId, provenance: 'platform'|'uploaded'|'ai_transcribed', confidence?, wordTimings?, originalCueIds[] }`.

- **VID-010** Hệ thống chuẩn hóa timestamp ms, loại trừ duration âm/NaN, giữ raw cues để truy xuất nguồn.
- **VID-011** Segmenter `[DESIGN]`: gộp cụm ngắn theo dấu câu + silence/pause + giới hạn token/duration; không nối qua speaker boundary khi có dữ liệu.
- **VID-012** Dịch batch theo câu đã gộp, trả `translation` kèm `segmentId`; thứ tự và mapping bắt buộc.
- **VID-013** Player dùng clock nguồn (`timeupdate` + khi cần `requestAnimationFrame` trong tab active) để tìm caption active; không dùng timer rời clock.
- **VID-014** Prefetch gần playback head; cache key gồm `sourceHash/sourceLang/targetLang/engine/version` để ngăn sai bản dịch khi đổi cấu hình.
- **VID-015** Nếu nguồn và đích cùng ngôn ngữ, hiện một hàng và gợi ý chọn đích khác `[OBS v7.9.4]`.

## 4. Chế độ xem

### Basic / Dual subtitles
- **VID-020** overlay 1–2 dòng, original+translated (on/off), font size/family, width, contrast/position; responsive fullscreen.
- **VID-021** Highlight words đã lưu và word-by-word theo thời gian nếu có alignment `[OBS v7.9.0]`.
- **VID-022** Hover/nhấn vào từ hiện lightweight lookup; click mở detailed AI definition/context panel; click câu → seek hoặc mở action popover. Không chặn các phím của platform trừ phím đã đăng ký.

### Theater mode
- **VID-030** Player trọng tâm, dim các phần xung quanh, vẫn giữ controls/lookup/loop. Exit qua nút/`Esc`.
- **VID-031** Backdrop không ngăn accessibility hoặc làm mất trạng thái fullscreen gốc.

### Read mode
- **VID-040** Thu video sang panel phụ và mở transcript scrollable ở panel chính. Dòng active tự scroll nếu user không đang manual scroll.
- **VID-041** Click câu để seek; context menu `translate, explain grammar, listen, save, loop`; chỉnh font.
- **VID-042** Search trong transcript và filter saved-only `[DESIGN]`; persist scroll offset theo video/session.

### Practice mode
- **VID-050** Cho chọn shadowing, dictation, filling; tên chính xác cần verify (manual ghi `EDITOR TODO`).
- **VID-051** `READY → PROMPT → LISTEN/RECORD/TYPE → EVALUATE → FEEDBACK → NEXT`; có bỏ qua/try again.
- **VID-052** Filling: che token được chọn nhưng giữ dấu câu; kết quả phân biệt minor typo/major mismatch theo configurable tolerance.
- **VID-053** Shadowing: phát câu + mic user permission → ASR/assessment → feedback chỗ cần cải thiện; không phát âm thanh người dùng mặc định nơi công cộng.
- **VID-054** Dictation: nghe nhiều lần, submit văn bản, diff theo từ; tránh phạt punctuation theo mặc định.
- **VID-055** Accuracy/combo/progress theo session; không kết luận kỹ năng tổng thể từ 1 câu.

## 5. Điều khiển học theo câu

- **VID-060** previous/current/next; seek to startMs ± khoảng pad.
- **VID-061** loop câu: seek(start), play until endMs, restart nếu repeat enabled; auto-pause after current câu.
- **VID-062** thay đổi tốc độ chỉ ảnh hưởng media, giữ subtitle sync.
- **VID-063** mapping các phím `A` previous, `S` replay, `D` next, `Q` auto pause, `R` repeat theo changelog 7.9.4; chấp nhận user remap. Manual cũ dùng `J`, một số phím khác cần verify.
- **VID-064** Không bắt phím khi focus đang trong input, textarea, contenteditable, chat widget hoặc IME.

## 6. AI subtitle transcription

- **VID-070** Action `Transcribe with AI` cho nội dung mà nền tảng/giấy phép cho phép; gửi job `queued → processing → completed|failed` (không chặn playback).
- **VID-071** Progress hiển thị trạng thái chứ không tự bịa ETA; polling/backoff hoặc socket/SSE.
- **VID-072** Khi hoàn tất, có preview/switch track trước khi thay track hiện tại; hỗ trợ hoàn nguyên.
- **VID-073** Trả về transcript với timestamps, language detect, optional word timing + confidence; validate trước render.
- **VID-074** Job có idempotency key `userId+mediaId+sourceVersion+language` và quota check trước enqueue.

## 7. Export & collection

- **VID-080** Export PDF hoặc CSV; switches `includeTimestamps`, `savedWords`, `highlightedWords`, `savedOnly`; định dạng UTF-8 và escaped CSV.
- **VID-081** Nếu user export trước khi dịch xong, thông báo các câu chưa có bản dịch và cho retry/export original only.
- **VID-082** Save video to Watch Later, save word/sentence with source URL + timestamp and original/translated context; duplicate save → idempotent toast.
- **VID-083** AI video summary theo segment/chapter, có link jump-to-time `[DESIGN]`.

## 8. States & recovery

`UNSUPPORTED_SITE`, `PERMISSION_REQUIRED`, `TRACK_LOADING`, `READY`, `TRANSLATING`, `PARTIAL`, `PROVIDER_CHANGED`, `NO_CAPTIONS`, `ENGINE_RATE_LIMITED`, `ASR_PENDING`, `ASR_FAILED`, `DRM_RESTRICTED`.

Khi seek rapid liên tục: cancel stale translation/lookup UI by request generation; khi tab background: giảm sampling; khi video removed: cleanup. Accessibility: screen-reader labels, focus trap chỉ trong modal, caption size user-defined.

## 9. Acceptance chính

1. Cùng một video chuyển dual ↔ read ↔ theater giữ time ±250ms `[DESIGN target]`.
2. Chuyển EN→VI sang EN→JA không xuất hiện kết quả stale VI.
3. Lưu 1 từ trong video và mở Learning Center từ tab khác thấy từ kèm source/ts.
4. Chuyển video YouTube trong SPA không còn controls/mutation observers từ video trước.
5. Input focus + gõ `A/S/D/Q/R` không làm nhảy video.
6. Phát video không captions trên nguồn hạn chế: hiện lỗi và không tìm cách vượt bảo vệ nội dung.

**Nguồn:** manual theater/read/practice/export, changelog 7.9.4/7.9.0, pricing; see `16`.
