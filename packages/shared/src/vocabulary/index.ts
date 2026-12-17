/**
 * @vocamori/shared/vocabulary — Deck Normalization, Word Identity & Legacy Migration
 */

import { DEFAULT_DECK_NAME } from '../constants/index.ts';
import { isRecord } from '../utils/index.ts';
import type { SavedWord } from '../types/index.ts';

export { DEFAULT_DECK_NAME };

export type WordSaveState = 'idle' | 'saving' | 'saved' | 'pending';

/** POST /api/words acknowledges the number of distinct lexical identities. */
export function confirmsWordSave(result: unknown, expected = 1): boolean {
  return isRecord(result) && expected > 0 && result.saved === expected;
}

/** Canonical case-insensitive NFC key for comparing vocabulary words. */
export function wordKey(word: unknown): string {
  return String(word || '')
    .normalize('NFC')
    .toLocaleLowerCase();
}

/** Resolve the deck name of a vocabulary record, defaulting to "My words". */
export function deckOf(word: { deck?: string | null } | null | undefined): string {
  const raw = typeof word?.deck === 'string' ? word.deck.normalize('NFC').trim() : '';
  return !raw || wordKey(raw) === wordKey(DEFAULT_DECK_NAME) ? DEFAULT_DECK_NAME : raw;
}

/** Merge configured deck names and word decks into a deduplicated, case-insensitive ordered list starting with "My words". */
export function libraryDecks(
  configuredDecks: readonly string[],
  words: ReadonlyArray<{ deck?: string | null }>,
): string[] {
  const names = [DEFAULT_DECK_NAME, ...(configuredDecks || []), ...(words || []).map(deckOf)];
  return [
    ...new Map(
      names
        .filter((name) => typeof name === 'string' && name.trim())
        .map((name) => {
          const cleaned = name.normalize('NFC').trim();
          const key = cleaned.toLocaleLowerCase();
          return [key, key === wordKey(DEFAULT_DECK_NAME) ? DEFAULT_DECK_NAME : cleaned] as const;
        }),
    ).values(),
  ];
}

/** Match the preferred name against available Decks, including legacy casing. */
export function resolveSaveDeck(decks: readonly string[], preferred: unknown): string {
  const key = wordKey(deckOf({ deck: typeof preferred === 'string' ? preferred : undefined }));
  return decks.find((deck) => wordKey(deck) === key) ?? DEFAULT_DECK_NAME;
}

/** Normalize legacy `vocabularyBooks` / `vocabularyDesks` and `activeBook` / `activeDesk` keys into `vocabularyDecks` and `activeDeck`. */
export function normalizeLegacyDeckSettings(value: Record<string, unknown>): Record<string, unknown> {
  const settings = { ...value };
  if (!('vocabularyDecks' in settings)) {
    if ('vocabularyDesks' in settings) settings.vocabularyDecks = settings.vocabularyDesks;
    else if ('vocabularyBooks' in settings) settings.vocabularyDecks = settings.vocabularyBooks;
  }
  if (!('activeDeck' in settings)) {
    if ('activeDesk' in settings) settings.activeDeck = settings.activeDesk;
    else if ('activeBook' in settings) settings.activeDeck = settings.activeBook;
  }
  delete settings.vocabularyDesks;
  delete settings.vocabularyBooks;
  delete settings.activeDesk;
  delete settings.activeBook;
  return settings;
}

/** Normalize a legacy saved word record (`book` or `desk` property -> `deck`). */
export function normalizeLegacyWordRecord<T extends Record<string, unknown>>(value: T): T {
  const word = { ...value } as Record<string, unknown>;
  if (!('deck' in word)) {
    if ('desk' in word) word.deck = word.desk;
    else if ('book' in word) word.deck = word.book;
  }
  delete word.book;
  delete word.desk;
  return word as T;
}

/** Migrate an array of legacy word objects in storage. */
export function migrateLegacyWords(value: unknown): SavedWord[] | unknown {
  if (!Array.isArray(value)) return value;
  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return normalizeLegacyWordRecord(item as Record<string, unknown>);
  });
}
