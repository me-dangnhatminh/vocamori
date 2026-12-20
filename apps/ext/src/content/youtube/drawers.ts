import { SUBTITLE_SPEED_OPTIONS, translateFixedUi, type YoutubePreferences, type UiLanguage } from '@vocamori/shared';
import { studyTools } from './study-tools';
import type { createStudyGuide } from './study-guide';
import type { createCaptionView } from './caption-view';
import type { PracticePhase } from './practice-playback';
import type { TrackResult } from './caption-tracks';
import { subtitleWindow } from './subtitle-window';
import type { TranscriptStatus } from './watch-transcript';
import type { CaptionState } from './captions';
import type { createListeningLoop } from './lesson';

export interface HistoryCue {
  source: string;
  time: number;
  end?: number;
  fromTranscript?: boolean;
  translation: string;
  translationError?: boolean;
  request?: number;
  score?: number;
  spokenScore?: number;
  saved?: boolean;
  saveState?: 'pending' | 'failed';
  boxDraft?: string[];
  boxCursor?: number;
  hints?: Map<number, number>;
  drafts?: Partial<Record<PracticeMode, string>>;
}
export type PracticeMode = 'dictation' | 'shadowing';
export interface DrawerOptions {
  layoutButton: HTMLButtonElement;
  panelTools: HTMLButtonElement;
  save: (cue: HistoryCue) => void;
  clock: () => number;
  speed: () => number;
  rate: (value: number) => void;
  layout: () => void;
  font: () => 'sm' | 'md' | 'lg';
  resizeText: (value: 'sm' | 'md' | 'lg') => void;
  showTranslation: () => boolean;
  toggleTranslation: () => void;
  view: ReturnType<typeof createCaptionView>;
  guide: ReturnType<typeof createStudyGuide>;
  beginRange: (time: number) => void;
  preferences: () => YoutubePreferences;
  setYoutube: (patch: Partial<YoutubePreferences>) => void;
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
  timeline: () => HistoryCue[];
  playingLine: () => HistoryCue | undefined;
  browse: () => void;
  listening: ReturnType<typeof createListeningLoop>;
  search: { query: string; review: boolean; saved: boolean };
  captionState: () => CaptionState;
  settings: () => HTMLButtonElement | null;
  openSettings: () => void;
  enableSubtitles: () => void;
  toolsOpen: () => boolean;
  useTranscript: (event: MouseEvent) => void;
  transcript: () => { status: TranscriptStatus; count: number };
  track: () => { language: string; busy: boolean; result?: TrackResult | undefined };
  resume: () => void;
}

export function stamp(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  const parts = [Math.floor(value / 60) % 60, value % 60].map((n) => String(n).padStart(2, '0'));
  if (value >= 3600) parts.unshift(String(Math.floor(value / 3600)));
  return parts.join(':');
}

export function button(className: string, click: () => void) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.addEventListener('click', click);
  return element;
}

export function lineSave(options: DrawerOptions, selected: () => HistoryCue) {
  const control = button('hud-btn line-save', () => options.save(selected()));
  control.setAttribute('data-icon', 'save');
  control.setAttribute('aria-live', 'polite');
  let lastTitle = '';
  function refresh() {
    const vi = options.language() === 'vi';
    const { saved, saveState, time } = selected();
    const label = saved
      ? vi
        ? 'Đã lưu'
        : 'Saved'
      : saveState === 'pending'
        ? vi
          ? 'Đang lưu…'
          : 'Saving…'
        : saveState === 'failed'
          ? vi
            ? 'Lỗi lưu · Thử lại'
            : 'Save failed · Retry'
          : vi
            ? 'Lưu câu'
            : 'Save line';
    const title = label + ' · ' + stamp(time);
    if (lastTitle === title) return;
    lastTitle = title;
    control.disabled = !!saved || saveState === 'pending';
    control.title = title;
    control.setAttribute('aria-label', control.title);
    control.setAttribute('aria-pressed', String(!!saved));
    control.setAttribute('data-icon', saved ? 'check' : 'save');
    control.textContent = saveState === 'failed' ? '!' : '';
  }
  return { control, refresh };
}

