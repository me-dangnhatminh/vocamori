export type ReadingLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

/** Conservative local hints only. A lone ambiguous Latin word preserves the reader's language. */
export function detectReadingLanguage(text: string): 'en' | 'vi' | 'ja' | 'zh' | 'ko' | undefined {
  const lower = text.normalize('NFC').trim().toLowerCase();
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(lower)) return 'ja';
  if (/\p{Script=Hangul}/u.test(lower)) return 'ko';
  if (/\p{Script=Han}/u.test(lower)) return 'zh';
  if (/[ăđơưạ-ỹ]/u.test(lower)) return 'vi';
  return undefined;
}
