import { MAX_SELECTION_TRANSLATION_CHARS, phraseGuide, type UiLanguage } from '@lingora/shared';
import { EDITING_HOSTS, isInEditableRegion } from './scan';
import { readSelection, type ReadingSelection } from './selection';
export { default as EXPANSION_CSS } from './expand-selection.css?inline';

type Span = { start: number; end: number };
const labels = {
  left: ['← Word', '← Từ trước'],
  right: ['Word →', 'Từ sau →'],
  phrase: ['Phrase', 'Cụm từ'],
  sentence: ['Sentence', 'Câu'],
  paragraph: ['Paragraph', 'Đoạn'],
  undo: ['Undo', 'Hoàn tác'],
};
type Action = keyof typeof labels;
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });

function trim(text: string, start: number, end: number): Span {
  const value = text.slice(start, end);
  return { start: end - value.trimStart().length, end: start + value.trimEnd().length };
}

// Keep UTF-16 offsets in the original DOM text until the browser Range is restored.
export function selectionTargets(text: string, current: Span, language: string) {
  const targets: Partial<Record<Action, Span>> = {};
  const { start, end } = trim(text, current.start, current.end);
  if (end <= start) return targets;
  function add(action: Action, span: Span) {
    const value = text.slice(span.start, span.end).normalize('NFC').replace(/\s+/gu, ' ');
    if ((span.start < start || span.end > end) && value.length <= MAX_SELECTION_TRANSLATION_CHARS)
      targets[action] = span;
  }
  const tokens = Array.from(words.segment(text)).filter((part) => part.isWordLike);
  const first = tokens.findIndex((part) => part.index + part.segment.length > start);
  const last = tokens.findLastIndex((part) => part.index < end);
  const left = tokens.findLast((part) => part.index < start);
  const right = tokens.find((part) => part.index + part.segment.length > end);
  if (left) add('left', { start: left.index, end });
  if (right) add('right', { start, end: right.index + right.segment.length });
  // Search around the selected occurrence only, even when a phrase repeats.
  if (first >= 0 && last >= first) {
    for (let length = 8; length >= 2 && !targets.phrase; length--) {
      for (let i = Math.max(0, last - length + 1); i <= first; i++) {
        const final = tokens[i + length - 1];
        if (!final) break;
        const span = { start: tokens[i]!.index, end: final.index + final.segment.length };
        if (phraseGuide(text.slice(span.start, span.end), 'en', language)) {
          add('phrase', { start: Math.min(start, span.start), end: Math.max(end, span.end) });
          break;
        }
      }
    }
  }
  const parts = sentences.segment(text);
  const opening = parts.containing(start);
  const closing = parts.containing(end - 1);
  if (opening && closing) add('sentence', trim(text, opening.index, closing.index + closing.segment.length));
  add('paragraph', trim(text, 0, text.length));
  return targets;
}

const prose = 'p,li,blockquote,td,th,h1,h2,h3,h4,h5,h6,figcaption,dt,dd,pre,div';
const excluded = `input,textarea,select,button,script,style,[hidden],[aria-hidden="true"],[role="textbox"],[role="searchbox"],${EDITING_HOSTS}`;
const normalized = (s: string) => s.replace(/\s+/gu, ' ').trim();

function eligible(block: HTMLElement, text: string) {
  return (
    block.isConnected &&
    block.getClientRects().length > 0 &&
    !isInEditableRegion(block) &&
    !block.closest(excluded) &&
    !block.querySelector(excluded + ',p,li,blockquote,div,table') &&
    block.textContent === text &&
    normalized(block.innerText) === normalized(text)
  );
}

function snapshot(range: Range) {
  const origin = range.commonAncestorContainer;
  if (!origin?.isConnected) return;
  const element = origin.nodeType === Node.ELEMENT_NODE ? (origin as HTMLElement) : origin.parentElement;
  const block = element?.closest<HTMLElement>(prose);
  if (!block) return;
  const text = block.textContent || '';
  if (!text || text.length > 16384 || !eligible(block, text)) return;
  const prefix = range.cloneRange();
  prefix.selectNodeContents(block);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  const end = start + range.toString().length;
  if (!text.slice(start, end).trim()) return;
  return { block, text, span: { start, end } };
}

