import type { Span } from '../../../src/index.ts';
import { analyze as clause, type Trace } from '../../clause/engine/index.ts';
import type { Passage } from '../../shared/passage.ts';
import { collect, families } from './candidates.ts';
import { evidenceFor, lexicalAnnotation } from './morphology.ts';
import { render } from './render.ts';
import { resolve } from './resolve.ts';
import type { Arm, Cue, Evidence, Rules, Run } from './types.ts';
import { used } from './used.ts';
import { perfect } from './perfect.ts';
import { discourse } from './discourse.ts';

const competition: Rules = { used, perfect, as: discourse, way: discourse, contrast: discourse };
type Options = {
  rules?: Rules;
  evidenceFor?: (p: Passage, sentence: number) => Evidence[][];
};

function occurrence({ sentence, trigger, family }: Omit<Cue, 'i'>) {
  return [sentence, trigger.start, trigger.end, family].join('/');
}

function frozenOccurrence(p: Passage, t: Trace) {
  const family = families.get(t.conceptId);
  if (!family || !t.spans.length) return;
  const { sentence } = t;
  if (t.conceptId !== 'be-used-to') return occurrence({ family, sentence, trigger: t.trigger });

  // Clause anchors familiarity on be. Find the governed used in the actual
  // predicate span, skipping an intervening subject in an inverted clause.
  const last = t.spans.at(-1)!;
  const trigger = p.tokens[sentence].find(
    (token, i, tokens) =>
      token.start >= last.start && token.end <= last.end && token.word === 'used' && tokens[i + 1]?.word === 'to',
  );
  if (trigger) return occurrence({ family, sentence, trigger });
}

export function analyze(p: Passage, arm: Arm, options: Options = {}): Run {
  if (arm === 'L') return { notes: clause(p).notes, choices: [] };
  const cues = collect(p);
  const source = arm === 'M' || arm === 'DM' ? (options.evidenceFor ?? evidenceFor) : undefined;
  const evidence = p.tokens.map((tokens, sentence) => {
    const signals = source?.(p, sentence);
    return signals?.length === tokens.length ? signals : tokens.map(() => []);
  });
  const lexical = clause(p, undefined, { trace: true });
  const augmented = evidence.some((sentence) => sentence.some((tags) => tags.length))
    ? clause(p, evidence.map(lexicalAnnotation), { trace: true })
    : undefined;
  // Preserve all four out-of-scope concepts from the exact unannotated run.
  const baseline = augmented
    ? {
        notes: [
          ...lexical.notes.filter((n) => !families.has(n.conceptId)),
          ...augmented.notes.filter((n) => families.has(n.conceptId)),
        ],
        traces: augmented.traces,
      }
    : lexical;
  const rules = options.rules ?? competition;
  const run: Run = { notes: [], choices: [] };
  const replaced = new Set<string>();
  for (const cue of cues) {
    const { family, sentence } = cue;
    const rule = arm !== 'M' && family !== 'turn' ? rules[family] : undefined;
    if (!rule) continue;
    const readings = rule(p, cue, evidence[sentence]);
    if (!readings.length) continue;
    const choice = resolve(cue, readings);
    replaced.add(occurrence(cue));
    run.choices.push(choice);
    const note = render(p, choice);
    if (note) run.notes.push(note);
    else if (readings.find((r) => r.sense === choice.selected)?.conceptId)
      choice.spanError = 'unsafe or incomplete highlight';
  }

  // Clause stores the very same spans array on its trace and its note.
  // Identity preserves unrelated notes even when their highlights overlap.
  const removed = new Set<Span[]>();
  for (const t of baseline.traces) {
    const key = frozenOccurrence(p, t);
    if (key && replaced.has(key)) removed.add(t.spans);
  }
  run.notes.push(...baseline.notes.filter((n) => !removed.has(n.spans)));
  run.notes.sort((a, b) => a.spans[0].start - b.spans[0].start);
  return run;
}
