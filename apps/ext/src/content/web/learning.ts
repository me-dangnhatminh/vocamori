import { classifySelection, isRecord, type DataRecord, type UiLanguage } from '@vocamori/shared';
import { sendRuntimeMessageWithCallback as send } from '../../platform/messaging';
import learningStyles from './learning.css?inline';
import type { ReadingEntry, ReadingItem, ReadingTerm } from '../../features/translation/learning-worker';

type StudyItem = ReadingItem & { expectedOwnerId?: string | null; meanings?: string[]; alternatives?: string[] };
type Reader = {
  language: () => UiLanguage;
  open: (text: string, context: string, trigger: HTMLElement) => void;
};

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function action(label: string, perform: (button: HTMLButtonElement) => void) {
  const button = element('button', label);
  button.type = 'button';
  button.addEventListener('click', (event) => {
    if (event.isTrusted) perform(button);
  });
  return button;
}

/** Hide each matching token without blanking substrings of unrelated words. */
export function challenge(entry: ReadingEntry, pool: ReadingEntry[]) {
  const word = entry.word;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp('(^|[^\\p{L}\\p{M}])' + escaped + '(?![\\p{L}\\p{M}])', 'giu');
  const cloze = entry.context.replace(pattern, '$1_____');
  const prompt = cloze !== entry.context && cloze !== '_____' ? cloze : entry.translation;
  const options = [word];
  for (const other of pool) {
    if (
      other.sourceLanguage !== entry.sourceLanguage ||
      other.targetLanguage !== entry.targetLanguage ||
      other.translation === entry.translation ||
      options.some((w) => w.toLowerCase() === other.word.toLowerCase())
    )
      continue;
    options.push(other.word);
    if (options.length === 3) break;
  }
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j]!, options[i]!];
  }
  return { prompt, options };
}

function quiz(root: HTMLElement, pool: ReadingEntry[], vi: boolean, finish: () => void) {
  let index = 0,
    correct = 0,
    attempted = 0;
  const cards = pool.slice(0, 5);
  const start = () => {
    root.replaceChildren();
    const question = cards[index];
    if (!question) {
      const result = element(
        'p',
        attempted
          ? (vi ? 'Trả lời đúng ' : 'Correct ') + correct + ' / ' + attempted
          : vi
            ? 'Đã ôn xong.'
            : 'Review complete.',
      );
      const done = action(vi ? 'Về phần ôn bài' : 'Back to article review', finish);
      root.append(result, done);
      done.focus();
      return;
    }
    const { prompt, options } = challenge(question, pool);
    const heading = element('strong', (vi ? 'Ôn nhanh ' : 'Quick review ') + (index + 1) + ' / ' + cards.length);
    const body = element('p', prompt);
    const choices = element('div');
    heading.tabIndex = -1;
    root.append(heading, body, choices);
    const check = (answer?: string) => {
      choices.replaceChildren();
      if (answer) {
        attempted++;
        if (answer === question.word) correct++;
        choices.append(
          element(
            'strong',
            answer === question.word ? (vi ? 'Đúng rồi' : 'Correct') : vi ? 'Đáp án đúng' : 'Correct answer',
          ),
        );
      }
      choices.append(element('p', question.word + ' · ' + question.translation));
      if (question.context && question.context !== question.word) choices.append(element('p', question.context));
      const next = action(index === cards.length - 1 ? (vi ? 'Hoàn tất' : 'Finish') : vi ? 'Tiếp theo' : 'Next', () => {
        index++;
        start();
      });
      choices.append(next);
      next.focus();
    };
    if (options.length === 1) choices.append(action(vi ? 'Xem đáp án' : 'Show answer', () => check()));
    else for (const text of options) choices.append(action(text, () => check(text)));
    heading.focus();
  };
  start();
}

