export type Anchor = Pick<DOMRect, 'left' | 'top' | 'bottom' | 'width'>;
type Size = Pick<DOMRect, 'width' | 'height'>;
const margin = 12;
const gap = 9;

// Use the rendered size (including wrapped translations). Where no side fits,
// minimize overlap with the reading line before considering distance.
export function selectionPosition(anchor: Anchor, card: Size, viewport: Size, preferAbove = false) {
  const { width, height } = card;
  const clamp = (n: number, max: number) => Math.max(margin, Math.min(n, max - margin));
  const right = anchor.left + anchor.width;
  const centerX = (anchor.left + right - width) / 2;
  const centerY = (anchor.top + anchor.bottom - height) / 2;
  const above = anchor.top - height - gap;
  const below = anchor.bottom + gap;
  const candidates = [
    [centerX, preferAbove ? above : below],
    [centerX, preferAbove ? below : above],
    [right + gap, centerY],
    [anchor.left - width - gap, centerY],
  ] as const;
  const positions = candidates.map(([x, y]) => {
    const left = clamp(x, viewport.width - width),
      top = clamp(y, viewport.height - height);
    const dx = Math.max(0, Math.min(right + gap, left + width) - Math.max(anchor.left - gap, left));
    const dy = Math.max(0, Math.min(anchor.bottom + gap, top + height) - Math.max(anchor.top - gap, top));
    return { left, top, overlap: dx * dy };
  });
  const { left, top } = positions.reduce((best, next) => (next.overlap < best.overlap ? next : best));
  return { left, top };
}

export function placeSelectionCard(card: HTMLElement, word: Anchor, caption?: HTMLElement) {
  const box = caption?.getBoundingClientRect();
  const player = box?.height ? document.getElementById('vocamori-extension-root')?.closest('#movie_player') : null;
  const controls = player?.querySelector('.ytp-chrome-bottom')?.getBoundingClientRect();
  const anchor = box?.height
    ? { left: word.left, width: word.width, top: box.top, bottom: Math.max(box.bottom, controls?.bottom ?? 0) }
    : word;
  const above = anchor.top - gap - margin;
  const below = innerHeight - anchor.bottom - gap - margin;
  const space = Math.floor(caption && above >= 200 ? above : Math.max(above, below));
  // Only constrain vertical growth when a useful reading area remains.
  const limit = space >= (caption ? 120 : 200) ? space + 'px' : '100vh';
  if (card.style.getPropertyValue?.('--available-height') !== limit)
    card.style.setProperty?.('--available-height', limit);
  const size = card.getBoundingClientRect?.();
  if (!size?.width || !size.height) return;
  const { left, top } = selectionPosition(anchor, size, { width: innerWidth, height: innerHeight }, Boolean(caption));
  card.style.left = left + 'px';
  card.style.top = top + 'px';
}
