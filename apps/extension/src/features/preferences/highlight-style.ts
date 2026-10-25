export const DEFAULT_HIGHLIGHT_STYLE = "color" as const;
export const DEFAULT_HIGHLIGHT_COLOR = "#e7853d";

export const HIGHLIGHT_STYLE_LABELS = {
  annotation: "Marker",
  color: "Color",
  opacity: "Soft",
  underline: "Underline",
  bold: "Bold",
  "text-color": "Text color",
} as const;

export type HighlightStyle = keyof typeof HIGHLIGHT_STYLE_LABELS;

export function normalizeHighlightStyle(value: unknown): HighlightStyle {
  return typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(HIGHLIGHT_STYLE_LABELS, value)
    ? (value as HighlightStyle)
    : DEFAULT_HIGHLIGHT_STYLE;
}

export function normalizeHighlightColor(value: unknown): string {
  return typeof value === "string" && /^#[\da-f]{6}$/i.test(value)
    ? value
    : DEFAULT_HIGHLIGHT_COLOR;
}
