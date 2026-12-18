# `@vocamori/ui` — Unified Design System & Component Library

`@vocamori/ui` chứa Design Tokens, Brand Assets (Logo) và Core UI Components dùng chung trong VocaMori Monorepo. Web và extension import token CSS từ package này; component React sẵn sàng cho màn hình cần dùng.

---

## 1. Kiến trúc thư mục

```text
packages/ui/
├── package.json
├── tsconfig.json
├── README.md
├── src/
│   ├── index.ts                 # Barrel export toàn bộ Tokens, Hooks, Utils, Components
│   ├── assets/                  # Official SVG Brand Assets (Single Source of Truth)
│   │   ├── vocamori-app-icon.svg
│   │   ├── vocamori-logo-horizontal.svg
│   │   └── vocamori-logo-stacked-with-tagline.svg
│   ├── styles/
│   │   ├── tokens.css           # Primitive + Semantic Tokens (Light, Dark, Study Surface)
│   │   ├── components.css       # Component classes (.lg-*) sử dụng 100% CSS Variables
│   │   └── index.css            # Unified stylesheet (@import tokens.css + components.css)
│   ├── tokens/
│   │   └── index.ts             # Type-safe TS token references (cssVar, tokens, themes)
│   ├── lib/
│   │   ├── cn.ts                # Lightweight className joiner
│   │   └── compose-refs.ts      # Multiple React ref composer
│   ├── hooks/
│   │   ├── use-controllable-state.ts  # Controlled / Uncontrolled state pattern
│   │   ├── use-escape-key.ts          # Keyboard Escape listener
│   │   ├── use-outside-click.ts       # Click/pointer outside detector
│   │   ├── use-theme.ts               # Light / Dark / Study theme manager
│   │   └── index.ts
│   └── components/
│       ├── brand/
│       │   └── Logo.tsx         # <Logo /> (icon, horizontal, stacked + theme adaptation)
│       ├── layout/
│       │   └── index.tsx        # Box, Flex, Stack, Grid, Separator
│       ├── typography/
│       │   └── index.tsx        # Text, Heading, Label
│       ├── forms/
│       │   └── index.tsx        # Button, Input, Textarea, Checkbox, Radio, RadioGroup, Switch, Select
│       ├── display/
│       │   └── index.tsx        # Card (+ subcomponents), Badge, Avatar, Tooltip, Skeleton
│       ├── navigation/
│       │   └── index.tsx        # Tabs (+ subcomponents), DropdownMenu (+ subcomponents)
│       └── feedback/
│           ├── Spinner.tsx      # Spinner
│           └── index.tsx        # Alert, Dialog, Popover (+ subcomponents), ToastProvider, useToast
└── tests/
    └── ui.test.ts              # Automated verification suite (Tokens, A11y, SSR/Markup, Architecture)
```

---

## 2. Cài đặt & Import Styles

### 2.1. Khai báo trong `package.json` của ứng dụng (`apps/web` hoặc `apps/ext`)

```json
{
  "dependencies": {
    "@vocamori/ui": "workspace:*"
  }
}
```

### 2.2. Import Stylesheet ở Entrypoint gốc

- **Khuyến nghị (Đầy đủ Design Tokens + UI Component Styles):**
  ```tsx
  import "@vocamori/ui/styles.css";
  ```
- **Tương thích ngược (Chỉ nạp Design Tokens CSS variables):**
  ```tsx
  import "@vocamori/ui/tokens.css";
  ```

---

## 3. Sử dụng Design Tokens & Themes

### 3.1. Trong CSS / SCSS

Sử dụng trực tiếp các biến CSS ngữ nghĩa (Semantic CSS Custom Properties):

```css
.custom-panel {
  background: var(--color-bg-elevated);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border-default);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
  box-shadow: var(--shadow-soft);
  transition: background-color var(--motion-fast) var(--motion-ease);
}
```

### 3.2. Trong TypeScript / React Inline Styles

```tsx
import { tokens, useTheme } from "@vocamori/ui";

export function HeaderBar() {
  const { theme, toggleTheme } = useTheme();
  return (
    <header
      style={{
        padding: tokens.spacing[4],
        backgroundColor: tokens.colors.semantic.bgElevated,
        borderBottom: `1px solid ${tokens.colors.semantic.borderDefault}`,
      }}
    >
      <button onClick={toggleTheme}>Current theme: {theme}</button>
    </header>
  );
}
```

### 3.3. Chế độ giao diện (Themes)

- **Light Mode (Mặc định):** `:root` hoặc `[data-theme="light"]`
- **Dark Mode:** `[data-theme="dark"]`. Khi chưa chọn giao diện, Web, Popup và Side Panel theo chế độ sáng hoặc tối của thiết bị.
- **Study Surface (Bề mặt học từ vựng / Subtitle Dock):** `[data-surface="study"]` hoặc sử dụng biến `--color-study-*`.

---

## 4. Sử dụng Components

[Forest & Mint](src/styles/tokens.css) dùng xanh đậm trên nền sáng và xanh bạc hà trên nền tối. Nút chính dùng cặp `--color-action-primary` và `--color-action-on-primary`, trạng thái di chuột dùng `--color-action-primary-hover`, viền bàn phím dùng `--color-focus`. Giữ màu Karaoke, đánh dấu từ, kết quả bài tập và lịch ôn theo chức năng riêng.

