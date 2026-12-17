type DragState = { id: number; x: number; y: number; left: number; top: number };

export function makeDraggableCard(
  card: HTMLElement,
  viewport: () => { width: number; height: number },
  onMove?: () => void,
) {
  let drag: DragState | null = null;

  card.addEventListener('pointerdown', (event) => {
    const target = event.target as Element | null;
    if (
      event.button !== 0 ||
      !target?.closest('.long-head,.head,.hover-header') ||
      target.closest("button,a,input,select,textarea,[role='button']")
    )
      return;
    const rect = card.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
    card.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });

  card.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const bounds = viewport();
    onMove?.();
    const { width, height } = card.getBoundingClientRect();
    const maxLeft = Math.max(12, bounds.width - width - 12);
    const maxTop = Math.max(12, bounds.height - height - 12);
    card.style.left = Math.min(maxLeft, Math.max(12, drag.left + event.clientX - drag.x)) + 'px';
    card.style.top = Math.min(maxTop, Math.max(12, drag.top + event.clientY - drag.y)) + 'px';
  });

  const finish = (event: any) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    card.releasePointerCapture?.(event.pointerId);
  };
  card.addEventListener('pointerup', finish);
  card.addEventListener('pointercancel', finish);
  card.addEventListener('lostpointercapture', finish);
}