export function createReadingTools(reader: Reader) {
  let revision = 0;
  function request(action: string, item: StudyItem | undefined, done?: (response: DataRecord) => void) {
    const generation = revision;
    const { expectedOwnerId, alternatives: _, meanings: __, ...fields } = item || {};
    const payload = action === 'record' || action === 'sense' || action === 'example' ? { item: fields } : {};
    send({ type: 'reading-tools', action, ...payload, expectedOwnerId }, (response) => {
      if (generation === revision) done?.(response);
    });
  }
  function panel(item: StudyItem) {
    const vi = reader.language() === 'vi';
    // Keep notes and quiz answers out of the outer, page-inspectable card.
    const host = element('div');
    host.className = 'reading-study';
    const section = element('details');
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.append(element('style', learningStyles), section);
    const summary = element('summary', vi ? 'Ghi chú và ôn nhanh' : 'Notes and quick review');
    const content = element('div');
    section.append(summary, content);
    let ownerId = item.expectedOwnerId;
    let version = 0;
    const refresh = (actionName: string, translation = item.translation) => {
      const pending = ++version;
      const entry = { ...item, translation, expectedOwnerId: ownerId };
      content.replaceChildren(element('p', vi ? 'Đang tải…' : 'Loading…'));
      request(actionName, entry, (response) => {
        if (!section.open || version !== pending || !section.isConnected) return;
        content.replaceChildren();
        if (response.private) {
          content.append(element('p', vi ? 'Không lưu khi duyệt ẩn danh.' : 'Unavailable in private tabs.'));
          return;
        }
        if (
          response.error ||
          !Array.isArray(response.items) ||
          !Array.isArray(response.notes) ||
          !(typeof response.ownerId === 'string' || response.ownerId === null)
        ) {
          content.append(
            element('p', vi ? 'Không mở được dữ liệu trên máy.' : 'Could not open local data.'),
            action(vi ? 'Thử lại' : 'Try again', () => refresh('load')),
          );
          return;
        }
        ownerId = response.ownerId;
        const sameLanguage = (e: ReadingEntry) =>
          e.sourceLanguage === item.sourceLanguage && e.targetLanguage === item.targetLanguage;
        const items = (response.items as ReadingEntry[]).filter(sameLanguage);
        const notes = (response.notes as ReadingEntry[]).filter(
          (e) => sameLanguage(e) && e.word.toLowerCase() === item.word.toLowerCase(),
        );
        if (actionName === 'sense' || actionName === 'example') {
          const status = element('p', vi ? 'Đã thêm vào ghi chú trên thiết bị.' : 'Added to notes on this device.');
          status.setAttribute('role', 'status');
          content.append(status);
        }
        const isTerm = classifySelection(item.word, item.sourceLanguage) !== 'sentence';
        if (isTerm) {
          content.append(
            element('strong', vi ? 'Lưu thêm nghĩa trên thiết bị' : 'Save another meaning on this device'),
          );
          const input = element('input');
          input.type = 'text';
          input.maxLength = 2000;
          input.value = item.translation;
          input.setAttribute('aria-label', vi ? 'Nghĩa cần lưu' : 'Meaning to save');
          const save = action(vi ? 'Lưu nghĩa' : 'Save meaning', () => {
            if (input.value.trim()) refresh('sense', input.value.trim());
          });
          input.addEventListener('input', () => {
            save.disabled = !input.value.trim();
          });
          content.append(input, save);
          const choices = new Set([...(item.meanings || []), ...(item.alternatives || [])]);
          for (const text of [...choices].filter((text) => text && text !== item.translation).slice(0, 4)) {
            content.append(
              action(text, () => {
                input.value = text;
                save.disabled = false;
                input.focus();
              }),
            );
          }
          if (item.context && item.context !== item.word) {
            content.append(
              action(vi ? 'Thêm câu này làm ví dụ' : 'Add this sentence as an example', () => refresh('example')),
            );
          }
          for (const note of notes)
            content.append(element('p', note.kind === 'example' ? note.context : note.translation));
        }
        const enabled = response.enabled === true;
        const header = element('strong', vi ? 'Ôn bài đọc này' : 'Review this article');
        content.append(header);
        content.append(
          element(
            'p',
            vi
              ? 'Lịch sử trên máy lưu tối đa 50 lần tra khác nhau, kèm câu và đường dẫn trang. Tắt để ngừng lưu.'
              : 'Local history keeps up to 50 recent lookups, sentences and page paths. Turn off to stop recording.',
          ),
        );
        if (items.length) {
          const pool = items.filter((e) => classifySelection(e.word, e.sourceLanguage) !== 'sentence');
          const total = items.reduce((sum, e) => sum + e.count, 0);
          const saved = items.filter((e) => e.saved).length;
          const phrases = pool.filter((e) => classifySelection(e.word, e.sourceLanguage) === 'phrase').length;
          const repeated = items.filter((e) => e.count > 1).length;
          content.append(
            element(
              'p',
              vi
                ? `${total} lượt tra · ${saved} đã lưu · ${phrases} cụm từ · ${repeated} mục tra lại`
                : `${total} lookups · ${saved} saved · ${phrases} phrases · ${repeated} revisited`,
            ),
          );
          if (pool.length)
            content.append(
              action(vi ? 'Ôn nhanh' : 'Quick review', () => quiz(content, pool, vi, () => refresh('load'))),
            );
          for (const entry of pool.slice(0, 5))
            content.append(action(entry.word, (button) => reader.open(entry.word, entry.context, button)));
        }
        content.append(
          action(enabled ? (vi ? 'Tắt lịch sử' : 'Turn off history') : vi ? 'Bật lịch sử' : 'Enable history', () =>
            refresh(enabled ? 'disable' : 'enable'),
          ),
        );
        if (items.length)
          content.append(
            action(vi ? 'Xóa lịch sử bài này' : 'Clear article history', (button) => {
              const confirm = action(vi ? 'Xác nhận xóa' : 'Confirm deletion', () => refresh('clear'));
              button.replaceWith(confirm);
              confirm.focus();
            }),
          );
        if (actionName !== 'load') summary.focus({ preventScroll: true });
      });
    };
    summary.addEventListener('click', (event) => {
      event.preventDefault();
      if (!event.isTrusted) return;
      section.open = !section.open;
      if (section.open) refresh('load');
      else content.replaceChildren();
    });
    return host;
  }
  return {
    panel,
    reset() {
      revision++;
    },
    record(item: StudyItem) {
      request('record', item);
    },
    offline(item: ReadingTerm, callback: (result: DataRecord | null) => void) {
      const generation = revision;
      send({ type: 'reading-tools', action: 'offline', item }, (response) => {
        if (generation === revision) callback(isRecord(response.result) ? response.result : null);
      });
    },
  };
}
