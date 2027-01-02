import type { Note, Span } from '../../../src/index.ts';
import { Context } from '../../../src/tokens.ts';
import { detectors } from '../../../src/rules.ts';
import type { Annotation, Failure, Passage } from '../../shared/passage.ts';
import { Candidate, Sentence, byTrigger, type Concept, type Parsed, type Reading, type Trace } from './context.ts';
import { familiar, habit, passive, perfect } from './auxiliary.ts';
import { degree, purpose } from './infinitives.ts';
import { change, contrast, existence, manner, temporal } from './clauses.ts';
import templates from './templates.json';

export type { Trace };
export type Stage = 'sense' | 'span' | 'explain';
type Options = { trace?: boolean; signals?: boolean; stage?: Stage };
const select: Record<Concept, (x: Candidate) => Reading | undefined> = {
  existential: existence,
  'present-perfect': perfect,
  'present-perfect-continuous': perfect,
  'as-time': temporal,
  'turn-change': change,
  purpose,
  contrast,
  manner,
  'used-to': habit,
  'be-used-to': familiar,
  'modal-passive': passive,
  'too-to': degree,
};

function boundaries(x: Candidate, r: Reading, stage: Stage): Span[] {
  const { c, i, id, trace } = x;
  if (stage === 'sense') {
    const original = detectors[id](new Context(c.tokens, c.lex), i);
    if (original) {
      if (trace) trace.boundary = 'pattern span';
      return original.spans;
    }
    // Newly licensed readings can lack an old span. Keep only the matched trigger.
    if (trace) trace.boundary = 'no pattern match, trigger only';
    return [c.span(i)];
  }
  if (trace) trace.boundary = r.boundary + (r.resume ? ', split around inverted subject' : '');
  return r.resume ? [c.span(r.start), c.span(r.resume, r.end)] : [c.span(r.start, r.end)];
}

function explain(x: Candidate, r: Reading, phrase: string) {
  const { id, c, i } = x;
  const variables: Record<string, string> = { phrase };
  let key: string = id;
  if (id.startsWith('present-perfect')) {
    const focus: Record<string, string> = templates.focus;
    const wh = c.wh(i);
    const form = r.question
      ? wh || (id === 'present-perfect' ? 'polar' : 'ongoing')
      : r.negative
        ? 'negative'
        : id === 'present-perfect'
          ? 'statement'
          : 'duration';
    variables.focus = focus[form] + (r.question && r.negative ? ' ' + focus.negatedQuestion : '');
    x.evidence('context', r.sense, form + (r.negative ? ' with negation' : ''), []);
  } else if (id === 'existential') {
    variables.mode = r.question ? 'hỏi về' : r.negative ? 'phủ định' : 'cho biết';
  } else if (id === 'modal-passive') {
    const w = c.at(i);
    variables.modal = /^must/.test(w)
      ? r.negative
        ? 'sự cấm đoán'
        : 'sự cần thiết'
      : /^(?:shall|will|would|won|\x27ll|\x27d)/.test(w)
        ? r.negative
          ? 'dự đoán phủ định'
          : 'dự đoán hoặc ý định'
        : /^should/.test(w)
          ? r.negative
            ? 'lời khuyên không làm điều đó'
            : 'lời khuyên hoặc điều được kỳ vọng'
          : r.negative
            ? 'khả năng hoặc sự cho phép ở dạng phủ định'
            : 'khả năng hoặc sự cho phép';
  } else {
    const suffix =
      r.sense === 'concession'
        ? 'concession'
        : r.question
          ? r.negative
            ? 'negativeQuestion'
            : 'question'
          : r.negative
            ? 'negative'
            : '';
    if (Object.hasOwn(templates.notes, id + '.' + suffix)) key += '.' + suffix;
  }
  return { template: key, variables, body: templates.notes[key as keyof typeof templates.notes] };
}

function check(annotation: Annotation | undefined, size: number): Parsed | Failure {
  if (!annotation) return 'missing';
  if ('error' in annotation) return annotation.error;
  const { tags, relations } = annotation;
  if (!tags || !relations) return 'missing';
  if (tags.length !== size || relations.length !== size) return 'alignment';
  for (let j = 0; j < size; j++) {
    const head = relations[j]?.head;
    if (!tags[j]?.pos || !tags[j]?.tag || !relations[j]?.dep || !Number.isInteger(head) || !tags[head])
      return 'missing';
  }
  return { tags, relations };
}

export function analyze(
  passage: Passage,
  annotations?: Annotation[],
  options: Options = {},
): { notes: Note[]; traces: Trace[]; fallback?: string } {
  const notes: Note[] = [],
    traces: Trace[] = [],
    failures: Failure[] = [];
  const stage = options.stage ?? 'explain';
  for (const [sentence, tokens] of passage.tokens.entries()) {
    const signal = annotations && options.signals !== false ? check(annotations[sentence], tokens.length) : undefined;
    if (typeof signal === 'string') failures.push(signal);
    const c = new Sentence(tokens, typeof signal === 'string' ? undefined : signal);
    for (const [i, t] of tokens.entries()) {
      for (const rule of byTrigger.get(t.word) ?? []) {
        const id = rule.conceptId as Concept;
        if (
          (id === 'manner' && c.at(i + 1) !== 'way') ||
          (id === 'be-used-to' && !tokens.slice(i + 1, i + 15).some((t) => t.word === 'used'))
        )
          continue;
        const x = new Candidate(c, i, id, sentence, !!options.trace);
        if (x.trace) traces.push(x.trace);
        const result = select[id](x);
        if (!result) continue;
        const spans = boundaries(x, result, stage);
        const phrase = spans.map((s) => passage.text.slice(s.start, s.end)).join(' … ');
        const { template, variables, body } =
          stage === 'explain'
            ? explain(x, result, phrase)
            : { template: 'pattern.' + id, variables: { phrase } as Record<string, string>, body: rule.explanation };
        const explanation = body.replace(/\{(\w+)\}/g, (_, k) => variables[k]);
        if (x.trace) Object.assign(x.trace, { template, variables, explanation, spans });
        notes.push({ conceptId: id, pattern: rule.pattern, spans, explanation });
      }
    }
  }
  notes.sort((a, b) => a.spans[0].start - b.spans[0].start);
  return { notes, traces, ...(failures.length ? { fallback: failures.join(',') } : {}) };
}
