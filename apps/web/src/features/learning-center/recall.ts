export function maskWordInContext(word: string, context: string): string | null {
  const needle = word.normalize("NFC").toLocaleLowerCase();
  const normalized = context.normalize("NFC");
  const lower = normalized.toLocaleLowerCase();
  if (!needle) return null;
  let index = lower.indexOf(needle);
  while (index !== -1) {
    const before = normalized[index - 1] || "";
    const after = normalized[index + needle.length] || "";
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) {
      return `${normalized.slice(0, index)}_____${normalized.slice(index + needle.length)}`;
    }
    index = lower.indexOf(needle, index + needle.length);
  }
  return null;
}
