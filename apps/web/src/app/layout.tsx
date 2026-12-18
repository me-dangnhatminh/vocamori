import type { Metadata } from 'next';
import '@vocamori/ui/tokens.css';
import '@vocamori/learning-ui/styles.css';
import '../styles/fonts.css';
import '../styles/global.css';
import '../styles/web-ui-theme.css';
import { LearningCenterProvider } from '../features/learning-center/LearningCenterContext';
import { UndoDeletionProvider } from '../features/vocabulary/UndoDeletionProvider';

export const metadata: Metadata = {
  title: 'VocaMori — Grow your vocabulary naturally',
  description: 'VocaMori brings bilingual subtitles, word lookup, and a vocabulary shelf to your browser.',
  icons: {
    icon: { url: '/assets/vocamori-app-icon.svg', type: 'image/svg+xml' },
    apple: { url: '/assets/vocamori-app-icon.png', sizes: '180x180', type: 'image/png' },
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/outfit-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => {
              const root = document.documentElement;
              let theme;
              try { theme = localStorage.getItem("lingora-theme"); } catch {}
              if (theme === "dark" || theme === "light") {
                root.dataset.theme = theme;
              } else {
                root.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
                root.dataset.systemTheme = "";
              }
            })()`,
          }}
        />
      </head>
      <body>
        <LearningCenterProvider>
          <UndoDeletionProvider>{children}</UndoDeletionProvider>
        </LearningCenterProvider>
      </body>
    </html>
  );
}
