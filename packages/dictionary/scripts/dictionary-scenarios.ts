// End-to-end lexical probes for local snapshots. Never use the checks as input
// to the importer. A matching text is only a regression check, not POS sign-off.
import { createReader, type Direction } from '../src/snapshot.ts';
import { senseFields, type DictionarySense } from '@vocamori/shared';

export function lexicalScenarios(directory: string, version: string) {
  const reader = createReader(directory, version);
  const results: Record<string, boolean> = {};
  function query(direction: Direction, word: string) {
    return reader.lookup(direction, word);
  }
  const en = (word: string) => query('en-vi', word);
  const vi = (word: string) => query('vi-en', word);
  const contains = (rows: DictionarySense[], group: string, phrase: string) =>
    rows.some((s) => s.group === group && s.text.toLowerCase().includes(phrase));
  try {
    for (const [word, lemma] of Object.entries({
      running: 'run',
      worked: 'work',
      studies: 'study',
      went: 'go',
      eaten: 'eat',
      companies: 'company',
      children: 'child',
      better: 'good',
      best: 'good',
      colour: 'color',
      "don't": 'do not',
    })) {
      results[word + ' → ' + lemma] = en(word).some((s) => s.lemma === lemma);
    }
    const running = en('running');
    results['running as noun and verb'] =
      running.some((s) => s.lemma === 'running' && s.group === 'n') &&
      running.some((s) => {
        const selected = senseFields(s, 'running');
        return (
          selected.lemma === 'run' &&
          selected.partOfSpeech === 'verb' &&
          selected.translation.toLowerCase().includes('chạy')
        );
      });
    const saw = en('saw');
    results['saw as tool and past tense'] =
      saw.some((s) => s.lemma === 'saw' && s.group === 'n') && saw.some((s) => s.lemma === 'see' && s.group === 'v');
    results['light noun'] = contains(en('LIGHT'), 'n', 'ánh sáng');
    results['đá noun and verb'] = contains(vi('đá'), 'n', 'stone') && contains(vi('đá'), 'v', 'kick');
    results['phát triển decomposed phrase'] = contains(vi('PHÁT  TRIỂN'), 'v', 'develop');
    results['công ty spelling variants'] = ['công ty', 'công ti'].every((word) => contains(vi(word), 'n', 'company'));
    for (const word of ['new', 'eat', 'problem', 'made', 'came', 'things', 'days'])
      results[word + ' has senses'] = en(word).length > 0;
    return results;
  } finally {
    reader.close();
  }
}