export function header({ drawer, language, close, layoutButton, panelTools }: DrawerOptions) {
  const head = document.createElement('div');
  head.className = 'drawer-head';
  const title = document.createElement('strong');
  title.className = 'lesson-title';
  const exit = button('hud-btn drawer-close', close);
  exit.setAttribute('data-icon', 'close');
  const bar = document.createElement('div');
  bar.className = 'lesson-bar';
  const finish = (...items: HTMLElement[]) => bar.append(...items, panelTools, exit);
  head.append(bar);
  drawer.replaceChildren(head);
  function setTitle(label: string, shortTitle = label) {
    if (title.textContent !== shortTitle) title.textContent = shortTitle;
    drawer.setAttribute('aria-label', label);
    exit.title = language() === 'vi' ? 'Đóng bài học' : 'Close lesson';
    exit.setAttribute('aria-label', exit.title);
  }
  return { head, title, layoutButton, finish, setTitle };
}

export function playbackSpeed(options: DrawerOptions) {
  const speed = document.createElement('select');
  for (const rate of SUBTITLE_SPEED_OPTIONS) {
    const option = document.createElement('option');
    option.value = String(rate);
    option.textContent = rate + '×';
    speed.append(option);
  }
  speed.addEventListener('change', () => options.rate(Number(speed.value)));
  return speed;
}

function practiceLabel(vi: boolean, mode: PracticeMode, time?: number) {
  const name = mode === 'dictation' ? (vi ? 'Nghe chép' : 'Dictation') : vi ? 'Nói nhại' : 'Shadowing';
  const suffix = vi ? 'Mở trong chế độ tập trung' : 'Opens in Focus mode';
  return [name, time === undefined ? '' : stamp(time), suffix].filter(Boolean).join(' · ');
}

export function practiceShortcuts(options: DrawerOptions, group: HTMLElement, active?: PracticeMode) {
  const write = button('hud-btn mode-write', () => options.start('dictation'));
  const speak = button('hud-btn mode-speak', () => options.start('shadowing'));
  write.setAttribute('data-icon', 'dictate');
  speak.setAttribute('data-icon', 'mic');
  group.append(write, speak);
  return () => {
    const vi = options.language() === 'vi';
    const armed = options.armed();
    for (const [element, mode] of [
      [write, 'dictation'],
      [speak, 'shadowing'],
    ] as const) {
      element.hidden = active === mode;
      element.title = armed === mode ? (vi ? 'Hủy tìm câu' : 'Cancel waiting for speech') : practiceLabel(vi, mode);
      element.setAttribute('aria-label', element.title);
      element.setAttribute('aria-pressed', String(armed === mode));
      element.disabled =
        !active && !options.history.length && !options.transcript().count && options.captionState() === 'off';
    }
  };
}

