import type { SavedWord } from "../../shared/types";

export function wordKey(word: unknown): string {
  return String(word || "").normalize("NFC").toLocaleLowerCase();
}

export function deckOf(word: Pick<SavedWord, "deck">): string {
  return word.deck || "My words";
}

export function libraryDecks(configuredDecks: string[], words: SavedWord[]): string[] {
  const names = ["My words", ...configuredDecks, ...words.map(deckOf)];
  return [...new Map(names.filter(name => typeof name === "string" && name.trim())
    .map(name => [name.toLocaleLowerCase(), name])).values()];
}
