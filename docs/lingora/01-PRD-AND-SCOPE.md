# 01 — PRD & Scope

## 1. Product statement

**Sản phẩm mục tiêu `[DESIGN]`:** Nền tảng học ngoại ngữ theo ngữ cảnh giúp người học biến video, podcast, website, tài liệu và hội thoại thành bài học tương tác ngay tại điểm tiêu thụ nội dung; đồng bộ kiến thức giữa extension, mobile, web và desktop.

### JTBD
- Khi xem video ngoại ngữ, tôi muốn thấy phụ đề gốc + bản dịch, tra nhanh từ ngay lúc nghe, tua lại một câu và tự luyện nói để hiểu nội dung mà không rời video.
- Khi đọc website/tài liệu, tôi muốn dịch một từ/câu/đoạn hay toàn trang nhưng vẫn giữ nội dung gốc để học cách dùng thực tế.
- Khi gặp từ/câu hay, tôi muốn lưu cùng ngữ cảnh và xem lại trên điện thoại, máy tính.
- Khi chuẩn bị hội thoại, tôi muốn luyện nói qua ngữ cảnh, có gợi ý và phản hồi dễ hiểu.

## 2. Đối tượng & mục tiêu

| Persona | Tình huống | Kết quả |
|---|---|---|
| Người học tự do | YouTube/podcast tin tức, giáo dục, giải trí | Hiểu + lưu + luyện 1 câu ngay trong lần xem |
| Người luyện thi | Nghe, phát âm, cấu trúc ngữ pháp | Tăng lượt luyện có feedback hữu ích |
| Người đọc chuyên môn | Trang kỹ thuật, PDF, sách | So sánh nguyên bản và bản dịch dễ dàng |
| Người dùng đa thiết bị | Laptop, điện thoại, desktop apps | Lịch sử & tiến độ nhất quán |

**North-star đề xuất:** số `contextual_learning_actions_per_week`: lượt thao tác có nghĩa (lưu + ôn/luyện) gắn với một nguồn nội dung, không chỉ tổng lượng bản dịch. **Guardrails:** độ trễ dịch, tỷ lệ subtitle sync, tỷ lệ sửa kết quả AI, chi phí/token, tỷ lệ đánh giá sai.

## 3. Bản đồ module công khai

| Module | Quan sát | Phạm vi đề xuất |
|---|---|---|
| Video subtitles `[OBS]` | YouTube, Netflix, Disney+, HBO, TED, Udemy, Coursera; Vimeo được thêm 09/2026 | Adapter site-specific, theater/read/practice, track control |
| Video AI `[OBS]` | AI transcript (YouTube), smart segmentation, summary, grammar, word-level highlight | Async transcription pipeline, cache, progress |
| Web translate `[OBS]` | Selection/word/sentence/full page, compare paragraphs, custom engines, saved word highlights | Safe DOM translation pipeline |
| Learning Center `[OBS]` | Wordbook, sentence book, watch later, flashcards, YouTube/podcast subscription, AI Talk | Cross-device synced study platform |
| Mobile `[OBS]` | iOS & Android, YouTube/podcast learning, subtitle, summary, shadowing, subscriptions | Mobile app with entitlement-aware views |
| PDF/Reader `[OBS]` | OCR PDF → Markdown, bilingual compare, Q&A; Reader 1.0 for books | Library/import/reading engine |
| ứng dụng desktop tham khảo `[OBS]` | macOS/Windows translate in inputs, selection lookup, screenshot OCR, dictation | Consent-driven native hotkey tool |
| Subscription `[OBS]` | Free, Premium, advanced AI, BYOK; limits depend on plan | Server-side entitlement/quota ledger |

## 4. Vai trò & quyền

- `guest`: thử tính năng không cần đồng bộ nếu nền tảng cho phép; không có cloud save.
- `free_user`: tính năng baseline, giới hạn word/sentence saved; lưu dữ liệu account.
- `premium_user`: features và quotas do entitlement service trả về.
- `support_admin`: chỉ metadata hỗ trợ khi có ticket/ủy quyền; không xem raw private content mặc định.