export function openHistory(options: DrawerOptions, practice: (mode: PracticeMode, cue: HistoryCue) => void) {
  const { drawer, language, current, search: filter, history } = options;
  const { head: heading, title, layoutButton, finish, setTitle } = header(options);
  title.classList.add('mode-watch');
  const search = document.createElement('input');
  search.type = 'search';
  search.value = filter.query;
  const stats = document.createElement('div');
  stats.className = 'lesson-stats';
  const progress = document.createElement('span');
  const review = button('hud-btn review-filter', () => {
    filter.review = !filter.review;
    filter.saved = false;
    drawer.scrollTop = 0;
    update();
  });
  let searching = !!(filter.query || filter.review || filter.saved);
  function dismissSearch() {
    if (!searching) return false;
    searching = filter.saved = filter.review = false;
    search.value = '';
    drawer.scrollTop = 0;
    update();
    find.focus?.({ preventScroll: true });
    return true;
  }
  const find = button('hud-btn find-line', () => {
    if (dismissSearch()) return;
    searching = true;
    drawer.scrollTop = 0;
    update();
    search.focus?.({ preventScroll: true });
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
    if (timeline.active()) {
      find.focus?.({ preventScroll: true });
      return timeline.follow();
    }
    drawer.scrollTop = 0;
    follow.hidden = true;
  });
  follow.hidden = true;
  drawer.onscroll = () => {
    if (!timeline.active()) follow.hidden = drawer.scrollTop < 80 || searching;
  };
  stats.append(progress, review, recent, saved);
  const source = button('hud-btn caption-source', options.enableSubtitles);
  heading.append(stats, source);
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
  const browse = button('hud-btn browse-subtitles', options.browse);
  const counter = document.createElement('span');
  counter.className = 'timeline-count';
  heading.append(browse);
  const tools = studyTools(options, list);
  const caption = document.createElement('div');
  caption.className = 'lesson-caption';
  caption.append(title, counter);
  finish(tools.back, caption, find, layoutButton, tools.bar);

  const footer = document.createElement('div');
  footer.className = 'lesson-footer';
  footer.setAttribute('role', 'group');
  const replay = button('hud-btn footer-replay', () => {
    const cue = options.playingLine() ?? history.at(-1);
    if (cue) options.replay(cue);
  });
  replay.setAttribute('data-icon', 'replay');
  const speed = playbackSpeed(options);
  footer.append(tools.message, replay, tools.ab, speed, follow);
  const shortcuts = practiceShortcuts(options, footer);
  drawer.append(footer);
  let currentRun: { source: HTMLElement; cue: HistoryCue } | undefined;
  const rows = new Map<HistoryCue, ReturnType<typeof createRow>>();
  function createRow(cue: HistoryCue) {
    const row = document.createElement('div');
    row.className = 'history-item';
    const play = button('cue-row', () => tools.replay(cue));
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
    const save = lineSave(options, () => cue);
    row.append(play, dictate, shadow, save.control);
    play.addEventListener('keydown', (event) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (timeline.active() && (event.key === 'Home' || event.key === 'End')) {
        event.preventDefault();
        return timeline.edge(event.key === 'End');
      }
      const step = event.key === 'ArrowDown' ? -1 : event.key === 'ArrowUp' ? 1 : 0;
      if (!step) return;
      event.preventDefault();
      if (timeline.active()) return timeline.move(cue, -step);
      for (let i = history.indexOf(cue) + step; history[i]; i += step) {
        const target = rows.get(history[i]!);
        if (target && !target.row.hidden) {
          target.play.focus?.();
          break;
        }
      }
    });
    return { row, play, source, meaning, dictate, shadow, badge, save };
  }
  let timed = false;
  function paint(item: ReturnType<typeof createRow>, cue: HistoryCue, active: boolean) {
    const vi = language() === 'vi';
    const ui = (text: string) => translateFixedUi(text, language());
    const { row, play, meaning, dictate, shadow, badge, save } = item;
    save.refresh();
    if (timed) {
      options.guide.render(item.source, cue);
      if (active) currentRun = { source: item.source, cue };
      options.guide.paint(item.source, cue, active ? options.clock() : 0, active);
    }
    const draft = !!(cue.drafts?.dictation || cue.drafts?.shadowing);
    const status = [
      draft ? (vi ? 'Đang làm' : 'Draft') : '',
      cue.saveState === 'failed' ? (vi ? 'Lưu lỗi · Thử lại' : 'Save failed · Retry') : '',
      cue.score === undefined ? '' : cue.score + '%',
    ]
      .filter(Boolean)
      .join(' · ');
    badge.hidden = !status;
    if (badge.textContent !== status) badge.textContent = status;
    row.setAttribute('data-complete', String(cue.score === 100));
    const translation = cue.translationError ? ui(cue.translation) : cue.translation;
    play.setAttribute('aria-current', String(active));
    row.setAttribute('data-selected', String(active || (!timed && !current() && cue === history.at(-1))));
    play.title = ui('Replay practice caption');
    if (meaning.textContent !== translation) meaning.textContent = translation;
    for (const [action, label] of [
      [dictate, ui('Dictation')],
      [shadow, ui('Shadowing')],
    ] as const) {
      if (action.textContent === label) continue;
      action.textContent = label;
      action.title = practiceLabel(vi, action === dictate ? 'dictation' : 'shadowing', cue.time);
      action.setAttribute('aria-label', action.title);
    }
  }
  const timeline = subtitleWindow(list, follow, createRow, paint, () => options.preferences().youtubeAnchor);
  let filtered: HistoryCue[] = [];
  function update() {
    currentRun = undefined;
    tools.refresh(searching);
    const trackLines = options.timeline();
    timed = trackLines.length > 0;
    const lines = timed ? trackLines : history;
    drawer.classList.toggle('has-timeline', timed);
    const lang = language();
    const ui = (text: string) => translateFixedUi(text, lang);
    filter.query = search.value || '';
    const misses = !searching ? 0 : lines.filter((line) => line.score !== undefined && line.score < 100).length;
    const attempted = !searching ? 0 : lines.filter((line) => line.score !== undefined).length;
    const vi = lang === 'vi';
    if (!misses) filter.review = false;
    if (searching) follow.hidden = true;
    shortcuts();
    footer.setAttribute('aria-label', vi ? 'Phát và luyện tập' : 'Playback and practice');
    speed.value = String(options.speed());
    speed.title = vi ? 'Tốc độ phát' : 'Playback speed';
    speed.setAttribute('aria-label', speed.title);
    replay.title = vi ? 'Nghe lại' : 'Replay line';
    replay.setAttribute('aria-label', replay.title);
    replay.disabled = !!options.armed() || !(options.playingLine() || history.length);
    stats.hidden = !lines.length || !searching;
    heading.setAttribute('data-searching', String(searching));
    find.hidden = !lines.length;
    find.title = searching
      ? vi
        ? 'Đóng tìm kiếm'
        : 'Close search'
      : vi
        ? 'Tìm và lọc câu'
        : 'Search and filter lines';
    find.setAttribute('data-icon', searching ? 'back' : 'search');
    find.setAttribute('aria-label', find.title);
    find.setAttribute('aria-expanded', String(searching));
    search.hidden = !lines.length || !searching;
    follow.title = timed ? (vi ? 'Theo câu đang phát' : 'Follow playback') : vi ? '↑ Về câu mới' : '↑ Latest';
    follow.setAttribute('aria-label', follow.title);
    follow.setAttribute('data-icon', 'follow');
    recent.textContent = timed ? (vi ? 'Tất cả' : 'All') : vi ? 'Gần đây' : 'Recent';
    recent.setAttribute('aria-pressed', String(!filter.review && !filter.saved));
    recent.title = timed ? recent.textContent : vi ? 'Tối đa 30 câu vừa nghe' : 'Up to 30 recently heard lines';
    saved.textContent = vi ? 'Đã lưu' : 'Saved';
    saved.title = vi ? 'Câu vừa lưu trong danh sách này' : 'Saved lines in this list';
    saved.setAttribute('aria-pressed', String(filter.saved));
    review.hidden = !misses;
    review.setAttribute('aria-pressed', String(filter.review));
    review.textContent = (vi ? 'Cần ôn' : 'Review') + ' · ' + misses;
    progress.textContent = (vi ? 'Đã luyện ' : 'Practiced ') + attempted + ' / ' + lines.length;
    progress.hidden = !attempted;
    const query = filter.query.trim().normalize('NFC').toLowerCase();
    search.placeholder = lang === 'vi' ? 'Tìm câu hoặc bản dịch…' : 'Find a line or translation…';
    search.setAttribute('aria-label', search.placeholder);
    let count = 0;
    const matches = (line: HistoryCue) =>
      (!filter.saved || line.saved) &&
      (!filter.review || (line.score !== undefined && line.score !== 100)) &&
      (!query || [line.source, line.translation].some((text) => text.normalize('NFC').toLowerCase().includes(query)));
    counter.hidden = !timed || searching;
    if (timed) {
      if (rows.size) {
        for (const item of rows.values()) item.row.remove();
        rows.clear();
        drawer.scrollTop = 0;
      }
      let result = lines;
      if (query || filter.saved || filter.review) {
        const next = lines.filter(matches);
        if (next.length !== filtered.length || next.some((line, i) => line !== filtered[i])) filtered = next;
        result = filtered;
      }
      count = result.length;
      const playing = timeline.update(result, options.playingLine(), searching);
      counter.textContent = String(lines.length);
      counter.title = (playing >= 0 ? playing + 1 + ' / ' : '') + lines.length + (vi ? ' câu' : ' lines');
      counter.setAttribute('aria-label', counter.title);
    } else {
      if (timeline.active()) {
        timeline.clear();
        list.removeAttribute?.('role');
        filtered = [];
      }
      for (const [cue, { row }] of rows) {
        if (!history.includes(cue)) {
          if (row.contains((drawer.getRootNode?.() as ShadowRoot)?.activeElement))
            search.focus?.({ preventScroll: true });
          row.remove();
          rows.delete(cue);
        }
      }
      const atTop = !drawer.scrollTop;
      // Pin the actual row being read, even when the oldest row drops out at the 30-line limit.
      const anchor =
        !atTop && !searching
          ? ([...list.children].find(
              (row) =>
                (row as HTMLElement).offsetTop + (row as HTMLElement).offsetHeight >
                drawer.scrollTop + heading.clientHeight,
            ) as HTMLElement | undefined)
          : undefined;
      const before = anchor?.offsetTop;
      const live = current();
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
        item.row.hidden = !matches(cue);
        if (!item.row.hidden) count++;
        paint(item, cue, cue === live);
      }
      if (count && ![...rows.values()].some(({ row }) => !row.hidden && row.getAttribute('data-selected') === 'true')) {
        const first = [...rows.values()].reverse().find(({ row }) => !row.hidden);
        first?.row.setAttribute('data-selected', 'true');
      }
      if (anchor?.isConnected && before !== undefined) drawer.scrollTop += anchor.offsetTop - before;
    }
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
    const showSource = options.toolsOpen() || (!total && (!history.length || recover || state === 'unavailable'));
    browse.hidden = !!total || showSource || loading || searching;
    browse.disabled = track.busy;
    browse.title = vi ? 'Mở toàn bộ phụ đề từ bản chép lời YouTube' : 'Load all available YouTube subtitles';
    browse.setAttribute('aria-label', browse.title);
    browse.textContent = vi ? 'Tải toàn bộ' : 'Load all';
    load.hidden = !loading && !showSource;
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
    source.hidden = !showSource || !!total || loading || !options.settings() || recover || state === 'unavailable';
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
        lines.length && !count
          ? ui('No matches.')
          : vi
            ? 'Đã đồng bộ. Phát video để học câu đầu tiên.'
            : 'Synced. Play the video to hear the first line.',
      off: captionMessage(),
    }[panelState];
    if (empty.textContent !== panelMessage) empty.textContent = panelMessage;
    if (loading || total) listen.hidden = true;
    setTitle(vi ? 'Học cùng VocaMori' : 'Learn with VocaMori', vi ? 'Phụ đề' : 'Subtitles');
  }
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (timeline.active()) return timeline.focus();
    const first = [...history]
      .reverse()
      .map((cue) => rows.get(cue))
      .find((item) => item && !item.row.hidden);
    first?.play.focus?.();
  });
  search.addEventListener('input', () => {
    searching = true;
    drawer.scrollTop = 0;
    update();
  });
  update();
  if (!search.hidden) search.focus?.({ preventScroll: true });
  else if (!load.hidden && !history.length) load.focus?.({ preventScroll: true });
  else if (!enable.hidden) enable.focus?.({ preventScroll: true });
  else if (history.length || timeline.active()) find.focus?.({ preventScroll: true });
  else heading.querySelector?.<HTMLButtonElement>('.drawer-close')?.focus({ preventScroll: true });
  return Object.assign(update, {
    dismissSearch: () => tools.dismiss() || dismissSearch(),
    tick(video: HTMLVideoElement) {
      tools.tick(video);
      if (currentRun) options.guide.paint(currentRun.source, currentRun.cue, video.currentTime, true);
    },
    looping: tools.looping,
    stopRange: tools.cancel,
    range: tools.range,
    onSeek: tools.onSeek,
    dispose() {
      drawer.classList.remove('show-terms');
      drawer.classList.remove('original-only');
      tools.dispose();
      timeline.dispose();
      drawer.onscroll = null;
      drawer.classList.remove('has-timeline');
    },
    focusLine(cue: HistoryCue) {
      if (timeline.active()) return timeline.focus(cue);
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
