export interface LookupHints {
  irregular: Readonly<Record<string, string>>;
  silentE: ReadonlySet<string>;
}
/** Generate candidate English base forms (lemmas) for dictionary lookup fallback. */
export function deriveLemmaCandidates(word: string, hints?: LookupHints): string[] {
  const lower = word.toLowerCase();
  const candidates = new Set<string>([word, lower]);
  const irregular = hints && Object.hasOwn(hints.irregular, lower) ? hints.irregular[lower] : undefined;
  if (irregular) candidates.add(irregular);
  if (lower.length > 4) {
    if (lower.endsWith('ies')) candidates.add(lower.slice(0, -3) + 'y');
    if (lower.endsWith('ves')) {
      candidates.add(lower.slice(0, -3) + 'f');
      candidates.add(lower.slice(0, -3) + 'fe');
    }
    if (lower.endsWith('ing') && lower.length > 5) {
      const stem = lower.slice(0, -3);
      if (hints?.silentE.has(stem)) candidates.add(stem + 'e');
      candidates.add(stem);
      candidates.add(stem + 'e');
      if (/(.)\1$/.test(stem)) candidates.add(stem.slice(0, -1));
    }
    if (lower.endsWith('ed') && lower.length > 4) {
      const stem = lower.slice(0, -2);
      if (hints?.silentE.has(stem)) candidates.add(stem + 'e');
      candidates.add(stem);
      candidates.add(lower.slice(0, -1));
      if (/(.)\1$/.test(stem)) candidates.add(stem.slice(0, -1));
    }
    if (lower.endsWith('ly') && lower.length > 4) {
      candidates.add(lower.slice(0, -2));
      if (lower.endsWith('ily')) candidates.add(lower.slice(0, -3) + 'y');
    }
    if (lower.endsWith('es')) candidates.add(lower.slice(0, -2));
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && lower.length > 3) {
    candidates.add(lower.slice(0, -1));
  }
  return [...candidates].filter(Boolean);
}

/** Deterministic English word lemmatizer shared by vocabulary indexing and text analysis. */
export function lemmatizeEnglishWord(raw: string): string {
  const word = raw.toLowerCase().replace(/[^a-z'-]/g, '');
  if (word.length <= 3) return word;
  const candidates = new Set(deriveLemmaCandidates(word));
  const pick = (candidate: string) => (candidates.has(candidate) ? candidate : word);
  if (word.endsWith('ies') && word.length > 4) return pick(word.slice(0, -3) + 'y');
  if (word.endsWith('ves') && word.length > 4) return pick(word.slice(0, -3) + 'f');
  if (word.endsWith('ing') && word.length > 5) {
    const stem = word.slice(0, -3);
    return pick(/(.)\1$/.test(stem) ? stem.slice(0, -1) : stem);
  }
  if (word.endsWith('ed') && word.length > 4) {
    const stem = word.slice(0, -2);
    return pick(/(.)\1$/.test(stem) ? stem.slice(0, -1) : stem);
  }
  if (word.endsWith('es') && /(sh|ch|x|s|z)es$/.test(word)) return pick(word.slice(0, -2));
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
    return pick(word.slice(0, -1));
  }
  return word;
}
