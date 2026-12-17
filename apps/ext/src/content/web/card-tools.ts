import { type UiLanguage } from '@vocamori/shared';
import { wordIcon } from './bubble-helpers';
import { sendRuntimeMessageWithCallback as send } from '../../platform/messaging';

export function cardButton(label: string, icon: string, onClick: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'card-tool';
  button.innerHTML = wordIcon(icon);
  button.title = label;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

export function pinButton(lang: UiLanguage, pinned: boolean, toggle: (next: boolean) => void) {
  const button = cardButton('', 'pin', () => {
    pinned = !pinned;
    toggle(pinned);
    sync();
  });
  function sync() {
    button.title =
      lang === 'vi' ? (pinned ? 'Bỏ ghim' : 'Ghim khi cuộn trang') : pinned ? 'Unpin' : 'Pin while scrolling';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(pinned));
  }
  button.classList.add('pin-card');
  sync();
  return button;
}

export type Lookup = { text: string; context: string; sourceLanguage: string; language: string; engine: string };
export function comparisonTools(params: Lookup, lang: UiLanguage, engine: string) {
  const vi = lang === 'vi';
  const section = document.createElement('div');
  section.className = 'comparison';
  const badge = document.createElement('span');
  badge.className = 'engine-pill';
  badge.textContent = engine;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = vi ? 'So sánh bản dịch' : 'Compare translations';
  const results = document.createElement('div');
  results.setAttribute('role', 'status');
  const hint = document.createElement('small');
  hint.textContent = vi
    ? 'Khi so sánh, văn bản được gửi tới nhiều dịch vụ dịch.'
    : 'Comparing sends this text to multiple translation services.';
  button.addEventListener('click', () => {
    button.disabled = true;
    results.textContent = vi ? 'Đang so sánh…' : 'Comparing…';
    send({ type: 'translate-selection', ...params, compare: true }, (response) => {
      if (!section.isConnected) return;
      results.replaceChildren();
      button.disabled = false;
      const entries = Array.isArray(response?.comparisons) ? response.comparisons : [];
      for (const item of entries) {
        if (!item.translation) continue;
        const line = document.createElement('p');
        const name = document.createElement('strong');
        name.textContent = item.engine;
        line.append(name, document.createTextNode(item.translation));
        results.append(line);
      }
      if (!results.childElementCount)
        results.textContent = vi ? 'Chưa thể so sánh. Vui lòng thử lại.' : 'No comparisons available. Try again.';
      else {
        button.hidden = true;
        hint.hidden = true;
      }
    });
  });
  const credit = document.createElement('small');
  credit.className = 'service-label';
  credit.append(document.createTextNode('VocaMori'), document.createTextNode(' · '), badge);
  section.append(credit, button, hint, results);
  return section;
}
