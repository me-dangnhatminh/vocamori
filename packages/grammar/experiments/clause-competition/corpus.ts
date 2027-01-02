import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import rules from '../../data/en/rules.json';
import { normalize, sentences, type Span } from '../../src/tokens.ts';
import type { Item } from '../clause/evaluation/protocol.ts';

export type Issue = {
  id: string;
  span: Span;
  reason:
    | 'invalid-text'
    | 'invalid-span'
    | 'token-boundary'
    | 'missing-trigger'
    | 'invalid-trigger'
    | 'trigger-outside-highlight'
    | 'unexpected-highlight';
};

const triggers = new Map(rules.map(({ conceptId, triggers }) => [conceptId, new Set(triggers.split(' '))]));

export function labelTokens(text: string) {
  // Keep the tokenizer's auxiliary splits, including the original apostrophe offset.
  const tokens = [...sentences(text)].flat();
  // Nouns keep the suffix in one token. Accept the suffix as an auxiliary
  // only when the current rule licenses it, without changing the detector.
  const suffixes = tokens.flatMap(({ word, end }) => {
    const suffix = /.+?('(?:s|ve|ll|d|re))$/.exec(word)?.[1];
    return suffix ? [{ word: suffix, start: end - suffix.length, end }] : [];
  });
  return { tokens, suffixes };
}

export function auditLabels(rows: Item[]): Issue[] {
  const issues: Issue[] = [];
  for (const { id, text, expected } of rows) {
    const whole = { start: 0, end: text.length };
    const flag = (span: Span, reason: Issue['reason']) => issues.push({ id, span, reason });
    if (!text || text !== normalize(text) || text.length > 2000) {
      flag(whole, 'invalid-text');
      continue;
    }
    const { tokens, suffixes } = labelTokens(text);
    const ends = new Set(tokens.map((token) => token.end));
    for (const { conceptId, spans, trigger } of expected) {
      const words = triggers.get(conceptId);
      const candidates = tokens.concat(suffixes.filter((s) => words?.has(s.word)));
      const starts = new Map(candidates.map((token) => [token.start, token.end]));
      let previous = 0;
      let valid = spans.length > 0;
      if (!valid) flag(whole, 'invalid-span');
      for (const span of spans) {
        const { start, end } = span;
        if (
          !Number.isInteger(start) ||
          !Number.isInteger(end) ||
          start < previous ||
          start >= end ||
          end > text.length
        ) {
          flag(span, 'invalid-span');
          valid = false;
        } else if (!starts.has(start) || !ends.has(end)) {
          flag(span, 'token-boundary');
          valid = false;
        }
        previous = end;
      }
      const inside = (s: Span) => spans.some(({ start, end }) => start <= s.start && s.end <= end);
      const matches = ({ start, end }: Span) => words?.has(text.slice(start, end).toLowerCase().replaceAll('’', "'"));
      const correctStart = (s: Span) => !/^['’]/.test(text.slice(s.start, s.end)) || spans[0]?.start === s.start;
      if (!trigger) {
        flag(spans[0] ?? whole, 'missing-trigger');
        // Legacy labels have no independent trigger. Check the extract without inventing one.
        if (valid && !candidates.some((token) => inside(token) && matches(token) && correctStart(token)))
          flag(spans[0], 'unexpected-highlight');
      } else if (starts.get(trigger.start) !== trigger.end || !matches(trigger)) {
        flag(trigger, 'invalid-trigger');
      } else if (valid && !inside(trigger)) flag(trigger, 'trigger-outside-highlight');
      else if (valid && !correctStart(trigger)) flag(spans[0], 'unexpected-highlight');
    }
  }
  return issues;
}

if (import.meta.main && ['audit', 'lock', 'run', 'confirm'].includes(process.argv[2])) {
  const { intake } = await import('./intake.ts');
  intake(process.argv[2], process.argv[3], process.argv[4], process.argv[5]);
} else if (import.meta.main) {
  const root = resolve(import.meta.dirname, '../../../..');
  const files = process.argv.slice(2);
  const history = [
    'packages/grammar/tests/development.json',
    'packages/grammar/evaluation/cases.json',
    'packages/grammar/evaluation/passages.json',
    '.tmp/grammar-pattern/cases.json',
    '.tmp/grammar-pattern/passages.json',
    '.tmp/grammar-contextual/answers.json',
  ];
  const reports = (files.length ? files : history).map((file) => {
    const rows: Item[] = JSON.parse(readFileSync(files.length ? file : resolve(root, file), 'utf8'));
    const issues = auditLabels(rows);
    return {
      file,
      rows: rows.length,
      labels: rows.reduce((sum, row) => sum + row.expected.length, 0),
      missingTriggers: issues.filter((issue) => issue.reason === 'missing-trigger').length,
      review: issues.filter((issue) => issue.reason !== 'missing-trigger'),
    };
  });
  console.log(JSON.stringify(reports, null, 2));
}
