import type { Note } from '../../../src/index.ts';
import type { Annotation, Passage } from '../../shared/passage.ts';
import { analyze as contextual, type Stage } from '../../contextual/engine/index.ts';
import { perfect } from '../../contextual/engine/auxiliary.ts';
import { byTrigger, Candidate, Sentence, type Parsed } from '../../contextual/engine/context.ts';
import templates from '../../contextual/engine/templates.json';
import { Cue, type Trace } from './roles.ts';
import { selectPerfect } from './perfect.ts';
import { selectPurpose } from './purpose.ts';
import { build } from './spans.ts';

export type { Stage, Trace };
type Options = { trace?: boolean; signals?: boolean; stage?: Stage };

function valid(annotation: Annotation | undefined, size: number): Parsed | undefined {
  if (!annotation || 'error' in annotation) return;
  const { tags, relations } = annotation;
  if (!relations || !tags || tags.length !== size || relations.length !== size) return;
  for (let i = 0; i < size; i++) {
    const head = relations[i]?.head;
    if (!tags[i]?.pos || !tags[i]?.tag || !relations[i]?.dep || !Number.isInteger(head) || !tags[head]) return;
  }
  return { tags, relations };
}

function render(x: Cue, phrase: string, pattern?: string) {
  const { id, roles: r } = x;
  const variables: Record<string, string> = { phrase };
  let template = pattern ? 'pattern.' + id : id;
  let body = pattern ?? templates.notes[id];
  if (!pattern && id === 'purpose' && r.negative) {
    template = 'purpose.negative';
    body = templates.notes['purpose.negative'];
  }
  if (!pattern && id === 'present-perfect') {
    const focus: Record<string, string> = templates.focus;
    const form = r.question ? r.wh || 'polar' : r.negative ? 'negative' : 'statement';
    variables.focus = focus[form] + (r.question && r.negative ? ' ' + focus.negatedQuestion : '');
    x.evidence('context', 'perfect', form + (r.negative ? ' with negation' : ''), []);
  }
  return { template, variables, explanation: body.replace(/\{(\w+)\}/g, (_, k) => variables[k]) };
}

const other = (n: { conceptId: string }) => n.conceptId !== 'purpose' && n.conceptId !== 'present-perfect';
export function analyze(
  passage: Passage,
  annotations?: Annotation[],
  options: Options = {},
): { notes: Note[]; traces: Trace[]; fallback?: string } {
  const active = options.signals === false ? undefined : annotations;
  const stage = options.stage ?? 'explain';
  // Use the original trace to match the exact trigger even when several occurrences overlap.
  const frozen = contextual(passage, active, { trace: options.trace || stage === 'sense' });
  const notes = frozen.notes.filter(other);
  const traces: Trace[] = options.trace ? frozen.traces.filter(other) : [];

  for (const [sentence, tokens] of passage.tokens.entries()) {
    const c = new Sentence(tokens, valid(active?.[sentence], tokens.length));
    for (const [i, t] of tokens.entries())
      for (const rule of byTrigger.get(t.word) ?? []) {
        const id = rule.conceptId;
        if (id !== 'purpose' && id !== 'present-perfect') continue;
        const x = new Cue(c, i, id, sentence, !!options.trace);
        if (x.trace) traces.push(x.trace);
        const selected =
          id === 'purpose'
            ? selectPurpose(x)
            : selectPerfect(x, !!perfect(new Candidate(c, i, 'present-perfect-continuous', sentence, false)));
        if (!selected) continue;
        const old =
          stage === 'sense'
            ? frozen.traces.find((n) => n.conceptId === id && n.trigger.start === t.start && n.sense)
            : undefined;
        const bounds =
          stage === 'sense'
            ? {
                spans: old?.spans ?? [c.span(i)],
                boundary: old ? 'contextual span' : 'no contextual match, trigger only',
              }
            : build(x);
        if (!bounds) {
          const spanError = 'unsafe or incomplete complement';
          if (x.trace) Object.assign(x.trace, { failure: 'span', spanError, boundary: spanError });
          continue;
        }
        const { spans } = bounds;
        const phrase = spans.map((s) => passage.text.slice(s.start, s.end)).join(' … ');
        const rendered = render(x, phrase, stage === 'explain' ? undefined : rule.explanation);
        if (x.trace) Object.assign(x.trace, bounds, rendered);
        notes.push({ conceptId: id, pattern: rule.pattern, spans, explanation: rendered.explanation });
      }
  }
  traces.sort((a, b) => a.trigger.start - b.trigger.start || Number(other(a)) - Number(other(b)));
  notes.sort((a, b) => a.spans[0].start - b.spans[0].start);
  return { notes, traces, ...(frozen.fallback ? { fallback: frozen.fallback } : {}) };
}
