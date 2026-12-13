import { normalizeHighlightColor } from "@lingora/shared";

export type HighlightKind = "saved" | "new";

export interface HighlightAppearance {
  style: string;
  color: string;
  suggestedTitle: string;
}

export function applyHighlightAppearance(element: HTMLElement, style: string, color: string): void {
  element.dataset.style = style;
  element.style.setProperty("--lingora-highlight-color", normalizeHighlightColor(color));
}

export function renderHighlight(text: string, kind: HighlightKind, appearance: HighlightAppearance): HTMLElement {
  const mark = document.createElement("mark");
  if (kind === "saved") mark.dataset.lingoraHighlight = "true";
  else {
    mark.dataset.lingoraNewWord = "true";
    mark.title = appearance.suggestedTitle;
  }
  applyHighlightAppearance(mark, appearance.style, appearance.color);
  mark.textContent = text;
  return mark;
}
