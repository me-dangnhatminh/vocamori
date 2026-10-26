"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLearningCenter } from "./LearningCenterContext";

const destinations = [
  { href: "/home", label: "Home", matches: (path: string) => path === "/home" },
  { href: "/learning", label: "Learning", matches: (path: string) => path === "/learning" },
  { href: "/learning/youtube", label: "YouTube", matches: (path: string) => path === "/learning/youtube" || path.startsWith("/learning/youtube/") },
  { href: "/learning/vocab", label: "Review", matches: (path: string) => path === "/learning/vocab" },
  { href: "/vocabs", label: "Words", matches: (path: string) => path === "/vocabs" },
  { href: "/sentences", label: "Sentences", matches: (path: string) => path === "/sentences" },
  { href: "/decks", label: "Decks", matches: (path: string) => path === "/decks" },
];

export function LearningCenterNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut } = useLearningCenter();
  return (
    <nav className="lc-nav" aria-label="Learning Center navigation">
      <Link className="lc-nav-brand" href="/home" aria-label="Lingora Learning Center home">
        <img src="/assets/lingora-logo-horizontal.svg" alt="Lingora" />
      </Link>
      <div className="lc-nav-links">
        {destinations.map(item => <Link key={item.href} href={item.href}
          className={item.matches(pathname) ? "lc-nav-link active" : "lc-nav-link"}
          aria-current={item.matches(pathname) ? "page" : undefined}>{item.label}</Link>)}
      </div>
      <button type="button" className="lc-nav-signout" onClick={() => void signOut().then(() => router.replace("/"))}>
        Sign out
      </button>
    </nav>
  );
}
