import type { SavedWord } from "../../shared/types";

export function wordKey(word: unknown): string {
  return String(word || "").normalize("NFC").toLocaleLowerCase();
}

export function bookOf(word: Pick<SavedWord, "book">): string {
  return word.book || "My words";
}

export function libraryBooks(configuredBooks: string[], words: SavedWord[]): string[] {
  const names = ["My words", ...configuredBooks, ...words.map(bookOf)];
  return [...new Map(names.filter(name => typeof name === "string" && name.trim())
    .map(name => [name.toLocaleLowerCase(), name])).values()];
}
