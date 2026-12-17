import {
  detectReadingLanguage,
  isSupportedLanguageCode,
  readingInsight,
  type ReadingLevel,
  type UiLanguage,
} from '@vocamori/shared';

export function readingPair(text: string, source: string, target: string, detect: boolean) {
  const found = detect && detectReadingLanguage(text);
  if (!found || found === source || !isSupportedLanguageCode(found)) return { source, target };
  return { source: found, target: found === target ? source : target };
}

type CardResult = {
  translation: string;
  providerTranslation?: string;
  chosen?: string;
  offline?: boolean;
  lemma?: string;
  partOfSpeech?: string;
  synonyms?: string[];
};

export function explainTerm(
  word: string,
  context: string,
  source: string,
  target: string,
  ui: UiLanguage,
  level: ReadingLevel,
  result: CardResult,
) {
  const note = readingInsight(word, context, source, ui, level);
  // Never substitute an English or Vietnamese gloss for a third-language translation.
  const localized =
    target === ui
      ? note
      : target === 'en' || target === 'vi'
        ? readingInsight(word, context, source, target, level)
        : undefined;
  result.providerTranslation ??= result.translation;
  const local = source !== target && !result.offline && localized?.rationale ? localized.meaning : undefined;
  const choices = [
    ...new Set([local, result.providerTranslation, ...(localized?.alternatives || [])].filter((s): s is string => !!s)),
  ];
  result.translation = result.chosen || local || result.providerTranslation;
  result.lemma ||= note.lemma;
  result.partOfSpeech ||= note.partOfSpeech;
  result.synonyms = [...new Set([...note.synonyms, ...(result.synonyms || [])])];
  return { note, choices, local };
}

export function senseTools(
  insight: ReturnType<typeof explainTerm>,
  result: CardResult,
  vi: boolean,
  change: (value: string) => void,
) {
  const { note, choices, local } = insight;
  if (!note.rationale && !note.structures.length && !note.examples.length && choices.length < 2) return;
  const details = document.createElement('details');
  details.className = 'sense-tools';
  const summary = document.createElement('summary');
  summary.textContent = local
    ? vi
      ? 'Vì sao chọn nghĩa này?'
      : 'Why this meaning?'
    : vi
      ? 'Cách dùng và nghĩa khác'
      : 'Usage and other meanings';
  details.append(summary);
  const line = (text: string) => {
    const p = document.createElement('p');
    p.textContent = text;
    details.append(p);
  };
  if (note.rationale) line(note.rationale);
  if (choices.length > 1) {
    const label = document.createElement('label');
    label.textContent = vi ? 'Nghĩa dùng khi lưu mới' : 'Meaning for a new save';
    const select = document.createElement('select');
    select.className = 'sense-choice';
    for (const value of choices) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent =
        (value === local
          ? vi
            ? 'Trong câu · '
            : 'In context · '
          : value === result.providerTranslation
            ? vi
              ? 'Dịch máy · '
              : 'Provider · '
            : '') + value;
      select.append(option);
    }
    select.value = result.translation;
    select.addEventListener('change', () => {
      result.chosen = result.translation = select.value;
      change(select.value);
    });
    label.append(select);
    details.append(label);
  }
  for (const structure of note.structures)
    line(
      structure.explanation === note.rationale ? structure.pattern : structure.pattern + ' · ' + structure.explanation,
    );
  for (const example of note.examples.slice(0, 2)) {
    line(example.text);
    line(example.translation);
  }
  return details;
}
