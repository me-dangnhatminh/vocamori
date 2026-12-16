import {
  evaluateDictationAttempt,
  evaluateShadowingAttempt,
  maskDictationPrompt,
  t,
  translateFixedUi,
  type UiLanguage,
} from '@lingora/shared';
import type { CaptionState } from './captions';
import { followingLine, type createListeningLoop } from './lesson';

export interface HistoryCue {
  source: string;
  time: number;
  translation: string;
  translationError?: boolean;
  request?: number;
  score?: number;
  saved?: boolean;
}
export type PracticeMode = 'dictation' | 'shadowing';
interface DrawerOptions {
  drawer: HTMLElement;
  language: () => UiLanguage;
  close: () => void;
  replay: (cue: HistoryCue) => void;
  current: () => HistoryCue | null;
  history: HistoryCue[];
  listening: ReturnType<typeof createListeningLoop>;
  search: { query: string; review: boolean };
  captionState: () => CaptionState;
  settings: () => HTMLButtonElement | null;
  openSettings: () => void;
  enableSubtitles: () => void;
  resume: () => void;
}

function stamp(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  const parts = [Math.floor(value / 60) % 60, value % 60].map((n) => String(n).padStart(2, '0'));
  if (value >= 3600) parts.unshift(String(Math.floor(value / 3600)));
  return parts.join(':');
}

function button(className: string, click: () => void) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.addEventListener('click', click);
  return element;
}

function header({ drawer, language, close }: DrawerOptions) {
  const head = document.createElement('div');
  head.className = 'drawer-head';
  const title = document.createElement('span');
  const exit = button('hud-btn drawer-close', close);
  exit.textContent = '×';
  head.append(title, exit);
  drawer.replaceChildren(head);
  return (label: string) => {
    title.textContent = label;
    drawer.setAttribute('aria-label', label);
    exit.setAttribute('aria-label', translateFixedUi('Close', language()));
  };
}

