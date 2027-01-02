import { isWord } from '../../../src/tokens.ts';
import type { Note } from '../../../src/index.ts';
import { byTrigger, Sentence } from '../../contextual/engine/context.ts';
import templates from '../../contextual/engine/templates.json';
import type { Passage } from '../../shared/passage.ts';
import { families } from './candidates.ts';
import type { Choice, Form } from './types.ts';

function explain(id: string, sense: string, form: Form, phrase: string, c: Sentence) {
  const { question, negative } = form;
  const notes: Record<string, string> = templates.notes;
  if (id.startsWith('present-perfect')) {
    const focus: Record<string, string> = templates.focus;
    const continuous = id === 'present-perfect-continuous';
    const wh = form.wh ?? c.wh(form.start);
    const key = question
      ? wh || (continuous ? 'ongoing' : 'polar')
      : negative
        ? 'negative'
        : continuous
          ? 'duration'
          : 'statement';
    const detail = (focus[key] ?? focus.polar) + (question && negative ? ' ' + focus.negatedQuestion : '');
    return notes[id].replace('{focus}', detail).replace('{phrase}', () => phrase);
  }
  const suffix =
    form.concession || sense === 'concession'
      ? 'concession'
      : question
        ? negative
          ? 'negativeQuestion'
          : 'question'
        : negative
          ? 'negative'
          : '';
  return (notes[id + '.' + suffix] ?? notes[id]).replace('{phrase}', () => phrase);
}

export function render(p: Passage, choice: Choice): Note | null {
  const { cue, selected, readings } = choice;
  const reading = readings.find((r) => r.sense === selected);
  if (!reading?.conceptId) return null;
  const { conceptId, form, sense } = reading;
  const tokens = p.tokens[cue.sentence];
  if (!form || families.get(conceptId) !== cue.family || !tokens?.[cue.i]) return null;
  const trigger = tokens[cue.i];
  if (trigger.start !== cue.trigger.start || trigger.end !== cue.trigger.end) return null;
  const { start, end, resume } = form;
  if (conceptId !== 'be-used-to' && start !== cue.i) return null;
  if (!tokens[start] || !tokens[end] || start > cue.i || end < cue.i) return null;
  if (
    resume !== undefined &&
    (!tokens[resume] || resume <= start + 1 || resume > end || (cue.i > start && cue.i < resume))
  )
    return null;
  if (!isWord(tokens[end].word) || (resume !== undefined && !isWord(tokens[resume].word))) return null;
  if (resume !== undefined && cue.family !== 'perfect' && conceptId !== 'be-used-to') return null;
  if (
    conceptId === 'present-perfect-continuous' &&
    (!tokens[end].word.endsWith('ing') || !tokens.slice(resume ?? start + 1, end).some((t) => t.word === 'been'))
  )
    return null;
  if (cue.family !== 'contrast' && end <= cue.i) return null;
  if (cue.family === 'used' && (tokens[cue.i + 1]?.word !== 'to' || end < cue.i + 2)) return null;
  const anchor = conceptId === 'be-used-to' ? start : cue.i;
  const rule = byTrigger.get(tokens[anchor].word)?.find((r) => r.conceptId === conceptId);
  if (!rule) return null;
  const c = new Sentence(tokens);
  const spans = resume === undefined ? [c.span(start, end)] : [c.span(start), c.span(resume, end)];
  const phrase = spans.map((s) => p.text.slice(s.start, s.end)).join(' … ');
  return { conceptId, pattern: rule.pattern, spans, explanation: explain(conceptId, sense, form, phrase, c) };
}
