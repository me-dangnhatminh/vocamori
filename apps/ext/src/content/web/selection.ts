import { MAX_SELECTION_TRANSLATION_CHARS } from '@vocamori/shared';
import { EDITING_HOSTS, highlightRange, isInEditableRegion } from './scan';
import { selectedWordToken } from './bubble-helpers';

const CONTEXT_LIMIT = 400;
const EDITORS = 'input,textarea,select,[role="textbox"],[role="searchbox"]';
const EDITOR_HOSTS = `${EDITORS},${EDITING_HOSTS}`;
const BLOCKS = 'p,li,blockquote,td,th,h1,h2,h3,h4,h5,h6,figcaption,dt,dd,pre';
const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });

export type ReadingSelection = { text: string; context: string; rect: DOMRect; word: boolean };

function compact(value: string) {
  return value.normalize('NFC').replace(/\s+/gu, ' ');
}

/** Limit disclosure to the sentence containing the selected occurrence. */
export function nearbyContext(block: string, text: string, start: number) {
  if (text.length >= CONTEXT_LIMIT) return '';
  if (start < 0 || !block.startsWith(text, start)) return text;
  const end = start + text.length;
  const parts = sentences.segment(block);
  const first = parts.containing(start);
  const last = parts.containing(end - 1);
  if (!first || !last || first.index !== last.index) return text;

  // Balance both sides of a very long sentence, borrowing unused space at either edge.
  const lo = Math.max(0, start - first.index - Math.floor((CONTEXT_LIMIT - text.length) / 2));
  const offset = Math.min(lo, Math.max(0, first.segment.length - CONTEXT_LIMIT));
  return first.segment
    .slice(offset, offset + CONTEXT_LIMIT)
    .replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '')
    .trim();
}

function inEditor(node: Node | null) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement;
  return isInEditableRegion(node) || !!element?.closest(EDITORS);
}

function editing() {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return inEditor(active);
}

function selectionContext(range: Range, text: string): string {
  if (text.length >= CONTEXT_LIMIT) return '';
  const node = range.commonAncestorContainer;
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  const block = element?.closest<HTMLElement>(BLOCKS) || element;
  if (!block || block === document.body || block === document.documentElement) return text;
  // Only use visible prose. An enclosing container can also contain draft text.
  if (block.querySelector(EDITOR_HOSTS)) return text;
  const visible = compact(block.innerText || '').trimStart();
  let start = visible.indexOf(text);
  if (start >= 0 && visible.indexOf(text, start + 1) >= 0) {
    // Anchor repeated words to this Range, never to the first match in the paragraph.
    const before = range.cloneRange();
    before.selectNodeContents(block);
    before.setEnd(range.startContainer, range.startOffset);
    start = compact(before.toString()).trimStart().length;
    if (visible[start] === ' ') start++;
  }
  return nearbyContext(visible, text, start);
}

export function markContext(mark: HTMLElement) {
  const range = highlightRange(mark);
  const word = compact(range.toString()).trim();
  return { word, context: selectionContext(range, word) };
}

export function readSelection(selection: Selection | null): ReadingSelection | { limit: true; rect: DOMRect } | null {
  if (
    !selection?.rangeCount ||
    selection.isCollapsed ||
    editing() ||
    inEditor(selection.anchorNode) ||
    inEditor(selection.focusNode)
  )
    return null;
  const range = selection.getRangeAt(0);
  // A drag may start and end in prose while crossing an editable note.
  const ancestor = range.commonAncestorContainer;
  if (ancestor.nodeType === Node.ELEMENT_NODE && range.intersectsNode) {
    for (const editor of (ancestor as Element).querySelectorAll(EDITOR_HOSTS)) {
      if (range.intersectsNode(editor)) return null;
    }
  }
  const text = compact(selection.toString()).trim();
  if (!text) return null;
  const rect = range.getBoundingClientRect();
  if (text.length > MAX_SELECTION_TRANSLATION_CHARS) return { limit: true, rect };
  const word = selectedWordToken(text);
  return { text: word || text, word: !!word, context: selectionContext(range, text), rect };
}

export function selectionNavigation(event: KeyboardEvent) {
  return (
    !event.defaultPrevented &&
    !event.isComposing &&
    ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)
  );
}
