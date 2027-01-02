import type { Note, Span } from '../../../src/index.ts';
import type { Passage } from '../../shared/passage.ts';

export type Arm = 'L' | 'D' | 'M' | 'DM';
export type Family = 'used' | 'perfect' | 'way' | 'as' | 'contrast' | 'turn';
export type Cue = { sentence: number; trigger: Span; family: Family; i: number };
export type Evidence = { lemma: string; pos: string; source: string };

// Sentence-local token indices, inclusive. For inversion, resume starts the second range.
export type Form = {
  start: number;
  end: number;
  resume?: number;
  question?: boolean;
  negative?: boolean;
  wh?: string;
  concession?: boolean;
};

export type Reading = {
  sense: string;
  conceptId: string | null;
  support: string[];
  against: string[];
  form?: Form;
};
export type Choice = { cue: Cue; readings: Reading[]; selected: string | null; reason: string; spanError?: string };
export type Run = { notes: Note[]; choices: Choice[] };
export type Rule = (p: Passage, cue: Cue, evidence: Evidence[][]) => Reading[];
export type Rules = Partial<Record<Family, Rule>>;
