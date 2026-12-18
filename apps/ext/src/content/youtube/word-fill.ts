import type { YoutubePreferences } from '@vocamori/shared';

// The overlay and reading area use the same weights and media clock.
export function createWordFill(nodes: Iterable<HTMLElement>) {
  let total = 0;
  const words = Array.from(nodes, (node) => {
    const size = Math.max(2, Array.from(node.textContent ?? '').length);
    const start = total;
    total += size;
    return { node, start, size, fill: -1 };
  });
  return (progress: number, mode: YoutubePreferences['youtubeGuide']) => {
    const position = progress * total;
    for (const w of words) {
      const fraction = (position - w.start) / w.size;
      const fill =
        mode === 'off'
          ? 0
          : mode === 'line'
            ? 100
            : mode === 'word'
              ? fraction >= 0 && (fraction < 1 || (position === total && w === words.at(-1)))
                ? 100
                : 0
              : Math.round(100 * Math.max(0, Math.min(1, fraction)));
      if (w.fill !== fill) {
        w.node.style.setProperty('--read', fill + '%');
        w.fill = fill;
      }
    }
  };
}
