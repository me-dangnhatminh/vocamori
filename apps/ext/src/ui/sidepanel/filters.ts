import type { UiLanguage } from '@vocamori/shared';

export type VocabularyScope = 'library' | 'page' | 'due';

export interface VocabularyFilters {
  scope: VocabularyScope;
  search: string;
  counts: Record<VocabularyScope, number>;
  language: UiLanguage;
  empty: { title: string; hint?: string; hidden: boolean };
}

export const initialVocabularyFilters: VocabularyFilters = {
  scope: 'library',
  search: '',
  counts: { library: 0, page: 0, due: 0 },
  language: 'en',
  empty: { title: 'Loading saved words…', hidden: false },
};
