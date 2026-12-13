import { useCallback, useEffect, useState } from "react";
import type { ThemeMode } from "../tokens";

const THEME_STORAGE_KEY = "lingora-theme";
const THEME_CHANGE_EVENT = "lingora-theme-change";

export function getActiveTheme(): "light" | "dark" | "study" {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.dataset.theme;
  if (attr === "dark" || attr === "light" || attr === "study") return attr;
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "dark" || saved === "light" || saved === "study") return saved;
  } catch {
    /* Storage optional */
  }
  if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function applyTheme(theme: ThemeMode): "light" | "dark" | "study" {
  if (typeof document === "undefined") return theme === "dark" || theme === "study" ? theme : "light";
  const resolved =
    theme === "system"
      ? typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;
  document.documentElement.dataset.theme = resolved;
  try {
    if (theme === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, resolved);
  } catch {
    /* Storage optional */
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  return resolved;
}

export function useTheme(initialTheme: "light" | "dark" | "study" = "light") {
  const [theme, setThemeState] = useState<"light" | "dark" | "study">(initialTheme);

  useEffect(() => {
    const synchronize = () => setThemeState(getActiveTheme());
    synchronize();
    window.addEventListener(THEME_CHANGE_EVENT, synchronize);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, synchronize);
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    applyTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(getActiveTheme() === "dark" ? "light" : "dark");
  }, []);

  return { theme, setTheme, toggleTheme };
}