export function openHistory(options: DrawerOptions, practice: (mode: PracticeMode, cue: HistoryCue) => void) {
  const { drawer, language, replay, current, search: filter, history } = options;
  const setTitle = header(options);
  const search = document.createElement('input');
  search.type = 'search';
  search.value = filter.query;
  const heading = drawer.children[0]!;
  const stats = document.createElement('div');
  stats.className = 'lesson-stats';
  const progress = document.createElement('span');
  const review = button('hud-btn review-filter', () => {
    filter.review = !filter.review;
    drawer.scrollTop = 0;
    update();
  });
  stats.append(progress, review);
  heading.append(stats);
  const enable = button('hud-btn active enable-captions', options.enableSubtitles);
  search.className = 'practice-input history-search';
  const list = document.createElement('div');
  list.className = 'history-list';
  const empty = document.createElement('p');
  empty.className = 'history-empty';
  empty.setAttribute('role', 'status');
  const listen = document.createElement('div');
  listen.className = 'listen-alone';
  const listenTitle = document.createElement('strong');
  const listenTip = document.createElement('span');
  const loops = [5, 10].map((seconds) => button('hud-btn', () => options.listening.toggle(seconds)));
  listen.append(listenTitle, listenTip, ...loops);
  const settings = button('hud-btn caption-settings', options.openSettings);
  drawer.append(search, list, empty, enable, settings, listen);
  const rows = new Map<HistoryCue, ReturnType<typeof createRow>>();
  function createRow(cue: HistoryCue) {
    const row = document.createElement('div');
    row.className = 'history-item';
    const play = button('cue-row', () => replay(cue));
    const time = document.createElement('span');
    time.className = 'cue-time';
    time.textContent = stamp(cue.time);
    const source = document.createElement('span');
    source.className = 'cue-orig';
    source.textContent = cue.source;
    const meaning = document.createElement('span');
    meaning.className = 'cue-trans';
    const badge = document.createElement('span');
    badge.className = 'cue-badge';
    play.append(time, source, meaning, badge);
    const dictate = button('hud-btn', () => practice('dictation', cue));
    const shadow = button('hud-btn', () => practice('shadowing', cue));
    dictate.setAttribute('data-icon', 'dictate');
    shadow.setAttribute('data-icon', 'shadow');
    row.append(play, dictate, shadow);
    return { row, play, meaning, dictate, shadow, badge };
  }
  function update() {
    const lang = language();
    const ui = (text: string) => translateFixedUi(text, lang);
    filter.query = search.value || '';
    const misses = history.filter((line) => line.score !== undefined && line.score < 100).length;
    const attempted = history.filter((line) => line.score !== undefined).length;
    const vi = lang === 'vi';
    if (!misses) filter.review = false;
    stats.hidden = !history.length;
    search.hidden = !history.length;
    review.hidden = !misses;
    review.setAttribute('aria-pressed', String(filter.review));
    review.textContent = (vi ? 'Cần ôn' : 'Review') + ' · ' + misses;
    progress.textContent = (vi ? 'Đã luyện ' : 'Practiced ') + attempted + ' / ' + history.length;
    const query = filter.query.trim().normalize('NFC').toLowerCase();
    search.placeholder = lang === 'vi' ? 'Tìm câu hoặc bản dịch…' : 'Find a line or translation…';
    search.setAttribute('aria-label', search.placeholder);
    let count = 0;
    for (const [cue, { row }] of rows) {
      if (!history.includes(cue)) {
        if (row.contains((drawer.getRootNode?.() as ShadowRoot)?.activeElement))
          search.focus?.({ preventScroll: true });
        row.remove();
        rows.delete(cue);
      }
    }
    const atTop = !drawer.scrollTop;
    const originalHeight = drawer.scrollHeight;
    for (const cue of history) {
      let item = rows.get(cue);
      if (!item) {
        item = createRow(cue);
        rows.set(cue, item);
        list.prepend(item.row);
      }
      if (cue === history.at(-1) && list.children[0] !== item.row) {
        item.row.remove();
        list.prepend(item.row);
      }
      const { row, play, meaning, dictate, shadow, badge } = item;
      const status = [cue.saved ? (vi ? 'Đã lưu' : 'Saved') : '', cue.score === undefined ? '' : cue.score + '%']
        .filter(Boolean)
        .join(' · ');
      badge.hidden = !status;
      if (badge.textContent !== status) badge.textContent = status;
      row.setAttribute('data-complete', String(cue.score === 100));
      const translation = cue.translationError ? ui(cue.translation) : cue.translation;
      row.hidden =
        (filter.review && (cue.score === undefined || cue.score === 100)) ||
        (!!query && ![cue.source, translation].some((text) => text.normalize('NFC').toLowerCase().includes(query)));
      if (!row.hidden) count++;
      play.setAttribute('aria-current', String(cue === current()));
      play.title = ui('Replay practice caption');
      if (meaning.textContent !== translation) meaning.textContent = translation;
      for (const [action, label] of [
        [dictate, ui('Dictation')],
        [shadow, ui('Shadowing')],
      ] as const) {
        if (action.textContent === label) continue;
        action.textContent = label;
        action.title = label + ' · ' + stamp(cue.time);
        action.setAttribute('aria-label', label + ' · ' + stamp(cue.time));
      }
    }
    if (!atTop && drawer.scrollHeight > originalHeight) drawer.scrollTop += drawer.scrollHeight - originalHeight;
    listen.hidden = history.length > 0;
    const range = options.listening.active();
    listenTitle.textContent = vi ? 'Luyện nghe không cần phụ đề' : 'Listen without captions';
    listenTip.textContent = range
      ? (vi ? 'Đang lặp ' : 'Repeating ') + stamp(range.start) + ' – ' + stamp(range.end)
      : vi
        ? 'Chọn độ dài để nghe lại đoạn vừa phát.'
        : 'Choose how much of the last passage to repeat.';
    loops.forEach((control, i) => {
      const seconds = (i + 1) * 5;
      const on = range?.seconds === seconds;
      control.setAttribute('aria-pressed', String(on));
      control.textContent = on
        ? vi
          ? 'Dừng lặp'
          : 'Stop loop'
        : vi
          ? 'Lặp ' + seconds + ' giây'
          : 'Loop ' + seconds + 's';
    });
    const state = options.captionState();
    const delayed = state === 'delayed';
    const recover = delayed || state === 'off';
    enable.hidden = !recover;
    enable.textContent = delayed
      ? vi
        ? 'Thử lại CC'
        : 'Retry CC'
      : vi
        ? 'Bật phụ đề YouTube'
        : 'Turn on YouTube captions';
    settings.hidden = !delayed || !options.settings();
    settings.textContent = vi ? 'Cài đặt YouTube' : 'YouTube settings';
    empty.hidden = count > 0 && !recover;
    const message = delayed
      ? vi
        ? 'CC đã bật nhưng chưa có lời thoại. Thử lại hoặc vào Cài đặt YouTube → Phụ đề và chọn ngôn ngữ gốc.'
        : 'CC is on but no lines have appeared. Retry or choose the original language under YouTube settings → Subtitles/CC.'
      : state === 'off'
        ? vi
          ? 'Bật phụ đề để học từng câu.'
          : 'Turn on captions to practice one line at a time.'
        : history.length
          ? ui('No matches.')
          : state === 'unavailable'
            ? vi
              ? 'Trình phát chưa có nút CC khả dụng.'
              : 'CC is unavailable in the player.'
            : vi
              ? 'Phát video để chờ lời thoại.'
              : 'Play the video to listen for speech.';
    if (empty.textContent !== message) empty.textContent = message;
    setTitle(vi ? 'Học cùng Lingora' : 'Learn with Lingora');
  }
  search.addEventListener('input', () => {
    drawer.scrollTop = 0;
    update();
  });
  update();
  if (!search.hidden) search.focus?.({ preventScroll: true });
  else if (!enable.hidden) enable.focus?.({ preventScroll: true });
  else (heading.children[1] as HTMLButtonElement).focus?.({ preventScroll: true });
  return update;
}

