# Hướng dẫn Migration: Hợp nhất `@lingora/design-tokens` vào `@lingora/ui`

Tài liệu này hướng dẫn chi tiết từng bước chuyển đổi từ cấu trúc tách rời (`packages/design-tokens/` + `packages/ui/`) sang package duy nhất **`@lingora/ui`** (`packages/ui/`) mà không làm gián đoạn bất kỳ chức năng hiện có nào của `apps/web` và `apps/extension`.

**Trạng thái:** Đây là hướng dẫn dự kiến cho giai đoạn tích hợp sau. Hiện package chỉ được thêm và kiểm chứng độc lập; các bước bên dưới chưa được áp dụng cho ứng dụng.

---

## 1. Tóm tắt thay đổi (Breaking & Non-Breaking Changes)

| Hạng mục | Trước đây | Sau khi hợp nhất (`@lingora/ui`) | Mức độ tương thích |
| :--- | :--- | :--- | :--- |
| **Tên package** | `@lingora/design-tokens` | `@lingora/ui` | Cần đổi tên dependency trong `package.json` |
| **Import CSS Tokens** | `import "@lingora/design-tokens/tokens.css";` | `import "@lingora/ui/tokens.css";` hoặc `import "@lingora/ui/styles.css";` | **100% tương thích ngược** mọi tên biến CSS (`--primitive-*`, `--color-*`, `--space-*`, v.v.) |
| **Import Brand SVG** | Copy thủ công ở `apps/web/public/brand/` và `apps/extension/public/brand/` | `@lingora/ui` (`<Logo />` component) hoặc `@lingora/ui/assets/*` | Không ảnh hưởng `favicon`/`manifest` hiện có |
| **UI Components** | Viết rải rác trong `apps/web/src/components/` & `apps/extension/src/components/` | Import trực tiếp từ `@lingora/ui` (`Button`, `Input`, `Dialog`, `Tabs`, `Card`, v.v.) | Có thể nâng cấp dần từng màn hình (Incremental adoption) |

---

## 2. Các bước cập nhật trong Monorepo

### Bước 1: Cập nhật `package.json` tại `apps/web` và `apps/extension`

Trong `apps/web/package.json` và `apps/extension/package.json`, thay thế `@lingora/design-tokens` bằng `@lingora/ui`:

```diff
  "dependencies": {
-   "@lingora/design-tokens": "workspace:*",
+   "@lingora/ui": "workspace:*",
    "@lingora/shared": "workspace:*"
  }
```

### Bước 2: Cập nhật `tsconfig.base.json` (Nếu dùng path alias)

Thêm path mapping cho `@lingora/ui` trong `tsconfig.base.json` ở thư mục gốc:

```json
{
  "compilerOptions": {
    "paths": {
      "@lingora/shared": ["packages/shared/src/index.ts"],
      "@lingora/shared/*": ["packages/shared/src/*"],
      "@lingora/ui": ["packages/ui/src/index.ts"],
      "@lingora/ui/*": ["packages/ui/src/*"]
    }
  }
}
```

### Bước 3: Cập nhật lệnh Import CSS tại 4 file Entrypoints

Thay thế `import "@lingora/design-tokens/tokens.css";` bằng `import "@lingora/ui/styles.css";` (hoặc `import "@lingora/ui/tokens.css";` nếu chỉ cần biến CSS):

1. **`apps/web/src/app/layout.tsx`** (Dòng 2):
   ```diff
   - import "@lingora/design-tokens/tokens.css";
   + import "@lingora/ui/styles.css";
   ```
2. **`apps/extension/entrypoints/popup/main.tsx`** (Dòng 3):
   ```diff
   - import "@lingora/design-tokens/tokens.css";
   + import "@lingora/ui/styles.css";
   ```
3. **`apps/extension/entrypoints/vocabulary.sidepanel/main.tsx`** (Dòng 3):
   ```diff
   - import "@lingora/design-tokens/tokens.css";
   + import "@lingora/ui/styles.css";
   ```
4. **`apps/extension/entrypoints/web.content.ts`** (Dòng 1):
   ```diff
   - import "@lingora/design-tokens/tokens.css";
   + import "@lingora/ui/styles.css";
   ```

### Bước 4: Cập nhật kiểm thử kiến trúc (`apps/extension/tests/src-architecture.test.cjs`)

Nếu bài test kiểm tra chuỗi `@lingora/design-tokens/tokens.css`, cập nhật sang `@lingora/ui`:

```diff
- assert.match(webLayout, /@lingora\/(design-tokens\/tokens\.css|ui\/(tokens|styles)\.css)/);
+ assert.match(webLayout, /@lingora\/ui\/(tokens|styles)\.css/);
```

### Bước 5: Xóa thư mục `packages/design-tokens/` cũ và chạy lại `pnpm install`

```bash
rm -rf packages/design-tokens
pnpm install
pnpm test
```

---

## 3. Bảng ánh xạ thay thế Component nội bộ sang `@lingora/ui`

Khi refactor dần các màn hình trong `apps/web` và `apps/extension`:

| Thành phần cũ trong App / Extension | Component chuẩn từ `@lingora/ui` |
| :--- | :--- |
| `<img src="/brand/lingora-logo-horizontal.svg" />` | `<Logo variant="horizontal" size="md" theme="auto" />` |
| `<img src="/brand/lingora-app-icon.svg" />` | `<Logo variant="icon" size="sm" />` |
| `apps/web/src/components/ui/Spinner.tsx` | `import { Spinner } from "@lingora/ui";` |
| Custom `.btn`, `.btn-primary`, `.btn-ghost` | `<Button variant="primary" \| "secondary" \| "ghost" \| "danger">` |
| Custom `.modal-backdrop`, `.dialog` | `<Dialog open={...} onOpenChange={...} title="..." />` |
| Custom `.toast`, `.alert-banner` | `<ToastProvider>` + `useToast()` / `<Alert variant="..." />` |
| Custom `.tabs`, `.tab-btn` | `<Tabs><TabsList><TabsTrigger /><TabsContent /></Tabs>` |
