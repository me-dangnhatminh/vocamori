import { detectReadingLanguage, isSupportedLanguageCode } from '@vocamori/shared';

export function readingPair(text: string, source: string, target: string, detect: boolean) {
  const found = detect && detectReadingLanguage(text);
  if (!found || found === source || !isSupportedLanguageCode(found)) return { source, target };
  return { source: found, target: found === target ? source : target };
}
