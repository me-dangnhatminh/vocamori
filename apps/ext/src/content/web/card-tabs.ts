import { nextTab } from '@vocamori/learning-ui/card-model';

let sequence = 0;

export function cardTabs(
  label: string,
  entries: { label: string; panel: HTMLElement }[],
  onChange?: (index: number, event: Event) => void,
) {
  const nav = document.createElement('div');
  nav.className = 'vm-tabs';
  nav.setAttribute('role', 'tablist');
  nav.setAttribute('aria-label', label);
  const id = 'vm-tabs-' + ++sequence;
  const tabs = entries.map(({ label, panel }, index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = id + '-' + index;
    tab.textContent = label;
    panel.id = tab.id + '-panel';
    panel.tabIndex = 0;
    panel.classList.add('vm-panel');
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    tab.addEventListener('click', (event) => activate(index, event));
    tab.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      const next = nextTab(event.key, index, entries.length);
      if (next === undefined) return;
      event.preventDefault();
      activate(next, event);
      tabs[next]?.focus({ preventScroll: true });
    });
    nav.append(tab);
    return tab;
  });
  function activate(index: number, event?: Event) {
    tabs.forEach((tab, i) => {
      tab.tabIndex = i === index ? 0 : -1;
      tab.setAttribute('aria-selected', String(i === index));
      entries[i]!.panel.hidden = i !== index;
    });
    if (event) onChange?.(index, event);
  }
  activate(0);
  return nav;
}
