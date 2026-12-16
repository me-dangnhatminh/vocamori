import {
  evaluateDictationAttempt,
  evaluateShadowingAttempt,
  maskDictationPrompt,
  t,
  translateFixedUi,
  type UiLanguage,
} from '@lingora/shared';
import type { PracticePhase } from './practice-playback';
import { createRecorder } from './recorder';
import type { TrackResult } from './caption-tracks';
import type { TranscriptStatus } from './watch-transcript';
import type { CaptionState } from './captions';
import { followingLine, type createListeningLoop } from './lesson';

export interface HistoryCue {
  source: string;
  time: number;
  end?: number;
  fromTranscript?: boolean;
  translation: string;
  translationError?: boolean;
  request?: number;
  score?: number;
  saved?: boolean;
  drafts?: Partial<Record<PracticeMode, string>>;
}
export type PracticeMode = 'dictation' | 'shadowing';
interface DrawerOptions {
  drawer: HTMLElement;
  language: () => UiLanguage;
  close: () => void;
  replay: (cue: HistoryCue, slow?: boolean) => void;
  back: () => void;
  pause: () => void;
  phase: () => PracticePhase;
  more: () => void;
  armed: () => PracticeMode | undefined;
  start: (mode: PracticeMode) => void;
  searchNext: (cue: HistoryCue, found: (line: HistoryCue) => void) => void;
  cancelSearch: () => void;
  current: () => HistoryCue | null;
  history: HistoryCue[];
  listening: ReturnType<typeof createListeningLoop>;
  search: { query: string; review: boolean; saved: boolean };
  captionState: () => CaptionState;
  settings: () => HTMLButtonElement | null;
  openSettings: () => void;
  enableSubtitles: () => void;
  useTranscript: (event: MouseEvent) => void;
  transcript: () => { status: TranscriptStatus; count: number };
  track: () => { language: string; busy: boolean; result?: TrackResult | undefined };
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

function modeSwitch(options: DrawerOptions, active?: PracticeMode) {
  const group = document.createElement('div');
  group.className = 'study-modes';
  group.setAttribute('role', 'group');
  const watch = button('hud-btn mode-watch', () => {
    if (active) options.resume();
    else if (options.armed()) options.cancelSearch();
  });
  const write = button('hud-btn mode-write', () => options.start('dictation'));
  const speak = button('hud-btn mode-speak', () => options.start('shadowing'));
  group.append(watch, write, speak);
  options.drawer.children[0]!.append(group);
  return () => {
    const vi = options.language() === 'vi';
    const armed = options.armed();
    const selected = active ?? (options.phase() === 'search' ? armed : undefined);
    group.setAttribute('aria-label', vi ? 'Chế độ học' : 'Study mode');
    watch.textContent = vi ? 'Xem & học' : 'Watch';
    write.textContent = vi ? 'Nghe chép' : 'Dictation';
    speak.textContent = vi ? 'Nói nhại' : 'Shadowing';
    for (const [element, mode] of [
      [watch, undefined],
      [write, 'dictation'],
      [speak, 'shadowing'],
    ] as const) {
      element.setAttribute('aria-pressed', String(selected === mode));
      element.disabled =
        (selected === mode && !armed) ||
        (!active &&
          !!mode &&
          !options.history.length &&
          !options.transcript().count &&
          options.captionState() === 'off');
    }
    group.hidden = !active && !!(options.search.query || options.search.saved || options.search.review);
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
    filter.saved = false;
    drawer.scrollTop = 0;
    update();
  });
  let searching = !!filter.query;
  const find = button('hud-btn find-line', () => {
    searching = !searching;
    if (!searching) search.value = '';
    update();
    if (searching) search.focus?.({ preventScroll: true });
  });
  find.setAttribute('data-icon', 'search');
  const recent = button('hud-btn recent-lines', () => {
    filter.review = filter.saved = false;
    drawer.scrollTop = 0;
    update();
  });
  const saved = button('hud-btn saved-lines', () => {
    filter.saved = !filter.saved;
    filter.review = false;
    drawer.scrollTop = 0;
    update();
  });
  const follow = button('hud-btn follow-lines', () => {
    drawer.scrollTop = 0;
    follow.hidden = true;
  });
  follow.hidden = true;
  drawer.onscroll = () => {
    follow.hidden = drawer.scrollTop < 80 || filter.review || filter.saved || !!filter.query;
  };
  stats.append(progress, review, recent, saved);
  const source = button('hud-btn caption-source', options.enableSubtitles);
  heading.append(stats, find, follow, source);
  const modes = modeSwitch(options);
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
  const load = document.createElement('button');
  load.type = 'button';
  load.className = 'hud-btn use-transcript';
  load.addEventListener('click', options.useTranscript);
  heading.append(load);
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
    modes();
    stats.hidden = !history.length;
    find.hidden = !history.length;
    find.title = vi ? 'Tìm câu' : 'Find a line';
    find.setAttribute('aria-label', find.title);
    find.setAttribute('aria-expanded', String(searching));
    search.hidden = !history.length || !searching;
    follow.textContent = vi ? '↑ Về câu mới' : '↑ Latest';
    recent.textContent = vi ? 'Gần đây' : 'Recent';
    recent.setAttribute('aria-pressed', String(!filter.review && !filter.saved));
    recent.title = vi ? 'Tối đa 30 câu vừa nghe' : 'Up to 30 recently heard lines';
    saved.textContent = vi ? 'Đã lưu' : 'Saved';
    saved.title = vi ? 'Câu vừa lưu trong danh sách này' : 'Saved lines in this list';
    saved.setAttribute('aria-pressed', String(filter.saved));
    review.hidden = !misses;
    review.setAttribute('aria-pressed', String(filter.review));
    review.textContent = (vi ? 'Cần ôn' : 'Review') + ' · ' + misses;
    progress.textContent = (vi ? 'Đã luyện ' : 'Practiced ') + attempted + ' / ' + history.length;
    progress.hidden = !attempted;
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
      const draft = !!(cue.drafts?.dictation || cue.drafts?.shadowing);
      const status = [
        draft ? (vi ? 'Đang làm' : 'Draft') : '',
        cue.saved ? (vi ? 'Đã lưu' : 'Saved') : '',
        cue.score === undefined ? '' : cue.score + '%',
      ]
        .filter(Boolean)
        .join(' · ');
      badge.hidden = !status;
      if (badge.textContent !== status) badge.textContent = status;
      row.setAttribute('data-complete', String(cue.score === 100));
      const translation = cue.translationError ? ui(cue.translation) : cue.translation;
      row.hidden =
        (filter.saved && !cue.saved) ||
        (filter.review && (cue.score === undefined || cue.score === 100)) ||
        (!!query && ![cue.source, translation].some((text) => text.normalize('NFC').toLowerCase().includes(query)));
      if (!row.hidden) count++;
      play.setAttribute('aria-current', String(cue === current()));
      row.setAttribute('data-selected', String(cue === current() || (!current() && cue === history.at(-1))));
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
    if (count && ![...rows.values()].some(({ row }) => !row.hidden && row.getAttribute('data-selected') === 'true')) {
      const first = [...rows.values()].reverse().find(({ row }) => !row.hidden);
      first?.row.setAttribute('data-selected', 'true');
    }
    if (!atTop && drawer.scrollHeight > originalHeight) drawer.scrollTop += drawer.scrollHeight - originalHeight;
    const seeking = options.phase() === 'search';
    listen.hidden = history.length > 0 || seeking;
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
    const { status: panelState, count: total } = options.transcript();
    const loading = panelState === 'loading';
    const recover = !total && !loading && (delayed || state === 'off');
    const track = options.track();
    const languageName = track.language === 'vi' ? (vi ? 'tiếng Việt' : 'Vietnamese') : vi ? 'tiếng Anh' : 'English';
    const chooseLabel = vi ? 'Dùng CC ' + languageName : 'Use ' + languageName + ' CC';
    load.hidden = !loading && (searching || filter.saved || filter.review);
    load.disabled = track.busy;
    load.textContent = loading
      ? vi
        ? 'Đang tải bản chép lời · Hủy'
        : 'Loading transcript · Cancel'
      : total
        ? vi
          ? 'Bản chép lời · ' + total + ' đoạn · Về CC'
          : 'Transcript · ' + total + ' segments · Use CC'
        : panelState === 'off'
          ? vi
            ? 'Dùng bản chép lời YouTube'
            : 'Use YouTube transcript'
          : vi
            ? 'Thử lại bản chép lời'
            : 'Retry transcript';
    load.setAttribute('aria-pressed', String(!!total));
    source.hidden = !!total || loading || !options.settings() || recover || state === 'unavailable' || searching;
    source.disabled = track.busy;
    source.title = chooseLabel;
    source.setAttribute('aria-label', chooseLabel);
    source.textContent = 'CC · ' + track.language.toUpperCase();
    enable.hidden = !recover;
    enable.disabled = track.busy;
    enable.textContent = delayed
      ? vi
        ? 'Thử lại CC'
        : 'Retry CC'
      : vi
        ? 'Bật CC ' + languageName
        : 'Turn on ' + languageName + ' CC';
    settings.hidden = !!total || loading || !delayed || !options.settings();
    settings.textContent = vi ? 'Cài đặt YouTube' : 'YouTube settings';
    empty.hidden = count > 0 && !recover && (panelState === 'off' || panelState === 'ready');
    function captionMessage() {
      if (track.busy && !history.length) return vi ? 'Đang tìm phụ đề gốc…' : 'Finding original captions…';
      if (!history.length && track.result === 'manual')
        return vi
          ? 'Chọn ngôn ngữ gốc trong menu Phụ đề của YouTube.'
          : 'Choose the original language in YouTube subtitles.';
      if (!history.length && delayed && track.result) {
        const automatic = track.result === 'generated';
        return vi
          ? `Chưa thấy lời thoại từ bản ${languageName}${automatic ? ' tự tạo' : ''}. Thử bản chép lời YouTube hoặc chọn ngôn ngữ gốc.`
          : `No lines yet from the ${languageName}${automatic ? ' automatic' : ''} track. Try the transcript or choose the original language.`;
      }
      if (options.phase() === 'missing')
        return vi
          ? 'Chưa thấy lời thoại. Chọn lại chế độ để nghe tiếp.'
          : 'No speech yet. Select a mode to keep listening.';
      if (seeking && !recover) return vi ? 'Đang tìm câu đầu tiên…' : 'Listening for the first line…';
      if (delayed)
        return vi
          ? 'CC đã bật nhưng chưa có lời thoại. Thử bản chép lời YouTube hoặc chọn ngôn ngữ gốc trong Cài đặt → Phụ đề.'
          : 'CC is on but no lines have appeared. Try the transcript or choose the original language under Settings → Subtitles/CC.';
      if (state === 'off')
        return vi ? 'Bật phụ đề để học từng câu.' : 'Turn on captions to practice one line at a time.';
      if (history.length) {
        if (filter.saved && !query)
          return vi ? 'Nhấn Lưu câu khi xem để luyện lại tại đây.' : 'Save a line while watching to practice it here.';
        return ui('No matches.');
      }
      if (state === 'unavailable')
        return vi ? 'Trình phát chưa có nút CC khả dụng.' : 'CC is unavailable in the player.';
      return vi ? 'Phát video để chờ lời thoại.' : 'Play the video to listen for speech.';
    }
    const panelMessage = {
      loading: vi ? 'Đang mở bảng chép lời của video này…' : 'Opening the transcript for this video…',
      unavailable: vi
        ? 'YouTube chưa hiển thị bản chép lời. Mở phần mô tả video và thử lại.'
        : 'No visible transcript. Open the video description and try again.',
      language: vi
        ? `Bản chép lời không phải ${languageName}. Hãy chọn CC ${languageName} nếu có hoặc luyện nghe không cần phụ đề.`
        : `The transcript is not in ${languageName}. Try ${languageName} CC if available or practice by ear.`,
      filtered: vi ? 'Xóa từ tìm kiếm trong bảng chép lời rồi thử lại.' : 'Clear the transcript search and try again.',
      ready:
        history.length && !count
          ? ui('No matches.')
          : vi
            ? 'Đã đồng bộ. Phát video để học câu đầu tiên.'
            : 'Synced. Play the video to hear the first line.',
      off: captionMessage(),
    }[panelState];
    if (empty.textContent !== panelMessage) empty.textContent = panelMessage;
    if (loading || total) listen.hidden = true;
    setTitle(vi ? 'Học cùng Lingora' : 'Learn with Lingora');
  }
  search.addEventListener('input', () => {
    searching = true;
    drawer.scrollTop = 0;
    update();
  });
  update();
  if (!search.hidden) search.focus?.({ preventScroll: true });
  else if (!load.hidden && !history.length) load.focus?.({ preventScroll: true });
  else if (!enable.hidden) enable.focus?.({ preventScroll: true });
  else if (history.length) recent.focus?.({ preventScroll: true });
  else (heading.children[1] as HTMLButtonElement).focus?.({ preventScroll: true });
  return Object.assign(update, {
    focusLine(cue: HistoryCue) {
      const row = rows.get(cue);
      if (!row || row.row.hidden) return;
      row.play.focus?.({ preventScroll: true });
      const top = row.row.offsetTop;
      if (
        top < drawer.scrollTop + heading.clientHeight ||
        top + row.row.offsetHeight > drawer.scrollTop + drawer.clientHeight
      )
        drawer.scrollTop = top - heading.clientHeight;
    },
  });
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
  drawer.onscroll = null;
  const back = button('hud-btn back-lines', options.back);
  back.setAttribute('data-icon', 'back');
  drawer.children[0]!.append(back);
  const modes = modeSwitch(options, mode);
  const ui = (text: string) => translateFixedUi(text, language());
  const copy = (en: string, vi: string) => (language() === 'vi' ? vi : en);
  let cue = initial;
  let hint = false;
  const continuous = !options.search.review && !options.search.saved && !options.search.query;
  let handsFree = false;
  let turnDelay = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let compareAfter = false;
  let turnNumber = 1;
  const status = document.createElement('div');
  status.className = 'turn-status';
  status.setAttribute('role', 'status');
  const translation = document.createElement('div');
  translation.className = 'cue-trans model-translation';
  function cancelTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    turnDelay = 0;
    status.classList.remove('counting');
  }
  function stopAuto() {
    cancelTimer();
    handsFree = false;
    compareAfter = false;
    auto.setAttribute('aria-pressed', 'false');
  }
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
  input.value = cue.drafts?.[mode] ?? '';
  function remember() {
    cue.drafts ??= {};
    if (input.value && !checked && !revealed) cue.drafts[mode] = input.value;
    else delete cue.drafts[mode];
  }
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
  function replayAttempt(slow = false) {
    replay(cue, slow);
    if (!form.hidden) focusInput();
  }
  const again = button('hud-btn practice-replay', () => replayAttempt());
  again.setAttribute('data-icon', 'volume');
  const slow = button('hud-btn practice-slow', () => replayAttempt(true));
  const model = button('hud-btn model-play', () => replayAttempt());
  model.setAttribute('data-icon', 'volume');
  const recorder = dictation
    ? undefined
    : createRecorder(
        language,
        () => {
          stopAuto();
          options.pause();
          sync();
        },
        () => {
          stopAuto();
          form.hidden = !form.hidden;
          sync();
          if (!form.hidden) focusInput();
          return !form.hidden;
        },
        () => {
          stopAuto();
          replayAttempt();
          compareAfter = true;
        },
      );
  form.hidden = !!recorder && !input.value;
  const proceed = button('hud-btn active voice-next', () => goForward(nextObserved()));
  const skip = button('hud-btn practice-skip', () => goForward(nextObserved()));
  const more = button('hud-btn listen-more', () => {
    options.more();
    if (dictation) focusInput();
  });
  const auto = button('hud-btn voice-auto', () => {
    if (handsFree) stopAuto();
    else {
      handsFree = true;
      replayAttempt();
    }
    sync();
  });
  function goForward(target: HistoryCue | undefined) {
    if (options.phase() === 'search') return options.cancelSearch();
    if (target) return switchTo(target);
    if (options.phase() === 'end') return options.back();
    if (!continuous) return options.resume();
    remember();
    cancelTimer();
    options.searchNext(cue, switchTo);
  }
  again.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
  function remainingLine() {
    if (continuous) return nextObserved();
    const pool = options.search.saved ? options.history.filter((line) => line.saved) : options.history;
    return followingLine(pool, cue, options.search.review);
  }
  function nextObserved() {
    // Follow chronological order even when replay has moved a row to the top of History.
    if (continuous && cue.fromTranscript && options.transcript().count) {
      // A seek may have left a much later line in history. Let the media clock
      // reveal the next segment before jumping to an unrelated retained line.
      return options.history.find((line) => line.fromTranscript && line.time === cue.end);
    }
    return options.history
      .filter(
        (line) =>
          line.time > cue.time &&
          (!options.search.saved || line.saved) &&
          (!options.search.review || (line.score !== undefined && line.score < 100)),
      )
      .sort((a, b) => a.time - b.time)[0];
  }
  function nextLine() {
    return checked || revealed ? remainingLine() : current();
  }
  function isSelected(live: HistoryCue | null | undefined) {
    return !live || live === cue || (live.source === cue.source && Math.abs(live.time - cue.time) < 0.5);
  }
  function advance() {
    if (options.phase() === 'search') return options.cancelSearch();
    const live = nextLine();
    if (!live && (checked || revealed)) {
      goForward(undefined);
      return;
    }
    if (!live || isSelected(live)) return;
    switchTo(live);
  }
  function switchTo(target: HistoryCue) {
    cancelTimer();
    compareAfter = false;
    turnNumber++;
    remember();
    recorder?.reset();
    cue = target;
    checked = revealed = hint = false;
    input.value = cue.drafts?.[mode] ?? '';
    form.hidden = !!recorder && !input.value;
    if (dictation) wordCount = evaluateDictationAttempt(cue.source, '').totalCount;
    select(target);
    update();
    drawer.scrollTop = 0;
    if (!form.hidden) focusInput();
    else proceed.focus?.({ preventScroll: true });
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
    options.pause();
    revealed = true;
    update();
    showInDrawer(result);
  });
  actions.append(again, next, clue, answer);
  if (dictation) actions.append(slow, skip);
  actions.append(more);
  body.append(prompt, form, result, actions);
  if (recorder) {
    body.classList.add('speaking');
    const sample = document.createElement('div');
    sample.className = 'voice-sample';
    sample.append(model, slow);
    body.append(translation);
    body.append(sample, recorder.panel, proceed, auto);
    body.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.target === input) return;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        if (!event.repeat) replayAttempt(event.shiftKey);
      } else if (event.target === proceed && event.repeat) event.preventDefault();
    });
  }
  const keys = document.createElement('div');
  keys.className = 'practice-keys';
  if (dictation) body.append(keys);
  body.append(status);
  drawer.append(body);
  function retry() {
    input.value = '';
    remember();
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
          ? copy(
              `${score.correctCount} of ${score.totalCount} words correct`,
              `Đúng ${score.correctCount}/${score.totalCount} từ`,
            )
          : t(language(), 'textMatch', {
              score: score.accuracyScore,
              feedback: score.feedback.startsWith('Check these words: ')
                ? t(language(), 'checkWords', { words: score.wordsToPractice.slice(0, 3).join(', ') })
                : ui(score.feedback),
            });
      if ('correctCount' in score) {
        line.title = copy('Close spellings earn half a point.', 'Từ gần đúng được tính nửa điểm.');
        line.textContent += ' · ' + copy('Score ', 'Điểm ') + score.accuracyScore + '%';
      }
      const diff = document.createElement('div');
      diff.className = 'diff-wrap';
      let missing: HTMLSpanElement | undefined;
      for (const token of score.tokens) {
        if (token.status !== 'missing') missing = undefined;
        if (token.status === 'correct') continue;
        if (token.status === 'missing' && missing) {
          missing.textContent += ' ' + token.expected;
          continue;
        }
        const chip = document.createElement('span');
        chip.className = 'diff-chip diff-' + token.status;
        if (token.status === 'missing') {
          missing = chip;
          chip.textContent = copy('Missing', 'Còn thiếu') + ' · ' + token.expected;
        } else if (token.status === 'extra') chip.textContent = copy('Extra', 'Thừa') + ' · ' + token.actual;
        else chip.textContent = token.actual + ' → ' + token.expected;
        diff.append(chip);
      }
      result.append(line);
      if (diff.children.length) result.append(diff);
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
    const phase = options.phase();
    const seeking = phase === 'search';
    const moreLines = continuous && phase !== 'end';
    const forward = (hasTarget: boolean) =>
      seeking
        ? copy('Stop searching', 'Dừng tìm')
        : !hasTarget && phase === 'end'
          ? copy('Finish', 'Hoàn tất')
          : hasTarget || moreLines
            ? copy('Next line', 'Câu tiếp theo')
            : copy('Continue watching', 'Xem tiếp');
    modes();
    const state = {
      idle: '',
      sample: copy('Listen to the original', 'Đang phát mẫu'),
      turn: dictation ? copy('Your turn to type', 'Đến lượt bạn chép') : copy('Your turn to speak', 'Đến lượt bạn nói'),
      paused: copy('Paused', 'Đã tạm dừng'),
      limit: copy('Paused · uncertain ending', 'Đã dừng · chưa rõ cuối câu'),
      end: copy('End of video', 'Đã hết video'),
      search: copy('Listening for the next line…', 'Đang tìm câu tiếp theo…'),
      missing: copy('No new line. Try again or check CC.', 'Chưa có câu mới. Thử lại hoặc kiểm tra CC.'),
    }[phase];
    const message =
      done && (phase === 'paused' || phase === 'turn') ? copy('Ready to continue', 'Sẵn sàng sang câu tiếp') : state;
    const text =
      copy('Line ', 'Câu ') +
      turnNumber +
      '  ·  ' +
      message +
      (turnDelay ? copy(' · Next in ', ' · Chuyển sau ') + turnDelay + 's' : '');
    if (status.textContent !== text) status.textContent = text;
    status.setAttribute('data-phase', phase);
    auto.textContent = handsFree ? copy('Hands-free on · Stop', 'Đang rảnh tay · Tắt') : copy('Hands-free', 'Rảnh tay');
    auto.title = copy('Automatically advance after your speaking turn', 'Tự chuyển câu sau khi chờ bạn nói');
    auto.setAttribute('aria-pressed', String(handsFree));
    auto.hidden = !form.hidden || done || !continuous;
    more.hidden = phase !== 'limit';
    more.textContent = copy('Listen 5s more', 'Nghe thêm 5 giây');
    skip.hidden = done;
    skip.textContent = seeking ? copy('Stop searching', 'Dừng tìm') : copy('Skip', 'Bỏ qua');
    next.disabled = !done && isSelected(target);
    next.hidden = !done && (continuous || isSelected(target));
    proceed.hidden = done;
    proceed.textContent = forward(!!nextObserved()) + (form.hidden ? ' ↵' : '');
    next.textContent = done ? forward(!!target) : copy('Switch to live line', 'Chuyển sang câu đang phát');
    next.title = done ? next.textContent + ' (Enter)' : next.textContent;
    next.className = 'hud-btn practice-next' + (done ? ' active' : ' switch-line');
    keys.textContent =
      (done ? copy('Enter to continue', 'Enter để tiếp tục') : copy('Enter to check', 'Enter để kiểm tra')) +
      ' · ' +
      copy('Ctrl / ⌘ + Enter to replay', 'Ctrl / ⌘ + Enter để nghe lại');
    check.hidden = done;
    input.readOnly = seeking;
    check.disabled = !input.value?.trim() || done;
  }
  function update() {
    setTitle(ui(dictation ? 'Dictation' : 'Shadowing') + ' · ' + stamp(cue.time));
    recorder?.render(!form.hidden);
    back.title = copy('Back to lines', 'Về danh sách');
    back.setAttribute('aria-label', back.title);
    model.textContent = copy('Play original', 'Nghe mẫu');
    slow.textContent = copy('Play slower', 'Nghe chậm');
    slow.title = copy('Slow down for this replay only', 'Chỉ giảm tốc độ cho lần nghe này');
    const count = wordCount;
    prompt.textContent = dictation
      ? copy('Listen and type · ' + count + (count === 1 ? ' word' : ' words'), 'Nghe và nhập lại · ' + count + ' từ')
      : cue.source;
    translation.hidden = !cue.translation || cue.translationError === true || cue.translation === '…' || checked;
    translation.textContent = translation.hidden ? '' : cue.translation;
    prompt.className = dictation ? 'cue-orig dictation-prompt' : 'cue-orig';
    updateMask();
    const inputLabel = dictation
      ? ui('Type the sentence you hear…')
      : copy('Repeat aloud, then type what you said…', 'Nói theo, rồi nhập lại lời bạn vừa nói…');
    input.placeholder = dictation ? '' : inputLabel;
    input.setAttribute('aria-label', inputLabel);
    check.textContent = ui(dictation ? 'Check' : 'Evaluate');
    again.hidden = !dictation;
    again.textContent = copy('Replay', 'Nghe lại');
    slow.title += ' (Ctrl / ⌘ + Shift + Enter)';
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
    options.pause();
    const evaluate = dictation ? evaluateDictationAttempt : evaluateShadowingAttempt;
    attemptScore = evaluate(cue.source, input.value.trim());
    cue.score = attemptScore.accuracyScore;
    checked = true;
    revealed = false;
    remember();
    update();
    input.focus?.({ preventScroll: true });
    showInDrawer(result);
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (!event.shiftKey || event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      if (event.repeat) return;
      if (event.ctrlKey || event.metaKey) replayAttempt(event.shiftKey);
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
    remember();
  });
  update();
  return {
    sync,
    update,
    canGrow: () => !input.value && !checked && !revealed && !hint,
    refreshPrompt: () => {
      if (dictation) wordCount = evaluateDictationAttempt(cue.source, '').totalCount;
      update();
    },
    onPhase: (phase: PracticePhase) => {
      cancelTimer();
      sync();
      if (phase !== 'turn' && phase !== 'limit' && phase !== 'end') return;
      if (compareAfter) {
        compareAfter = false;
        recorder?.playMine();
      } else if (handsFree && phase === 'turn' && form.hidden && !checked && !revealed) {
        const ms = Math.min(15000, Math.max(3000, ((cue.end ?? cue.time + 3) - cue.time) * 1250 + 800));
        status.style.setProperty('--turn-duration', ms + 'ms');
        status.classList.add('counting');
        turnDelay = Math.ceil(ms / 1000);
        sync();
        timer = setTimeout(() => {
          timer = undefined;
          if (handsFree && !document.hidden && options.phase() === 'turn') goForward(nextObserved());
        }, ms);
      }
    },
    interrupt: () => {
      cancelTimer();
      compareAfter = false;
      recorder?.interrupt();
    },
    suspend: () => {
      stopAuto();
      recorder?.interrupt();
      sync();
    },
    dispose: () => {
      stopAuto();
      remember();
      recorder?.reset();
    },
    showInput: () => {
      if (!form.hidden) focusInput();
      else proceed.focus?.({ preventScroll: true });
    },
  };
}
