import { selectedWordToken } from '@vocamori/shared';

export { selectedWordToken };

export function wordIcon(name: string) {
  const paths: Record<string, string> = {
    stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
    more: '<path d="M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2m7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2"/>',
    languages: '<path d="m5 8 6 6m-7 0 6-6 2-3H3m5-2v2m5 16 4-9 4 9m-7-2h6"/>',
    compare: '<path d="M3 7h17l-4-4M21 17H4l4 4"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    heart: '<path d="M12 21 3.4 12.4C-2 5.5 6.4 0 12 6.5 17.6 0 26 5.5 20.6 12.4Z"/>',
    close: '<path d="M5 5l14 14M5 19L19 5"/>',
    speaker: '<path d="M3 9h4l5-4v14l-5-4H3zM15 8q4 4 0 8M18 5q7 7 0 14"/>',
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

export function isSingleWord(text: string) {
  return selectedWordToken(text) !== null;
}