function locate(block: HTMLElement, span: Span) {
  const range = document.createRange();
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = offset + (node.nodeValue?.length || 0);
    if (span.start >= offset && span.start < end) range.setStart(node, span.start - offset);
    if (span.end <= end) {
      range.setEnd(node, span.end - offset);
      return range;
    }
    offset = end;
  }
}

export function createSelectionExpansion(onChange: (next: ReadingSelection) => void) {
  let current: ReturnType<typeof snapshot>;
  const history: Span[] = [];
  let open = false;
  let focused: Action | undefined;
  function clear() {
    current = undefined;
    history.length = 0;
    open = false;
    focused = undefined;
  }
  function capture(mark?: HTMLElement) {
    clear();
    if (mark) {
      if (!mark.isConnected) return;
      const range = document.createRange();
      range.selectNodeContents(mark);
      current = snapshot(range);
    } else {
      const selection = window.getSelection?.();
      if (selection?.rangeCount === 1) current = snapshot(selection.getRangeAt(0));
    }
  }
  function mount(card: HTMLElement, lang: UiLanguage, sourceLanguage: string) {
    const state = current;
    if (!state) return;
    const vi = lang === 'vi';
    const box = document.createElement('div');
    box.className = 'expand-selection';
    const toggle = document.createElement('button');
    toggle.className = 'expand-selection-toggle';
    toggle.type = 'button';
    toggle.textContent = vi ? 'Mở rộng vùng chọn' : 'Expand selection';
    const actions = document.createElement('div');
    actions.className = 'expand-selection-actions';
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', toggle.textContent);
    const update = () => {
      actions.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
    };
    const buttons = new Map<Action, HTMLButtonElement>();
    const populate = () => {
      if (buttons.size || state !== current) return;
      const targets = selectionTargets(state.text, state.span, sourceLanguage);
      targets.undo = history.at(-1);
      for (const key of Object.keys(labels) as Action[]) {
        const span = targets[key];
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.expand = key;
        button.textContent = labels[key][vi ? 1 : 0]!;
        button.disabled = !span;
        button.addEventListener('click', () => {
          if (!span || state !== current || !box.isConnected) return;
          const { block, text } = state;
          const selection = window.getSelection?.();
          const range = selection && eligible(block, text) && locate(block, span);
          if (!selection || !range) {
            actions.textContent = vi ? 'Nội dung đã thay đổi. Hãy bôi lại.' : 'Content changed. Select the text again.';
            return;
          }
          const previous = selection.rangeCount ? selection.getRangeAt(0) : undefined;
          selection.removeAllRanges();
          selection.addRange(range);
          const next = readSelection(selection);
          if (!next || 'limit' in next) {
            selection.removeAllRanges();
            if (previous) selection.addRange(previous);
            actions.textContent = vi ? 'Hãy bôi lại đoạn văn.' : 'Select the text again.';
            return;
          }
          if (key === 'undo') history.pop();
          else history.push(state.span);
          state.span = span;
          focused = key;
          onChange(next);
        });
        buttons.set(key, button);
        actions.append(button);
      }
    };
    toggle.addEventListener('click', () => {
      open = !open;
      if (open) populate();
      update();
    });
    if (open) populate();
    update();
    box.append(toggle, actions);
    card.append(box);
    if (focused && open) {
      const button = buttons.get(focused);
      (button && !button.disabled ? button : toggle).focus({ preventScroll: true });
      box.addEventListener('focusout', (e) => {
        if (e.relatedTarget && !box.contains(e.relatedTarget as Node)) focused = undefined;
      });
    }
  }
  return { capture, clear, mount };
}
