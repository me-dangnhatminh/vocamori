import type { Metadata } from "next";
import { Outfit, Reenie_Beanie } from "next/font/google";
import "@lingora/ui/tokens.css";
import "../styles/global.css";
import "../styles/web-ui-theme.css";
import { LearningCenterProvider } from "../features/learning-center/LearningCenterContext";
import { UndoDeletionProvider } from "../features/learning-center/UndoDeletionProvider";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });
const reenie = Reenie_Beanie({ weight: "400", subsets: ["latin"], variable: "--font-reenie", display: "swap" });

export const metadata: Metadata = {
  title: "Lingora — Learn from what you watch",
  description:
    "Lingora brings bilingual subtitles, word lookup, and a vocabulary shelf to your browser.",
  icons: {
    icon: "/assets/lingora-app-icon.png",
    apple: "/assets/lingora-app-icon.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${outfit.variable} ${reenie.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => { const theme = localStorage.getItem("lingora-theme"); if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme; })()`,
          }}
        />
      </head>
      <body>
        <LearningCenterProvider><UndoDeletionProvider>{children}</UndoDeletionProvider></LearningCenterProvider>
      </body>
    </html>
  );
}
