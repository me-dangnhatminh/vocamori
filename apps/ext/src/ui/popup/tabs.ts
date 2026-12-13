export function mountPopupTabs(root: Document, options?: AddEventListenerOptions) {
  root.querySelectorAll<HTMLElement>('[data-popup-tab]').forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const target = btn.dataset.popupTab;
        root.querySelectorAll<HTMLElement>('[data-popup-tab]').forEach((tab) => {
          const active = tab.dataset.popupTab === target;
          tab.classList.toggle('active', active);
          tab.setAttribute('aria-selected', String(active));
          tab.tabIndex = active ? 0 : -1;
        });
        root.querySelectorAll<HTMLElement>('[data-popup-view]').forEach((view) => {
          view.hidden = view.dataset.popupView !== target;
        });
      },
      options,
    );
  });

  root.querySelector<HTMLElement>('.popup-tabs')?.addEventListener(
    'keydown',
    (event) => {
      const tabs = Array.from(root.querySelectorAll<HTMLElement>('[data-popup-tab]'));
      const current = tabs.indexOf(root.activeElement as HTMLElement);
      if (current < 0 || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[index]?.click();
      tabs[index]?.focus();
    },
    options,
  );
}
