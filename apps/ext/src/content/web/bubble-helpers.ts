export function wordIcon(name: string) {
  const paths: Record<string, string> = {
    languages: '<path d="m5 8 6 6m-7 0 6-6 2-3H3m5-2v2m5 16 4-9 4 9m-7-2h6"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    known: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/>',
    'known-active': '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8 12 2.5 2.5L16 9"/>',
    heart:
      '<path d="M20.2 8.1c0 4.5-8.2 10.2-8.2 10.2S3.8 12.6 3.8 8.1a4.2 4.2 0 0 1 8.2-1.2 4.2 4.2 0 0 1 8.2 1.2Z"/>',
    close: '<path d="M6 6 18 18M18 6 6 18"/>',
    speaker: '<path d="M4 9v6h4l5 4V5L8 9H4ZM17 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
    history: '<path d="M4 11a8 8 0 1 1 2.4 5.7M4 5v6h6M12 7v5l3 2"/>',
    back: '<path d="m14 5-7 7 7 7M7 12h13"/>',
    arrow: '<path d="m9 5 7 7-7 7"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
}

export function abbreviatePartOfSpeech(value: string) {
  return (
    (
      {
        noun: 'n.',
        verb: 'v.',
        adjective: 'adj.',
        adverb: 'adv.',
        pronoun: 'pron.',
        preposition: 'prep.',
        conjunction: 'conj.',
        interjection: 'int.',
      } as Record<string, string>
    )[value] ||
    value ||
    'word'
  );
}

export function usesSentenceCard(text: string) {
  return !isSingleWord(text);
}

export function isSingleWord(text: string) {
  return selectedWordToken(text) !== null;
}

export function selectedWordToken(text: string) {
  const matches = [...text.matchAll(/[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu)];
  if (matches.length !== 1) return null;
  const match = matches[0]!;
  const index = match.index ?? 0;
  const before = text.slice(0, index);
  const after = text.slice(index + match[0].length);
  if (!/^[\s\p{P}]*$/u.test(before) || !/^[\s\p{P}]*$/u.test(after)) return null;
  return match[0];
}
