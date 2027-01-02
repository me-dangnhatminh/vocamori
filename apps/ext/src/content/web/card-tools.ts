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

export type Lookup = { text: string; context: string; sourceLanguage: string; language: string; engine: string };
let comparisonId = 0;
export function comparisonTools(params: Lookup, lang: UiLanguage, engine: string) {
  const vi = lang === 'vi';
  const section = document.createElement('div');
  section.className = 'comparison';
  const badge = document.createElement('span');
  badge.className = 'engine-pill';
  badge.textContent = engine;
  const button = document.createElement('button');
  button.type = 'button';
  const label = vi ? 'So sánh bản dịch' : 'Compare translations';
  const title = document.createElement('span');
  title.textContent = label;
  button.innerHTML = wordIcon('compare');
  button.append(title);
  const results = document.createElement('div');
  results.setAttribute('role', 'status');
  results.id = 'comparison-' + ++comparisonId;
  results.hidden = true;
  button.setAttribute('aria-controls', results.id);
  button.setAttribute('aria-expanded', 'false');
  const hint = document.createElement('small');
  hint.textContent = vi
    ? 'Khi so sánh, văn bản được gửi tới nhiều dịch vụ dịch.'
    : 'Comparing sends this text to multiple translation services.';
  const setExpanded = (expanded: boolean) => {
    button.setAttribute('aria-expanded', String(expanded));
    title.textContent = expanded ? (vi ? 'Thu gọn' : 'Collapse') : label;
    results.hidden = !expanded;
  };
  button.addEventListener('click', () => {
    if (results.children.length) {
      setExpanded(results.hidden);
      return;
    }
    setExpanded(true);
    button.disabled = true;
    results.textContent = vi ? 'Đang so sánh…' : 'Comparing…';
    send({ type: 'translate-selection', ...params, compare: true }, (response) => {
      results.replaceChildren();
      button.disabled = false;
      // A nested lookup can temporarily detach a passage. Allow retry on return.
      if (!section.isConnected) {
        setExpanded(false);
        return;
      }
      const entries = Array.isArray(response?.comparisons) ? response.comparisons : [];
      for (const item of entries) {
        if (typeof item?.translation !== 'string' || !item.translation) continue;
        const line = document.createElement('p');
        const name = document.createElement('strong');
        line.lang = params.language;
        name.textContent = item.engine;
        line.append(name, document.createTextNode(item.translation));
        results.append(line);
      }
      if (!results.children.length) {
        title.textContent = vi ? 'Thử so sánh lại' : 'Retry comparison';
        results.textContent = vi ? 'Chưa thể so sánh. Vui lòng thử lại.' : 'No comparisons available. Try again.';
      } else hint.hidden = true;
    });
  });
  const credit = document.createElement('small');
  credit.className = 'service-label';
  credit.append(document.createTextNode('VocaMori'), document.createTextNode(' · '), badge);
  hint.id = results.id + '-hint';
  button.setAttribute('aria-describedby', hint.id);
  section.append(button, credit, hint, results);
  return section;
}
