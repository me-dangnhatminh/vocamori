import { CJK_CHAR, escapeRegExp, segmentCaptionTokens, wordsOnPage as matchingWordsOnPage } from '@vocamori/shared';
import { renderHighlight, type HighlightAppearance, type HighlightKind } from '../../features/highlighting/mark';

export const EDITING_HOSTS = '[contenteditable=""],[contenteditable="true" i],[contenteditable="plaintext-only" i]';
const HIGHLIGHT_ELEMENTS = 'mark[data-vocamori-highlight],mark[data-vocamori-new-word]';
const EXCLUDED_HIGHLIGHT_ANCESTORS = `a,script,style,noscript,textarea,input,select,option,button,code,pre,mark,[data-vocamori-highlight],[data-vocamori-new-word],${EDITING_HOSTS}`;

const COMMON_WORDS = new Set(
  'about after again already also always another because before being between could different during enough every first found from going great having however important inside itself learning little making maybe might never other people really right should simple something through together under until using watch where which while without would your their there these those sentence language translation website browser selected words known saved'.split(
    ' ',
  ),
);

export function isInEditableRegion(node: Node | null | undefined): boolean {
  const element = node?.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node?.parentElement;
  return Boolean(element && (element.isContentEditable || element.closest(EDITING_HOSTS)));
}

function isHighlightableText(node: Node): boolean {
  const parent = node.parentElement;
  return Boolean(parent && !parent.isContentEditable && !parent.closest(EXCLUDED_HIGHLIGHT_ANCESTORS));
}

function isInline(display: string) {
  return display === 'inline' || display === 'contents' || display.startsWith('inline-');
}

