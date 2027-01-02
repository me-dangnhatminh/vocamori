import type { DictionarySense } from '@vocamori/shared/linguistics';

export function wordTabLabels(vi: boolean) {
  return vi ? ['Bản dịch', 'Định nghĩa', 'Ghi chú'] : ['Translation', 'Definitions', 'Notes'];
}

export function nextTab(key: string, current: number, count: number) {
  switch (key) {
    case 'ArrowRight':
      return (current + 1) % count;
    case 'ArrowLeft':
      return (current + count - 1) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
  }
}

export function contextParts(context: string, word: string): [string, string, string] {
  if (!word) return [context, '', ''];
  const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Prefer a standalone occurrence when the same letters appear in a longer word.
  const match =
    new RegExp(`(?<![\\p{L}\\p{M}])${literal}(?![\\p{L}\\p{M}])`, 'iu').exec(context) ??
    new RegExp(literal, 'iu').exec(context);
  if (!match) return [context, '', ''];
  return [context.slice(0, match.index), match[0], context.slice(match.index + match[0].length)];
}

export function senseLabel(word: string | undefined, label: string, first: DictionarySense) {
  return first.lemma && first.lemma.toLowerCase() !== word?.toLowerCase() ? label : first.group + '.';
}