### 4.1. Brand `<Logo />`

Biểu tượng VocaMori ghép hai trang sách màu kem với hai chiếc lá trên nền xanh rừng. [Hình lá và trang sách](src/assets/mark.ts) dùng chung cho [Logo](src/components/brand/Logo.tsx) và nút trên YouTube. Chỉ sửa ba tệp SVG tại [assets](src/assets/). Khi chạy dev hoặc build, [script đồng bộ](../../scripts/sync-brand-assets.ts) sao chép chúng vào [Web](../../apps/web/public/assets/) và [Extension](../../apps/ext/public/). Git bỏ qua các bản sao này. Các tệp PNG vẫn nằm riêng theo kích thước Chrome và Apple yêu cầu. Logo ngang và dọc dùng `color-scheme` của ảnh để đổi màu chữ mà vẫn giữ màu biểu tượng.

```tsx
import { Logo } from "@vocamori/ui";

// Chỉ biểu tượng (App Icon)
<Logo variant="icon" size="md" />

// Logo ngang (Icon + Wordmark "VocaMori") tự động đổi màu chữ theo Light/Dark mode
<Logo variant="horizontal" size="lg" theme="auto" />

// Logo dọc kèm Tagline ("Grow your vocabulary naturally.")
<Logo variant="stacked" size="xl" theme="dark" />
```

### 4.2. Layout & Typography

```tsx
import { Stack, Flex, Separator, Heading, Text } from "@vocamori/ui";

<Stack gap={4}>
  <Flex justify="space-between" align="center">
    <Heading as="h2" size="lg">Danh sách từ vựng</Heading>
    <Text tone="muted" size="sm">128 từ đã lưu</Text>
  </Flex>
  <Separator />
</Stack>
```

### 4.3. Forms (`Button`, `Input`, `Select`, `Switch`, `Checkbox`, `RadioGroup`)

```tsx
import { Button, Input, Select, Switch, Label, Flex } from "@vocamori/ui";

<Flex gap={3} align="center">
  <Input placeholder="Tìm kiếm từ vựng..." />
  <Select
    options={[
      { value: "all", label: "Tất cả ngôn ngữ" },
      { value: "en", label: "Tiếng Anh" },
      { value: "ja", label: "Tiếng Nhật" },
    ]}
    defaultValue="all"
  />
  <Switch label="Tự động phát âm" defaultChecked />
  <Button variant="primary" loading={false}>Lưu thay đổi</Button>
</Flex>
```

### 4.4. Display (`Card`, `Badge`, `Avatar`, `Tooltip`, `Skeleton`)

```tsx
import {
  Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter,
  Badge, Avatar, Tooltip, Skeleton, Button
} from "@vocamori/ui";

<Card variant="elevated" padding={4}>
  <CardHeader>
    <CardTitle>Serendipity</CardTitle>
    <CardDescription>/ˌser.ənˈdɪp.ə.ti/ • Danh từ</CardDescription>
  </CardHeader>
  <CardContent>
    <Badge variant="accent">C1 Advanced</Badge>
  </CardContent>
  <CardFooter>
    <Tooltip content="Nghe phát âm chuẩn">
      <Button variant="secondary" size="sm">Phát âm</Button>
    </Tooltip>
  </CardFooter>
</Card>
```

### 4.5. Navigation (`Tabs`, `DropdownMenu`)

```tsx
import {
  Tabs, TabsList, TabsTrigger, TabsContent,
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, Button
} from "@vocamori/ui";

<Tabs defaultValue="words">
  <TabsList>
    <TabsTrigger value="words">Từ đơn</TabsTrigger>
    <TabsTrigger value="phrases">Cụm từ</TabsTrigger>
  </TabsList>
  <TabsContent value="words">Nội dung từ đơn</TabsContent>
  <TabsContent value="phrases">Nội dung cụm từ</TabsContent>
</Tabs>
```

### 4.6. Feedback & Overlay (`Alert`, `Dialog`, `Popover`, `ToastProvider`, `useToast`, `Spinner`)

```tsx
import { Alert, Dialog, Button, useToast } from "@vocamori/ui";

function SaveAction() {
  const { toast } = useToast();
  return (
    <Button
      onClick={() =>
        toast({
          title: "Đã lưu từ vựng",
          description: "Từ đã được thêm vào bộ thẻ ôn tập.",
          variant: "success",
        })
      }
    >
      Lưu từ
    </Button>
  );
}
```

---

## 5. Quy tắc mở rộng & Thêm Component mới

1. **Không Hardcode Màu Sắc / Khoảng Cách:** Mọi rule trong `src/styles/components.css` phải tham chiếu biến CSS trong `src/styles/tokens.css`.
2. **Đặt tên Class có Prefix `.lg-`:** Tránh xung đột CSS tuyệt đối khi nhúng vào trang web bên thứ ba qua Content Script của Browser Extension (`apps/ext`).
3. **Zero External Runtime Dependencies:** Không cài thêm thư viện nặng (như Emotion, Styled-Components, hay UI framework cồng kềnh) để giữ bundle size tối ưu cho cả Web và Extension Popup/Content Script.
4. **Accessibility (A11y) mặc định:** Luôn hỗ trợ `forwardRef`, `aria-*`, keyboard navigation (`Escape`, `ArrowUp/Down`, `Enter`, `Tab`), và `focus-visible` ring.
