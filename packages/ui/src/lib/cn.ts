export type ClassValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ClassValue[]
  | { [key: string]: boolean | null | undefined };

/**
 * Lightweight, deterministic className joiner with zero external dependencies.
 */
export function cn(...inputs: ClassValue[]): string {
  const classes: string[] = [];
  for (const input of inputs) {
    if (!input) continue;
    if (typeof input === "string" || typeof input === "number") {
      const trimmed = String(input).trim();
      if (trimmed) classes.push(trimmed);
    } else if (Array.isArray(input)) {
      const nested = cn(...input);
      if (nested) classes.push(nested);
    } else if (typeof input === "object") {
      for (const [key, active] of Object.entries(input)) {
        if (active && key.trim()) classes.push(key.trim());
      }
    }
  }
  return classes.join(" ");
}