`[OBS]` Tài liệu nêu giới hạn free 100 từ, 50 câu; Premium không giới hạn; Premium AI caption, PDF, AITalk, advanced engines. `[VERIFY]` Quota thay đổi theo thời điểm, pricing page bị bất nhất. `[DESIGN]` Entitlement là capability flags/quotas, tránh hardcode.

## 5. Functional requirement cấp cao

- **PRD-01** Nhận diện nguồn học và kích hoạt ngữ cảnh phù hợp.
- **PRD-02** Giao diện phụ đề nguồn/đích có tùy chỉnh, timing đủ chính xác khi phát/tua.
- **PRD-03** Người dùng tra nghĩa trong **ngữ cảnh** và có thể lưu không gián đoạn.
- **PRD-04** Từ/câu được lưu phải trỏ về URL + timestamp/paragraph + ngôn ngữ.
- **PRD-05** Chạy practice từ một đơn vị học có chấm điểm/gợi ý khi phù hợp.
- **PRD-06** Đồng bộ collection, progress, setting; chịu được offline và conflict.
- **PRD-07** Mọi thao tác AI được tính quota, hiển thị tiến trình, retry/idempotency.
- **PRD-08** Người dùng được kiểm soát ngôn ngữ gốc/đích, engine, quyền truy cập nội dung và dữ liệu.
- **PRD-09** Gating tính năng rõ ràng, không mất nội dung học khi hết hạn gói.
- **PRD-10** Có degradation path trên site/browser không hỗ trợ.

## 6. Core journeys

1. **Video → knowledge:** mở video → bật song ngữ → xem 3 phút → hover từ → tra → lưu + context → replay câu → mở flashcard ngày sau.
2. **Website → context:** chọn câu → dịch/grammar → lưu câu → xem cùng ngữ cảnh trong Learning Center.
3. **Podcast → shadowing:** tìm podcast → nghe segment → nhấn luyện → ghi âm → feedback → next sentence.
4. **PDF → bilingual:** import PDF hợp lệ → extract OCR → dịch chunk → xem song song → tra từ/câu.
5. **Desktop → translation:** chọn text trong ứng dụng khác → hotkey → panel nổi → chọn kết quả → chỉ khi người dùng xác nhận mới ghi lại text vào ứng dụng gốc.

## 7. Out of scope & rủi ro

- Không yêu cầu tái sử dụng giao diện/logo, assets, nội dung video hay trademark sản phẩm tham khảo.
- Không cam kết hỗ trợ mọi nền tảng DRM/streaming. Không xây cơ chế né giới hạn/nội dung bảo vệ.
- Không kết luận công nghệ backend thật của sản phẩm tham khảo từ bề mặt sản phẩm.
- Không biến phản hồi pronunciation thành chẩn đoán khả năng ngôn ngữ; đó chỉ là feedback thực hành.

## 8. Ưu tiên

`P0` YouTube bilingual captions, smart segmentation, selection translate, word/sentence save, account sync, basic collection/practice, mobile discovery/playback (nếu mobile-first).  
`P1` AI ASR/summary, advanced practice, reading/theater, podcast, web full-page translation, monetization.  
`P2` PDF/Reader, AI Talk, Air, broad video adapters, compare engines, advanced OCR and spaced repetition.

## 9. Chỉ số kiểm nghiệm `[DESIGN]`

- Activation: ≥60% users kích hoạt subtitle hoặc translation trong session đầu.
- Learning conversion: ≥25% users được kích hoạt lưu ≥1 từ/câu trong 7 ngày.
- Median subtitle switch latency (cached) ≤300 ms UI update.
- Cả offline/cross-device reconnect: không mất thay đổi đã commit cục bộ.
- Ghi instrumentation tuân thủ privacy: event counts/pseudonymous, **không** log raw video/page text.

**Nguồn:** website, changelog 7.9.5/7.8.6, pricing, extension listing, manual; chi tiết `16`.
