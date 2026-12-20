import type { CaptionSegmentToken } from '@vocamori/shared';

// Buttons form atomic line boxes. Wrap adjacent marks with their word, but
// keep them outside the button so lookup and karaoke use only the word.
export function captionNodes(
  tokens: CaptionSegmentToken[],
  renderWord: (text: string, index: number, offset: number) => HTMLElement,
) {
  const nodes: Node[] = [];
  let index = 0;
  let offset = 0;
  // Intl.Segmenter can emit a separate token for each punctuation mark.
  function readSeparator() {
    let text = '';
    while (index < tokens.length && !tokens[index]!.isWord) text += tokens[index++]!.text;
    offset += text.length;
    return text;
  }

  let before = readSeparator();
  while (index < tokens.length) {
    const text = tokens[index]!.text;
    const word = renderWord(text, index, offset);
    index++;
    offset += text.length;
    const after = readSeparator();
    const opening = before.match(/[¿¡"\p{Ps}\p{Pi}]+$/u)?.[0] ?? '';
    const closing = after.match(/^[,.;:!?…。，、！？：；،؛؟"\p{Pe}\p{Pf}]+/u)?.[0] ?? '';
    const gap = before.slice(0, before.length - opening.length);
    if (gap) nodes.push(document.createTextNode(gap));
    if (opening || closing) {
      const group = document.createElement('span');
      group.className = 'caption-term';
      if (opening) group.append(document.createTextNode(opening));
      group.append(word);
      if (closing) group.append(document.createTextNode(closing));
      nodes.push(group);
    } else nodes.push(word);
    before = after.slice(closing.length);
  }
  if (before) nodes.push(document.createTextNode(before));
  return nodes;
}
