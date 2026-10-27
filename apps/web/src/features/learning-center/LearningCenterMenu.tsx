"use client";

import { ChevronDown, LogOut, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useLearningCenter } from "./LearningCenterContext";
import { learningCenterDestinations } from "./LearningCenterNav";

export function LearningCenterMenu() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut } = useLearningCenter();
  const menuRef = useRef<HTMLDetailsElement>(null);

  function closeMenu() {
    if (menuRef.current) menuRef.current.open = false;
  }

  useEffect(() => {
    function dismissOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) closeMenu();
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !menuRef.current?.open) return;
      closeMenu();
      menuRef.current.querySelector("summary")?.focus();
    }
    document.addEventListener("pointerdown", dismissOnOutsideClick);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOnOutsideClick);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, []);

  return <details className="lc-youtube-nav-menu" ref={menuRef}>
    <summary aria-label="Learning Center menu" title="Learning Center menu">
      <Menu aria-hidden="true" size={17} strokeWidth={1.8} />
      <span className="lc-menu-trigger-label">Menu</span>
      <ChevronDown className="lc-menu-chevron" aria-hidden="true" size={14} />
    </summary>
    <div className="lc-studio-menu-panel">
      <div className="lc-studio-menu-heading"><span>LINGORA</span><strong>Learning Center</strong></div>
      <nav aria-label="Learning Center pages">
        {learningCenterDestinations.map(item => {
          const active = item.matches(pathname);
          return <Link key={item.href} href={item.href} onClick={closeMenu}
            className={`lc-studio-menu-link${active ? " active" : ""}`}
            aria-current={active ? "page" : undefined}>
            <item.icon aria-hidden="true" size={18} strokeWidth={1.8} />
            <span>{item.label}</span>
            {active && <small>Current</small>}
          </Link>;
        })}
      </nav>
      <div className="lc-studio-menu-account">
        <span title={user?.email}>{user?.email}</span>
        <button type="button" onClick={() => { closeMenu(); void signOut().then(() => router.replace("/")); }}>
          <LogOut aria-hidden="true" size={17} strokeWidth={1.8} />Sign out
        </button>
      </div>
    </div>
  </details>;
}
