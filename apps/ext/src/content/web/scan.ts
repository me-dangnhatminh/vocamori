import { CJK_CHAR, escapeRegExp, wordsOnPage as matchingWordsOnPage } from '@lingora/shared';
import { renderHighlight, type HighlightAppearance, type HighlightKind } from '../../features/highlighting/mark';

const COMMON_WORDS = new Set(
  'about after again already also always another because before being between could different during enough every first found from going great having however important inside itself learning little making maybe might never other people really right should simple something through together under until using watch where which while without would your their there these those sentence language translation website browser selected words known saved'.split(
    ' ',
  ),
);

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
    if (
      node.parentElement?.closest(
        "a,script,style,noscript,textarea,input,select,option,button,[contenteditable='true'],mark,[data-lingora-highlight],[data-lingora-new-word]",
      )
    ) {
      continue;
    }
    scanned++;
    for (const token of (node.nodeValue || '').match(/[a-zA-Z]{8,}/g) || []) {
      const word = token.toLowerCase();
      if (!COMMON_WORDS.has(word) && !seen.has(word)) found.add(word);
      if (found.size >= 40) break;
    }
  }
  return [...found];
}

export function clearHighlights() {
  const parents = new Set<Node>();
  for (const mark of document.querySelectorAll('mark[data-lingora-highlight],mark[data-lingora-new-word]')) {
    if (mark.parentNode) parents.add(mark.parentNode);
    mark.replaceWith(document.createTextNode(mark.textContent || ''));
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
  const matchingTerms = matchingWordsOnPage(vocabulary, root.nodeValue || root.textContent || '');
  if (!matchingTerms.length) return;
  const nodes: Text[] = [];
  if (root.nodeType === Node.TEXT_NODE) nodes.push(root as Text);
  else if (root.nodeType === Node.ELEMENT_NODE || root.nodeType === Node.DOCUMENT_NODE) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  }
  const alternatives = matchingTerms
    .sort((a, b) => b.length - a.length)
    .map((term) =>
      CJK_CHAR.test(term)
        ? escapeRegExp(term)
        : `(?<![\\p{L}\\p{M}\\p{N}_])${escapeRegExp(term)}(?![\\p{L}\\p{M}\\p{N}_])`,
    )
    .join('|');
  const matcher = new RegExp(alternatives, 'giu');
  for (const node of nodes) {
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest(
        "a,script,style,noscript,textarea,input,select,option,button,[contenteditable='true'],[data-lingora-highlight],[data-lingora-new-word]",
      )
    ) {
      continue;
    }
    const value = node.nodeValue || '';
    matcher.lastIndex = 0;
    const matches = [];
    let match;
    while ((match = matcher.exec(value)) !== null) {
      matches.push({ index: match.index, word: match[0] });
    }
    if (!matches.length) continue;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const item of matches) {
      const start = item.index,
        end = start + item.word.length;
      if (start > cursor) fragment.append(document.createTextNode(value.slice(cursor, start)));
      const mark = renderHighlight(value.slice(start, end), kind, style);
      fragment.append(mark);
      cursor = end;
    }
    if (cursor < value.length) fragment.append(document.createTextNode(value.slice(cursor)));
    node.replaceWith(fragment);
  }
}
