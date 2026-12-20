/** The rail is horizontal on narrow panels and vertical alongside wider content. */
export function mountPanelTabs(
  root: Document,
  narrow: MediaQueryList,
  onActivate: (tab: string) => void,
  signal: AbortSignal,
  beforeActivate: () => void,
) {
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('.rail-button'));
  const panels = root.querySelectorAll<HTMLElement>('[data-panel]');
  const nav = root.querySelector<HTMLElement>('.rail-nav')!;
  function activate(name = 'vocabulary') {
    beforeActivate();
    for (const button of tabs) {
      const active = button.dataset.tab === name;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.panel !== name;
    });
    onActivate(name);
  }
  tabs.forEach((button) =>
    button.addEventListener(
      'click',
      (event) => {
        activate(button.dataset.tab);
        if (!event.detail) root.getElementById(button.getAttribute('aria-controls') || '')?.focus();
      },
      { signal },
    ),
  );
  const orient = () => nav.setAttribute('aria-orientation', narrow.matches ? 'horizontal' : 'vertical');
  orient();
  narrow.addEventListener('change', orient, { signal });
  nav.addEventListener(
    'keydown',
    (event) => {
      const current = tabs.indexOf(root.activeElement as HTMLButtonElement);
      if (current < 0) return;
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : event.key === 'ArrowUp' || (narrow.matches && event.key === 'ArrowLeft')
              ? (current + tabs.length - 1) % tabs.length
              : event.key === 'ArrowDown' || (narrow.matches && event.key === 'ArrowRight')
                ? (current + 1) % tabs.length
                : -1;
      if (next < 0) return;
      event.preventDefault();
      const button = tabs[next]!;
      activate(button.dataset.tab);
      button.focus();
    },
    { signal },
  );
  return activate;
}
