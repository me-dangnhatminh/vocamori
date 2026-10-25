"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLearningCenter } from "./LearningCenterContext";

const destinations = [
  { href: "/home", label: "Overview", matches: (path: string) => path === "/home" },
  { href: "/learning/youtube", label: "Learning", matches: (path: string) => path.startsWith("/learning/") },
  { href: "/vocabs", label: "Vocabs", matches: (path: string) => path === "/vocabs" },
  { href: "/sentences", label: "Sentences", matches: (path: string) => path === "/sentences" },
  { href: "/books", label: "Books", matches: (path: string) => path === "/books" },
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