// Yield null at a rendered break so callers can stop reading the current inline run.
function* inlineText(node: Node, before: boolean, joining: boolean): Generator<Text | null> {
  if (node.nodeType === Node.TEXT_NODE) {
    if (node.nodeValue) yield node as Text;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as Element;
  const { display } = getComputedStyle(element);
  if (
    joining &&
    (element.matches(EXCLUDED_HIGHLIGHT_ANCESTORS + ',img,svg,iframe,video,audio,[hidden]') ||
      display === 'none' ||
      display.startsWith('inline-'))
  ) {
    yield null;
    return;
  }
  if (display === 'none') return;
  if (element.tagName === 'BR' || !isInline(display)) {
    yield null;
    return;
  }
  for (
    let child = before ? node.lastChild : node.firstChild;
    child;
    child = before ? child.previousSibling : child.nextSibling
  ) {
    yield* inlineText(child, before, joining);
  }
}

function* inlineNeighbors(node: Text, before: boolean, joining = false) {
  for (let current: Node = node; current.parentElement; current = current.parentElement) {
    for (
      let sibling = before ? current.previousSibling : current.nextSibling;
      sibling;
      sibling = before ? sibling.previousSibling : sibling.nextSibling
    ) {
      yield* inlineText(sibling, before, joining);
    }
    const display = getComputedStyle(current.parentElement).display;
    if (!isInline(display) || (joining && display.startsWith('inline-'))) break;
  }
}

// Plain text can establish a word boundary without a computed-style read.
function plainTextWordEdge(node: Text, before: boolean, wordEdge: RegExp): boolean | undefined {
  for (let current: Node = node; current.parentElement; current = current.parentElement) {
    for (
      let sibling = before ? current.previousSibling : current.nextSibling;
      sibling;
      sibling = before ? sibling.previousSibling : sibling.nextSibling
    ) {
      if (sibling.nodeType === Node.ELEMENT_NODE) return undefined;
      if (sibling.nodeType !== Node.TEXT_NODE || !sibling.nodeValue) continue;
      if (!wordEdge.test(sibling.nodeValue)) return false;
      // A word edge beyond the parent could be separated by a block boundary.
      return current === node ? true : undefined;
    }
  }
  return false;
}

function continuesInlineWord(node: Text, before: boolean, plainText: boolean) {
  const wordEdge = before ? /[\p{L}\p{M}\p{N}_]$/u : /^[\p{L}\p{M}\p{N}_]/u;
  const adjacent = plainText ? plainTextWordEdge(node, before, wordEdge) : undefined;
  if (adjacent !== undefined) return adjacent;
  const text = inlineNeighbors(node, before).next().value;
  return !!text && wordEdge.test(text.data);
}

function adjacentWordText(node: Text, before: boolean) {
  const parts: string[] = [];
  const edge = before ? /[\p{L}\p{M}\p{N}_]*$/u : /^[\p{L}\p{M}\p{N}_]*/u;
  for (const text of inlineNeighbors(node, before)) {
    if (text === null) break;
    const fragment = text.data.match(edge)?.[0] || '';
    parts.push(fragment);
    if (fragment.length < text.length) break;
  }
  return (before ? parts.reverse() : parts).join('');
}

function singleCjkOffsets(text: string) {
  const offsets = new Set<number>();
  let offset = 0;
  for (const token of segmentCaptionTokens(text)) {
    if (token.isWord && token.text.length === 1) offsets.add(offset);
    offset += token.text.length;
  }
  return offsets;
}

export function discoverCandidates(
  root: HTMLElement,
  terms: readonly string[],
  knownWords: ReadonlySet<string>,
): string[] {
  const seen = new Set([...terms, ...knownWords].map((word) => word.toLocaleLowerCase()));
  const found = new Set<string>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let scanned = 0;
  while (walker.nextNode() && scanned < 350 && found.size < 40) {
    const node = walker.currentNode;
    if (!isHighlightableText(node)) continue;
    scanned++;
    for (const token of (node.nodeValue || '').match(/[a-zA-Z]{8,}/g) || []) {
      const word = token.toLowerCase();
      if (!COMMON_WORDS.has(word) && !seen.has(word)) found.add(word);
      if (found.size >= 40) break;
    }
  }
  return [...found];
}

export function clearHighlights(root: Document | Element = document) {
  const parents = new Set<Node>();
  const marks = [...root.querySelectorAll(HIGHLIGHT_ELEMENTS)];
  if ('matches' in root && root.matches(HIGHLIGHT_ELEMENTS)) marks.unshift(root);
  for (const mark of marks) {
    if (mark.parentNode) parents.add(mark.parentNode);
    mark.replaceWith(...mark.childNodes);
  }
  for (const parent of parents) parent.normalize();
}

// Linked marks keep the original inline elements and their event listeners.
const groups = new WeakMap<HTMLElement, { marks: HTMLElement[]; text: string }>();

export function highlightRange(mark: HTMLElement) {
  const range = document.createRange();
  const group = groups.get(mark);
  if (group && group.marks.every((part) => part.isConnected && !isInEditableRegion(part))) {
    range.setStartBefore(group.marks[0]!);
    range.setEndAfter(group.marks.at(-1)!);
    if (range.toString() === group.text) return range;
  }
  range.selectNodeContents(mark);
  return range;
}

function textRuns(nodes: Text[], join: boolean) {
  const runs: Text[][] = [];
  let previous: Text | undefined;
  for (const node of nodes) {
    if (!node.data) continue;
    if (join && previous && inlineNeighbors(previous, false, true).next().value === node) runs.at(-1)!.push(node);
    else runs.push([node]);
    previous = node;
  }
  return runs;
}

export function highlightTree(
  root: Node | null,
  vocabulary: string[],
  kind: HighlightKind,
  style: HighlightAppearance,
) {
  if (!root || !vocabulary.length) return;
  const nodes: Text[] = [];
  if (root.nodeType === Node.TEXT_NODE && isHighlightableText(root)) nodes.push(root as Text);
  else if (root.nodeType === Node.ELEMENT_NODE || root.nodeType === Node.DOCUMENT_NODE) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (isHighlightableText(walker.currentNode)) nodes.push(walker.currentNode as Text);
    }
  }
  if (!nodes.length) return;
  const phrases = kind === 'saved' && vocabulary.some((term) => term.includes(' '));
  const runs = textRuns(nodes, phrases);
  const content = (run: Text[]) => (run.length === 1 ? run[0]!.data : run.map((node) => node.data).join(''));
  const page = runs.map((run) => (phrases ? content(run).replace(/\s+/gu, ' ') : content(run))).join('\n');
  const matchingTerms = matchingWordsOnPage(vocabulary, page).filter(Boolean);
  if (!matchingTerms.length) return;
  const alternatives = matchingTerms
    .sort((a, b) => b.length - a.length)
    .map((term) => ({ text: escapeRegExp(term).replaceAll(' ', '\\s+'), cjk: CJK_CHAR.test(term) }));
  const matchers = new Map<number, RegExp>();
  function matcherFor(before: boolean, after: boolean) {
    const key = Number(before) * 2 + Number(after);
    let pattern = matchers.get(key);
    if (!pattern) {
      pattern = new RegExp(
        alternatives
          .map(({ text, cjk }) =>
            cjk
              ? text
              : `${before ? '(?!^)' : ''}(?<![\\p{L}\\p{M}\\p{N}_])${text}(?![\\p{L}\\p{M}\\p{N}_])${after ? '(?!$)' : ''}`,
          )
          .join('|'),
        'giu',
      );
      matchers.set(key, pattern);
    }
    return pattern;
  }
  const defaultMatcher = matcherFor(false, false);
  const segmented = new Map<string, Set<number>>();
  const matches: RegExpExecArray[] = [];
  function collectMatches(value: string, matcher: RegExp) {
    matches.length = 0;
    // Exhausting the global matcher resets lastIndex before scanning the next node.
    for (let match = matcher.exec(value); match; match = matcher.exec(value)) matches.push(match);
  }

  let markTemplate: HTMLElement | undefined;
  function renderMark(text: string) {
    markTemplate ??= renderHighlight('', kind, style);
    const mark = markTemplate.cloneNode(false) as HTMLElement;
    mark.textContent = text;
    return mark;
  }

  const replacements: Array<[Text, HTMLElement | DocumentFragment]> = [];
  for (const run of runs) {
    const node = run[0]!;
    const last = run.at(-1)!;
    const value = content(run);
    collectMatches(value, defaultMatcher);
    if (!matches.length) continue;
    const checkEdges = matches.some(
      (match) =>
        match.index === 0 ||
        match.index + match[0].length === value.length ||
        (match[0].length === 1 && CJK_CHAR.test(match[0])),
    );
    const plainText = checkEdges && !CJK_CHAR.test(value);
    const before = checkEdges && continuesInlineWord(node, true, plainText);
    const after = checkEdges && continuesInlineWord(last, false, plainText);
    if (before || after) collectMatches(value, matcherFor(before, after));
    const spans: { start: number; end: number; marks: HTMLElement[]; text: string }[] = [];
    let cjkOffsets: Set<number> | undefined;
    let prefixLength = 0;
    for (const match of matches) {
      const start = match.index;
      // A standalone occurrence can admit the term to the prefilter. Check this occurrence too.
      if (match[0].length === 1 && CJK_CHAR.test(match[0])) {
        if (!cjkOffsets) {
          const prefix = before ? adjacentWordText(node, true) : '';
          const suffix = after ? adjacentWordText(last, false) : '';
          const context = prefix + value + suffix;
          prefixLength = prefix.length;
          cjkOffsets = segmented.get(context) ?? singleCjkOffsets(context);
          if (segmented.size < 128) segmented.set(context, cjkOffsets);
        }
        if (!cjkOffsets.has(prefixLength + start)) continue;
      }
      spans.push({ start, end: start + match[0].length, marks: [], text: match[0] });
    }
    // Project the matches back to text nodes in one pass, retaining original whitespace.
    let offset = 0,
      index = 0;
    for (const part of run) {
      let cursor = 0;
      let fragment: DocumentFragment | undefined;
      while (index < spans.length) {
        const span = spans[index]!;
        if (span.start >= offset + part.length) break;
        const start = Math.max(0, span.start - offset);
        const end = Math.min(part.length, span.end - offset);
        const mark = renderMark(part.data.slice(start, end));
        span.marks.push(mark);
        if (span.end <= offset + part.length) index++;
        if (!start && end === part.length) {
          replacements.push([part, mark]);
          break;
        }
        fragment ??= document.createDocumentFragment();
        if (start > cursor) fragment.append(document.createTextNode(part.data.slice(cursor, start)));
        fragment.append(mark);
        cursor = end;
        if (end === part.length) break;
      }
      offset += part.length;
      if (!fragment) continue;
      if (cursor < part.length) fragment.append(document.createTextNode(part.data.slice(cursor)));
      replacements.push([part, fragment]);
    }
    for (const span of spans)
      if (span.marks.length > 1) {
        span.marks.forEach((mark, i) => {
          groups.set(mark, span);
          mark.dataset.vocamoriPart = !i ? 'first' : i === span.marks.length - 1 ? 'last' : 'middle';
        });
      }
  }
  for (const [node, replacement] of replacements) node.replaceWith(replacement);
}
