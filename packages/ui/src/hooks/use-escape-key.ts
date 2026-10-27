import { useEffect } from "react";

export function useEscapeKey(enabled: boolean, onEscape: (event: KeyboardEvent) => void): void {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onEscape(event);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enabled, onEscape]);
}
