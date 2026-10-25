import type { Metadata } from "next";
import "@lingora/design-tokens/tokens.css";
import "../styles/global.css";

export const metadata: Metadata = {
  title: "Lingora — Learn from what you watch",
  description: "Lingora brings bilingual subtitles, word lookup, and a vocabulary shelf to your browser.",
  icons: {
    icon: "/assets/lingora-app-icon.svg",
    apple: "/assets/lingora-app-icon.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: `(() => { const theme = localStorage.getItem("lingora-theme"); if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme; })()` }} /></head><body>{children}</body></html>;
}
