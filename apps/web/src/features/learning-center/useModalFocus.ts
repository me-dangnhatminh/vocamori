'use client';

import { useEffect, useRef } from 'react';

/** Keeps keyboard focus in an open modal and restores the previous focus on close. */
export function useModalFocus(open: boolean, busy: boolean, close: () => void) {
  const modalRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ busy, close });
  stateRef.current = { busy, close };
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modal = modalRef.current;
    if (!modal) return;
    const focusable = () =>
      Array.from(
        modal.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0 && !element.closest('[hidden], [inert]'));
    const frame = window.requestAnimationFrame(() =>
      (modal.querySelector<HTMLElement>('[data-modal-initial-focus]') || focusable()[0] || modal).focus(),
    );
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !stateRef.current.busy) {
        event.preventDefault();
        stateRef.current.close();
        return;
      }
      if (event.key !== 'Tab') return;
      const elements = focusable();
      if (!elements.length) {
        event.preventDefault();
        modal.focus();
        return;
      }
      const first = elements[0]!;
      const last = elements[elements.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
  return modalRef;
}
