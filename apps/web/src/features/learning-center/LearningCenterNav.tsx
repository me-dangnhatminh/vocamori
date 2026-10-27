"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpenCheck, House, Layers3, Video } from "lucide-react";
import { useLearningCenter } from "./LearningCenterContext";

export const learningCenterDestinations = [
  { href: "/home", label: "Home", icon: House, matches: (path: string) => path === "/home" },
  { href: "/learning", label: "Learning", icon: BookOpenCheck, matches: (path: string) => path === "/learning" },
  { href: "/learning/youtube", label: "YouTube", icon: Video, matches: (path: string) => path === "/learning/youtube" || path.startsWith("/learning/youtube/") },
  { href: "/learning/vocab", label: "Review", icon: Layers3, matches: (path: string) => path === "/learning/vocab" },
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
        {learningCenterDestinations.map(item => <Link key={item.href} href={item.href}
          className={item.matches(pathname) ? "lc-nav-link active" : "lc-nav-link"}
          aria-current={item.matches(pathname) ? "page" : undefined}><item.icon aria-hidden="true" size={16} strokeWidth={1.8} />{item.label}</Link>)}
      </div>
      <button type="button" className="lc-nav-signout" onClick={() => void signOut().then(() => router.replace("/"))}>
        Sign out
      </button>
    </nav>
  );
}
