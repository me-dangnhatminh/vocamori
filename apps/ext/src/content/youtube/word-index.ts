import { segmentCaptionTokens, type CaptionSegmentToken } from '@vocamori/shared';

const fold = (text: string) => text.normalize('NFC').toLowerCase().replaceAll('’', "'");
interface Branch {
  children: Map<string, Branch>;
  saved?: boolean;
}
function branch(): Branch {
  return { children: new Map() };
}

// Keep spellings and boundaries only. Match the longest contiguous phrase,
// never across punctuation or two separate caption lines.
export function captionIndex(groups: string[][], language: string, forms: boolean, phrases: boolean) {
  const singles = new Set<string>();
  const root = branch();
  for (const group of groups) {
    for (const term of forms ? group : group.slice(0, 1)) {
      if (!term || term.length > 100) continue;
      const key = fold(term.trim());
      if (/^\p{L}[\p{L}\p{M}'-]*$/u.test(key) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(key)) {
        singles.add(key);
        continue;
      }
      const tokens = segmentCaptionTokens(key, language);
      if (tokens.some((t) => !t.isWord && t.text.trim())) continue;
      const words = tokens.filter((t) => t.isWord);
      if (words.length === 1) singles.add(key);
      else if (phrases && words.length) {
        let node = root;
        for (const { text } of words) {
          if (!node.children.has(text)) node.children.set(text, branch());
          node = node.children.get(text)!;
        }
        node.saved = true;
      }
    }
  }
  return (tokens: CaptionSegmentToken[]) => {
    const result = new Map<number, string>();
    for (let i = 0; i < tokens.length; i++) {
      if (!tokens[i]!.isWord) continue;
      let last = singles.has(fold(tokens[i]!.text)) ? i : -1;
      let node: Branch | undefined = root;
      for (let j = i; node && j < tokens.length; j++) {
        const token = tokens[j]!;
        if (!token.isWord) {
          if (token.text.trim()) break;
          continue;
        }
        node = node.children.get(fold(token.text));
        if (node?.saved) last = j;
      }
      if (last < i) continue;
      const term = tokens
        .slice(i, last + 1)
        .map((t) => t.text)
        .join('')
        .replace(/\s+/g, ' ');
      for (let j = i; j <= last; j++) if (tokens[j]!.isWord) result.set(j, term);
      i = last;
    }
    return result;
  };
}
