import { CJK_CHAR, escapeRegExp, segmentCaptionTokens, wordsOnPage as matchingWordsOnPage } from '@lingora/shared';
import { renderHighlight, type HighlightAppearance, type HighlightKind } from '../../features/highlighting/mark';

export const EDITING_HOSTS = '[contenteditable=""],[contenteditable="true" i],[contenteditable="plaintext-only" i]';
const HIGHLIGHT_ELEMENTS = 'mark[data-lingora-highlight],mark[data-lingora-new-word]';
const EXCLUDED_HIGHLIGHT_ANCESTORS = `a,script,style,noscript,textarea,input,select,option,button,code,pre,mark,[data-lingora-highlight],[data-lingora-new-word],${EDITING_HOSTS}`;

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
function* inlineText(node: Node, before: boolean): Generator<string | null> {
  if (node.nodeType === Node.TEXT_NODE) {
    if (node.nodeValue) yield node.nodeValue;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as Element;
  const { display } = getComputedStyle(element);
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
    yield* inlineText(child, before);
  }
}

function* inlineNeighbors(node: Text, before: boolean) {
  for (let current: Node = node; current.parentElement; current = current.parentElement) {
    for (
      let sibling = before ? current.previousSibling : current.nextSibling;
      sibling;
      sibling = before ? sibling.previousSibling : sibling.nextSibling
    ) {
      yield* inlineText(sibling, before);
    }
    if (!isInline(getComputedStyle(current.parentElement).display)) break;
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
  return typeof text === 'string' && wordEdge.test(text);
}

function adjacentWordText(node: Text, before: boolean) {
  const parts: string[] = [];
  const edge = before ? /[\p{L}\p{M}\p{N}_]*$/u : /^[\p{L}\p{M}\p{N}_]*/u;
  for (const text of inlineNeighbors(node, before)) {
    if (text === null) break;
    const fragment = text.match(edge)?.[0] || '';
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
  // Separate nodes during prefiltering so unrelated elements cannot merge into one token.
  const matchingTerms = matchingWordsOnPage(vocabulary, nodes.map((node) => node.data).join('\n')).filter(Boolean);
  if (!matchingTerms.length) return;
  const alternatives = matchingTerms
    .sort((a, b) => b.length - a.length)
    .map((term) => ({ text: escapeRegExp(term), cjk: CJK_CHAR.test(term) }));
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
  for (const node of nodes) {
    const value = node.data;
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
    const after = checkEdges && continuesInlineWord(node, false, plainText);
    if (before || after) collectMatches(value, matcherFor(before, after));
    let fragment: DocumentFragment | undefined;
    let cjkOffsets: Set<number> | undefined;
    let prefixLength = 0;
    let cursor = 0;
    for (const match of matches) {
      const start = match.index;
      // A standalone occurrence can admit the term to the prefilter. Check this occurrence too.
      if (match[0].length === 1 && CJK_CHAR.test(match[0])) {
        if (!cjkOffsets) {
          const prefix = before ? adjacentWordText(node, true) : '';
          const suffix = after ? adjacentWordText(node, false) : '';
          const context = prefix + value + suffix;
          prefixLength = prefix.length;
          cjkOffsets = segmented.get(context) ?? singleCjkOffsets(context);
          if (segmented.size < 128) segmented.set(context, cjkOffsets);
        }
        if (!cjkOffsets.has(prefixLength + start)) continue;
      }
      const end = start + match[0].length;
      const mark = renderMark(match[0]);
      if (start === 0 && end === value.length) {
        replacements.push([node, mark]);
        break;
      }
      fragment ??= document.createDocumentFragment();
      if (start > cursor) fragment.append(document.createTextNode(value.slice(cursor, start)));
      fragment.append(mark);
      cursor = end;
    }
    if (!fragment) continue;
    if (cursor < value.length) fragment.append(document.createTextNode(value.slice(cursor)));
    replacements.push([node, fragment]);
  }
  for (const [node, replacement] of replacements) node.replaceWith(replacement);
}
