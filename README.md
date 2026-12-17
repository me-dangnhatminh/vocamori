# <img src="packages/ui/src/assets/vocamori-logo-horizontal.svg" width="254" alt="VocaMori" />

VocaMori gồm ứng dụng web và tiện ích Chrome giúp bạn xem YouTube với phụ đề song ngữ, tra từ và ôn lại từ mới trong câu gốc.

![Phụ đề Anh–Việt với từ “subtle” được tô sáng và dịch là “tinh tế”](docs/assets/bilingual-captions.png)

## Chạy tại máy

Dùng phiên bản Bun ghi trong [`package.json`](package.json) và khởi động Docker.

```sh
bun install --frozen-lockfile
bun run supabase:start
bun run dev
```

Mở [bản thử trên localhost:3000](http://localhost:3000/#preview) và bấm **subtle** trong phụ đề để lưu từ vào trình duyệt.

## Thử tiện ích Chrome

1. Mở terminal thứ hai và chạy `bun run build:ext`.
2. Vào `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** rồi mở thư mục `apps/ext/.output/chrome-mv3/`.
3. Mở một trang web và chọn một cụm từ để thử dịch.

---

[Tài liệu](docs/README.md) · [Vận hành và triển khai](docs/operations/runbook.md) · [Hướng dẫn cho AI](AGENTS.md)
