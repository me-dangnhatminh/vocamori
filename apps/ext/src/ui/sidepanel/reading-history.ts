import type { UiLanguage } from '@vocamori/shared';
import { requestRuntimeMessage } from '../../platform/messaging';
import type { ReadingEntry } from '../../features/translation/learning-worker';

export function mountReadingHistory(root: HTMLDetailsElement, language: () => UiLanguage, signal: AbortSignal) {
  const content = document.createElement('div');
  root.append(content);
  let revision = 0;
  async function show(action = 'history', expectedOwnerId?: string | null) {
    const generation = ++revision;
    content.replaceChildren();
    if (!root.open || signal.aborted) return;
    const vi = language() === 'vi';
    const text = (v: string, e: string) => (vi ? v : e);
    const button = (name: string, click: () => void) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-secondary';
      btn.textContent = name;
      btn.onclick = click;
      return btn;
    };
    try {
      const state = await requestRuntimeMessage({ type: 'reading-tools', action, expectedOwnerId });
      if (generation !== revision || signal.aborted) return;
      if (state.private) {
        content.textContent = text(
          'Không có lịch sử trong cửa sổ ẩn danh.',
          'History is unavailable in private windows.',
        );
        return;
      }
      const owner = state.ownerId;
      if (!(typeof owner === 'string' || owner === null) || !Array.isArray(state.items) || !Array.isArray(state.notes))
        throw new Error();
      const hint = document.createElement('p');
      hint.textContent = text(
        'Chỉ lưu trên máy này, tối đa 50 mục tra và 100 ghi chú kèm câu và đường dẫn trang. Tắt lịch sử để ngừng ghi.',
        'Only on this device. Up to 50 lookups and 100 notes with sentence and page path. Turning history off stops new entries.',
      );
      const toggle = button(
        state.enabled ? text('Tắt lịch sử', 'Turn off history') : text('Bật lịch sử', 'Enable history'),
        () => void show(state.enabled ? 'disable' : 'enable', owner),
      );
      toggle.setAttribute('aria-pressed', String(state.enabled));
      content.append(hint, toggle);
      const group = (entries: ReadingEntry[], heading: string, clear: string) => {
        const label = document.createElement('h4');
        label.textContent = heading + ' (' + entries.length + ')';
        content.append(label);
        if (!entries.length) return;
        const list = document.createElement('ol');
        for (const entry of entries) {
          const row = document.createElement('li');
          const term = document.createElement('strong');
          term.textContent = entry.word;
          row.append(term, document.createTextNode(' · ' + entry.translation));
          if (entry.context && entry.context !== entry.word) {
            const example = document.createElement('p');
            example.textContent = entry.context;
            row.append(example);
          }
          const url = new URL(entry.url);
          if (url.protocol === 'https:' || url.protocol === 'http:') {
            const link = document.createElement('a');
            link.href = url.href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = url.hostname + ' · ' + new Date(entry.savedAt).toLocaleDateString(vi ? 'vi-VN' : 'en');
            row.append(link);
          }
          list.append(row);
        }
        const erase = button(text('Xóa ', 'Clear ') + heading.toLowerCase(), () => {
          const confirm = button(text('Xác nhận xóa', 'Confirm deletion'), () => void show(clear, owner));
          const cancel = button(text('Hủy', 'Cancel'), () => {
            confirm.replaceWith(erase);
            cancel.remove();
            erase.focus();
          });
          erase.replaceWith(confirm, cancel);
          confirm.focus();
        });
        content.append(list, erase);
      };
      group(state.notes as ReadingEntry[], text('Ghi chú', 'Notes'), 'clear-notes');
      group(state.items as ReadingEntry[], text('Lịch sử', 'History'), 'clear');
      if (action !== 'history') toggle.focus({ preventScroll: true });
    } catch {
      if (generation === revision && !signal.aborted)
        content.replaceChildren(button(text('Không tải được. Thử lại', 'Load failed. Retry'), () => void show()));
    }
  }
  const refresh = () => void show();
  root.addEventListener('toggle', refresh, { signal });
  return refresh;
}
