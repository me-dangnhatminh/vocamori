import type { Metadata } from 'next';
import '@lingora/ui/tokens.css';
import '@lingora/learning-ui/styles.css';
import '../styles/fonts.css';
import '../styles/global.css';
import '../styles/web-ui-theme.css';
import { LearningCenterProvider } from '../features/learning-center/LearningCenterContext';
import { UndoDeletionProvider } from '../features/vocabulary/UndoDeletionProvider';

export const metadata: Metadata = {
  title: 'Lingora — Learn from what you watch',
  description: 'Lingora brings bilingual subtitles, word lookup, and a vocabulary shelf to your browser.',
  icons: {
    icon: { url: '/assets/lingora-app-icon.svg', type: 'image/svg+xml' },
    apple: { url: '/assets/lingora-app-icon.png', sizes: '180x180', type: 'image/png' },
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/outfit-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => { const theme = localStorage.getItem("lingora-theme"); if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme; })()`,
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