// Follow word boundaries so a typo or omitted punctuation doesn't shift the rest of the line.
function remainingPrompt(source: string, draft: string, hint: boolean) {
  const words = source.normalize('NFC').split(/\s+/u);
  const typed = draft.trimStart().normalize('NFC').split(/\s+/u);
  const index = typed.length - 1;
  if (index >= words.length) return '';
  const offset = Array.from(typed[index]!).length;
  const current = Array.from(words[index]!).slice(offset).join('');
  const rest = words.slice(index + 1).join(' ');
  return (
    maskDictationPrompt(current, hint && !offset) + (rest ? ' ' + maskDictationPrompt(rest, hint && offset > 0) : '')
  );
}

export function openPractice(
  options: DrawerOptions,
  mode: PracticeMode,
  initial: HistoryCue,
  select: (cue: HistoryCue) => void,
) {
  const { drawer, language, current, replay } = options;
  const setTitle = header(options);
  const dictation = mode === 'dictation';
  const ui = (text: string) => translateFixedUi(text, language());
  const copy = (en: string, vi: string) => (language() === 'vi' ? vi : en);
  let cue = initial;
  let hint = false;
  let attemptScore:
    ReturnType<typeof evaluateDictationAttempt> | ReturnType<typeof evaluateShadowingAttempt> | undefined;
  let checked = false;
  let revealed = false;
  let wordCount = dictation ? evaluateDictationAttempt(cue.source, '').totalCount : 0;
  const body = document.createElement('div');
  body.className = 'exercise';
  const prompt = document.createElement('div');
  prompt.className = 'cue-orig';
  const form = document.createElement('form');
  form.className = 'practice-input-row';
  const input = document.createElement('textarea');
  input.className = 'practice-input';
  input.rows = 2;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.autocapitalize = 'off';
  input.maxLength = 2000;
  const check = document.createElement('button');
  check.type = 'submit';
  check.className = 'hud-btn active';
  form.append(input, check);
  // Keep selection, undo and IME composition native. The non-interactive layer
  // reserves the width of the draft and draws only the remaining dots.
  const mask = document.createElement('div');
  const prefix = document.createElement('span');
  const remaining = document.createElement('span');
  if (dictation) {
    form.classList.add('dictation-row');
    input.rows = 1;
    mask.className = 'cue-mask';
    mask.setAttribute('aria-hidden', 'true');
    prefix.className = 'mask-prefix';
    remaining.className = 'mask-remaining';
    // The suffix can wrap independently without pushing the typed word ahead of the caret.
    mask.append(prefix, document.createElement('wbr'), remaining);
    form.append(mask);
    input.addEventListener('scroll', syncScroll);
  }
  function syncScroll() {
    mask.scrollTop = input.scrollTop;
    mask.scrollLeft = input.scrollLeft;
  }
  function updateMask() {
    if (!dictation) return;
    const draft = input.value || '';
    prefix.textContent = draft;
    remaining.textContent = checked || revealed ? '' : remainingPrompt(cue.source, draft, hint);
    syncScroll();
  }
  const result = document.createElement('div');
  result.className = 'practice-result';
  result.setAttribute('aria-live', 'polite');
  const actions = document.createElement('div');
  actions.className = 'practice-actions';
  function showInDrawer(element: HTMLElement) {
    if (!element.getBoundingClientRect || !drawer.getBoundingClientRect) return;
    const bounds = drawer.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    if (rect.top < bounds.top || rect.height >= bounds.height - 8) drawer.scrollTop += rect.top - bounds.top - 4;
    else if (rect.bottom > bounds.bottom - 4) drawer.scrollTop += rect.bottom - bounds.bottom + 4;
  }
  function focusInput() {
    input.focus?.({ preventScroll: true });
    showInDrawer(input);
  }
  function replayAttempt() {
    replay(cue);
    focusInput();
  }
  const again = button('hud-btn practice-replay', replayAttempt);
  again.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
  function nextLine() {
    return checked || revealed ? followingLine(options.history, cue, options.search.review) : current();
  }
  function isSelected(live: HistoryCue | null | undefined) {
    return !live || live === cue || (live.source === cue.source && Math.abs(live.time - cue.time) < 0.5);
  }
  function advance() {
    const live = nextLine();
    if (!live && (checked || revealed)) {
      options.resume();
      return;
    }
    if (!live || isSelected(live)) return;
    cue = live;
    if (dictation) wordCount = evaluateDictationAttempt(cue.source, '').totalCount;
    select(live);
    retry();
  }
  const next = button('hud-btn practice-next', advance);
  const clue = button('hud-btn practice-hint', () => {
    hint = !hint;
    update();
    focusInput();
  });
  const answer = button('hud-btn practice-reveal', () => {
    if (checked || revealed) {
      retry();
      return;
    }
    revealed = true;
    update();
    showInDrawer(result);
  });
  actions.append(again, next, clue, answer);
  body.append(prompt, form, result, actions);
  drawer.append(body);
  function retry() {
    input.value = '';
    checked = revealed = hint = false;
    update();
    focusInput();
  }
  function feedback() {
    result.replaceChildren();
    if (!checked && !revealed) return;
    const expected = document.createElement('div');
    expected.className = 'cue-orig';
    expected.textContent = cue.source;
    if (checked && attemptScore) {
      const score = attemptScore;
      const line = document.createElement('div');
      line.className = 'cue-trans';
      line.textContent =
        'correctCount' in score
          ? t(language(), 'dictationScore', {
              score: score.accuracyScore,
              correct: score.correctCount,
              total: score.totalCount,
            })
          : t(language(), 'textMatch', {
              score: score.accuracyScore,
              feedback: score.feedback.startsWith('Check these words: ')
                ? t(language(), 'checkWords', { words: score.wordsToPractice.slice(0, 3).join(', ') })
                : ui(score.feedback),
            });
      const diff = document.createElement('div');
      diff.className = 'diff-wrap';
      for (const token of score.tokens) {
        const chip = document.createElement('span');
        chip.className = 'diff-chip diff-' + token.status;
        chip.textContent =
          token.status === 'correct'
            ? token.expected
            : token.status === 'extra'
              ? copy('Extra', 'Thừa') + ' · ' + token.actual
              : (token.actual || '___') + ' → ' + token.expected;
        diff.append(chip);
      }
      result.append(line, diff);
    }
    if (dictation) result.append(expected);
    if (cue.translation && !cue.translationError && cue.translation !== '…') {
      const meaning = document.createElement('div');
      meaning.className = 'cue-trans';
      meaning.textContent = cue.translation;
      result.append(meaning);
    }
  }
  function sync() {
    const done = checked || revealed;
    const target = nextLine();
    next.disabled = !done && isSelected(target);
    next.textContent = done
      ? target
        ? copy('Next line', 'Câu tiếp theo')
        : copy('Continue watching', 'Xem tiếp')
      : ui('Practice current caption');
    next.title = done ? next.textContent + ' (Enter)' : next.textContent;
    next.className = 'hud-btn practice-next' + (done ? ' active' : '');
    check.hidden = done;
    check.disabled = !input.value?.trim() || done;
  }
  function update() {
    setTitle(ui(dictation ? 'Dictation' : 'Shadowing') + ' · ' + stamp(cue.time));
    const count = wordCount;
    prompt.textContent = dictation
      ? copy('Listen and type · ' + count + (count === 1 ? ' word' : ' words'), 'Nghe và nhập lại · ' + count + ' từ')
      : cue.source;
    prompt.className = dictation ? 'cue-orig dictation-prompt' : 'cue-orig';
    updateMask();
    const inputLabel = dictation
      ? ui('Type the sentence you hear…')
      : copy('Repeat aloud, then type what you said…', 'Nói theo, rồi nhập lại lời bạn vừa nói…');
    input.placeholder = dictation ? '' : inputLabel;
    input.setAttribute('aria-label', inputLabel);
    check.textContent = ui(dictation ? 'Check' : 'Evaluate');
    again.textContent = copy('Replay', 'Nghe lại');
    again.title = ui('Replay practice caption') + ' (Ctrl / ⌘ + Enter)';
    clue.hidden = !dictation || checked || revealed;
    clue.textContent = copy('Hint', 'Gợi ý');
    clue.setAttribute('aria-pressed', String(hint));
    answer.hidden = !dictation && !checked;
    answer.textContent = checked || revealed ? ui('Try again') : ui('Show answer');
    sync();
    feedback();
  }
  function submit() {
    if (!input.value.trim() || checked || revealed) return;
    const evaluate = dictation ? evaluateDictationAttempt : evaluateShadowingAttempt;
    attemptScore = evaluate(cue.source, input.value.trim());
    cue.score = attemptScore.accuracyScore;
    checked = true;
    revealed = false;
    update();
    input.focus?.({ preventScroll: true });
    showInDrawer(result);
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (event.repeat) return;
      if (event.ctrlKey || event.metaKey) replayAttempt();
      else if (checked || revealed) advance();
      else submit();
    }
  });
  input.addEventListener('input', () => {
    if (checked || revealed) {
      checked = revealed = false;
      update();
    } else {
      updateMask();
      sync();
    }
  });
  update();
  input.focus?.({ preventScroll: true });
  return { sync, update, showInput: () => showInDrawer(input) };
}
