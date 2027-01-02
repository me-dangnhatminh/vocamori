import type { Span } from '../../../src/index.ts';
import { analyze as clause, type Trace } from '../../clause/engine/index.ts';
import type { Passage } from '../../pattern/model.ts';
import { collect, families } from './candidates.ts';
import { render } from './render.ts';
import { resolve } from './resolve.ts';
import type { Arm, Cue, Evidence, Rules, Run } from './types.ts';
import { used } from './used.ts';

const competition: Rules = { used };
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
  const baseline = clause(p, undefined, { trace: true });
  const rules = options.rules ?? competition;
  const run: Run = { notes: [], choices: [] };
  const replaced = new Set<string>();
  const evidence: Evidence[][][] = [];
  for (const cue of cues) {
    const { family, sentence } = cue;
    const rule = arm !== 'M' && family !== 'turn' ? rules[family] : undefined;
    if (!rule) continue;
    const signals = (evidence[sentence] ??=
      (arm === 'DM' && options.evidenceFor?.(p, sentence)) || p.tokens[sentence].map(() => []));
    const readings = rule(p, cue, signals);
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
