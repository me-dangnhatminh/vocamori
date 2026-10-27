import { useEffect, type RefObject } from "react";

export function useOutsideClick(
  enabled: boolean,
  refs: ReadonlyArray<RefObject<HTMLElement | null>>,
  onOutsideClick: (event: PointerEvent) => void,
): void {
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    const handler = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      for (const ref of refs) {
        if (ref.current?.contains(target)) return;
      }
      onOutsideClick(event);
    };
    document.addEventListener("pointerdown", handler);
    return () => document.removeEventListener("pointerdown", handler);
  }, [enabled, refs, onOutsideClick]);
}
