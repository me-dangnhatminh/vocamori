import { YOUTUBE_INKS } from '@vocamori/shared';
import { currentFlow, flowNames, flowPatch, flows, inkNames } from './caption-options';
import { button, stamp, type DrawerOptions, type HistoryCue } from './drawers';

import { indexTerms } from './study-model';

export function studyTools(options: DrawerOptions, list: HTMLElement) {
  const { drawer, view, track } = options;
  const label = (en: string, vi: string) => (options.language() === 'vi' ? vi : en);
  const bar = document.createElement('div');
  bar.className = 'study-toolbar';
  const toggle = button('hud-btn vocabulary-tab', () => {
    menu.hidden = true;
    showTerms = true;
    revision = -1;
    refresh();
    back.focus({ preventScroll: true });
  });
  const back = button('hud-btn vocabulary-back', () => {
    showTerms = false;
    refresh();
    gear.focus({ preventScroll: true });
  });
  back.setAttribute('data-icon', 'back');
  const gear = button('hud-btn guide-toggle', () => {
    menu.hidden = !menu.hidden;
    refresh();
  });
  gear.setAttribute('data-icon', 'more');
  const menu = document.createElement('div');
  menu.className = 'study-menu guide-menu';
  menu.hidden = true;
  const note = document.createElement('small');
  const highlight = button('hud-btn', () =>
    options.setYoutube({ youtubeHighlights: !options.preferences().youtubeHighlights }),
  );
  const translation = button('hud-btn', options.toggleTranslation);
  const pause = button('hud-btn', () => options.setYoutube({ youtubePause: !options.preferences().youtubePause }));
  const choices: Array<() => void> = [];
  function choice<T extends string>(
    en: string,
    vi: string,
    values: readonly T[],
    english: string[],
    vietnamese: string[],
    get: () => T,
    set: (value: T) => void,
  ) {
    const row = document.createElement('label'),
      name = document.createElement('span'),
      select = document.createElement('select');
    const items = values.map((value) => {
      const opt = document.createElement('option');
      opt.value = value;
      select.append(opt);
      return opt;
    });
    select.addEventListener('change', () => set(select.value as T));
    choices.push(() => {
      name.textContent = label(en, vi);
      items.forEach((opt, i) => (opt.textContent = label(english[i]!, vietnamese[i]!)));
      select.value = get();
    });
    row.append(name, select);
    menu.append(row);
  }
  const overlay = button('hud-btn', () =>
    options.setYoutube({ youtubeOverlay: !options.preferences().youtubeOverlay }),
  );
  menu.append(toggle, translation, overlay, pause, highlight);
  choice(
    'Original line',
    'Dòng gốc',
    flows,
    flows.map((v) => flowNames(false)[v]),
    flows.map((v) => flowNames(true)[v]),
    () => currentFlow(options.preferences()),
    (value) => options.setYoutube(flowPatch(value)),
  );
  choice(
    'Highlight color',
    'Màu tô',
    YOUTUBE_INKS,
    YOUTUBE_INKS.map((v) => inkNames(false)[v]),
    YOUTUBE_INKS.map((v) => inkNames(true)[v]),
    () => options.preferences().youtubeInk,
    (youtubeInk) => options.setYoutube({ youtubeInk }),
  );
  choice(
    'Hover lookup',
    'Tra khi rê chuột',
    ['off', 'saved', 'all'] as const,
    ['Off', 'Saved', 'All'],
    ['Tắt', 'Đã lưu', 'Tất cả'],
    () => options.preferences().youtubeHover,
    (youtubeHover) => options.setYoutube({ youtubeHover }),
  );
  choice(
    'Current line',
    'Câu đang phát',
    ['top', 'second', 'center'] as const,
    ['Top', 'Second', 'Center'],
    ['Dòng đầu', 'Dòng 2', 'Giữa'],
    () => options.preferences().youtubeAnchor,
    (youtubeAnchor) => options.setYoutube({ youtubeAnchor }),
  );
  choice(
    'Font size',
    'Cỡ chữ',
    ['sm', 'md', 'lg'] as const,
    ['Small', 'Medium', 'Large'],
    ['Nhỏ', 'Vừa', 'Lớn'],
    options.font,
    options.resizeText,
  );
  choice(
    'Theme',
    'Giao diện',
    ['auto', 'light', 'dark'] as const,
    ['YouTube', 'Light', 'Dark'],
    ['YouTube', 'Sáng', 'Tối'],
    () => options.preferences().youtubeTheme,
    (youtubeTheme) => options.setYoutube({ youtubeTheme }),
  );
  menu.append(note);
  const vocabulary = document.createElement('div');
  vocabulary.className = 'lesson-vocabulary';
  const all = button('hud-btn term-filter', () => {
    onlySaved = !onlySaved;
    load();
  });
  const entries = document.createElement('div');
  vocabulary.append(all, entries);
  drawer.append(vocabulary);
  let showTerms = false,
    onlySaved = true,
    revision = -1;
  let terms: [string, HistoryCue[]][] = [];
  let ticket = 0;
  let source: HistoryCue[] | undefined;
  let last: HistoryCue | undefined;
  function load() {
    const lines = options.timeline().length ? options.timeline() : options.history;
    revision = view.version();
    source = lines;
    last = lines.at(-1);
    const current = ++ticket;
    const result = new Map<string, HistoryCue[]>();
    const language = track().language;
    entries.textContent = label('Finding words…', 'Đang tìm từ…');
    function collect(offset: number) {
      if (ticket !== current || !showTerms) return;
      indexTerms(lines.slice(offset, offset + 200), language, view.match, onlySaved, result);
      if (offset + 200 < lines.length) {
        requestAnimationFrame(() => collect(offset + 200));
        return;
      }
      terms = [...result].sort((a, b) => b[1].length - a[1].length);
      show();
    }
    collect(0);
  }
  function show() {
    entries.replaceChildren();
    all.textContent =
      (onlySaved ? label('Saved', 'Đã lưu') : label('All', 'Tất cả')) +
      ' · ' +
      terms.length +
      '  /  ' +
      (onlySaved ? label('Show all', 'Xem tất cả') : label('Show saved', 'Xem đã lưu'));
    if (!terms.length)
      entries.textContent = label('No matching words in these lines.', 'Chưa có từ phù hợp trong các câu này.');
    function batch(start: number) {
      for (const [term, hits] of terms.slice(start, start + 40)) {
        const entry = document.createElement('details'),
          title = document.createElement('summary');
        title.textContent = term + ' · ' + hits.length + label(' lines', ' câu');
        entry.append(title);
        entry.addEventListener('toggle', () => {
          if (!entry.open || entry.children.length > 1) return;
          const lookup = button('hud-btn', () => view.open(term, hits[0]!.source, lookup));
          lookup.textContent = label('Look up', 'Tra từ');
          entry.append(lookup);
          function stamps(offset: number) {
            for (const cue of hits.slice(offset, offset + 20)) {
              const link = button('hud-btn', () => {
                showTerms = false;
                refresh();
                options.replay(cue);
              });
              link.textContent = stamp(cue.time);
              entry.append(link);
            }
            if (hits.length > offset + 20) {
              const more = button('hud-btn', () => {
                more.remove();
                stamps(offset + 20);
              });
              more.textContent = label('More', 'Thêm');
              entry.append(more);
            }
          }
          stamps(0);
        });
        entries.append(entry);
      }
      if (start + 40 < terms.length) {
        const more = button('hud-btn', () => {
          more.remove();
          batch(start + 40);
        });
        more.textContent = label('More words', 'Thêm từ');
        entries.append(more);
      }
    }
    batch(0);
  }
  let choosing = false,
    first: HistoryCue | undefined,
    range: { start: number; end: number } | undefined;
  const ab = button('hud-btn loop-ab', () => {
    if (choosing || range) return cancel();
    options.pause();
    choosing = true;
    showTerms = false;
    refresh();
    options.layout();
  });
  const message = document.createElement('span');
  message.setAttribute('role', 'status');
  message.className = 'range-message';
  bar.append(gear, menu);
  function cancel() {
    range = first = undefined;
    choosing = false;
    refresh();
    options.layout();
  }
  function replay(cue: HistoryCue) {
    if (!choosing) {
      options.replay(cue);
      return;
    }
    if (!first) {
      first = cue;
      refresh();
      return;
    }
    const start = Math.min(cue.time, first.time);
    const end = (cue.time >= first.time ? cue : first).end;
    if (!end || end <= start) return cancel();
    range = { start, end };
    choosing = false;
    first = undefined;
    options.beginRange(start);
    refresh();
  }
  function refresh(searching = false) {
    const timed = options.timeline().length > 0;
    drawer.classList.toggle('original-only', !options.showTranslation());
    if (!timed) {
      range = first = undefined;
      choosing = false;
    }
    if (searching) {
      showTerms = false;
      menu.hidden = true;
      choosing = false;
      first = undefined;
    }
    bar.hidden = searching || (!timed && !options.history.length);
    list.hidden = !bar.hidden && showTerms;
    drawer.classList.toggle('show-terms', list.hidden);
    vocabulary.hidden = !list.hidden;
    toggle.textContent = label('Vocabulary', 'Từ vựng');
    toggle.hidden = choosing || showTerms;
    back.hidden = !list.hidden;
    back.textContent = toggle.textContent;
    back.title = label('Back to subtitles', 'Về phụ đề');
    back.setAttribute('aria-label', back.title);
    gear.title = label('More options', 'Tùy chọn khác');
    gear.setAttribute('aria-label', gear.title);
    gear.setAttribute('aria-expanded', String(!menu.hidden));
    ab.hidden = !timed || showTerms;
    ab.textContent = choosing ? label('Cancel', 'Hủy') : range ? label('Stop A–B', 'Dừng A–B') : 'A–B';
    ab.title = choosing || range ? ab.textContent : label('Loop between two lines', 'Lặp đoạn giữa hai câu');
    ab.setAttribute('aria-pressed', String(choosing || !!range));
    message.textContent = choosing
      ? first
        ? label('Pick last line', 'Chọn câu cuối')
        : label('Pick first line', 'Chọn câu đầu')
      : range
        ? stamp(range.start) + ' – ' + stamp(range.end)
        : '';
    choices.forEach((f) => f());
    overlay.textContent = label('Also show on video', 'Hiện cả trên video');
    overlay.setAttribute('aria-pressed', String(options.preferences().youtubeOverlay));
    note.textContent = label(
      'Estimated from line timing. Live CC uses line focus.',
      'Ước tính theo thời gian câu. CC trực tiếp chỉ tô câu.',
    );
    translation.textContent = label('Show translation', 'Hiện bản dịch');
    translation.setAttribute('aria-pressed', String(options.showTranslation()));
    pause.textContent = label('Pause on hover', 'Dừng khi rê chuột');
    pause.setAttribute('aria-pressed', String(options.preferences().youtubePause));
    highlight.textContent = label('Mark saved words', 'Gạch chân từ đã lưu');
    highlight.setAttribute('aria-pressed', String(options.preferences().youtubeHighlights));
    const lines = timed ? options.timeline() : options.history;
    if (showTerms && (revision !== view.version() || source !== lines || last !== lines.at(-1))) load();
  }
  function tick(video: HTMLVideoElement) {
    if (!range || video.seeking || (video.paused && !video.ended) || video.currentTime < range.end) return;
    const ended = video.ended;
    video.currentTime = range.start;
    if (ended) void video.play()?.catch(cancel);
  }
  function onSeek(time: number) {
    if (range && (time < range.start - 0.05 || time >= range.end + 0.05)) cancel();
  }
  function dismiss() {
    if (!menu.hidden) {
      menu.hidden = true;
      gear.setAttribute('aria-expanded', 'false');
      gear.focus();
      return true;
    }
    if (choosing) {
      cancel();
      return true;
    }
    if (showTerms) {
      back.click();
      return true;
    }
    return false;
  }
  bar.addEventListener('focusout', (e) => {
    if (e.relatedTarget instanceof Node && !bar.contains(e.relatedTarget)) {
      menu.hidden = true;
      gear.setAttribute('aria-expanded', 'false');
    }
  });
  return {
    bar,
    back,
    ab,
    message,
    replay,
    refresh,
    tick,
    onSeek,
    dismiss,
    dispose() {
      ticket++;
    },
    range: { toggle: () => ab.click(), active: () => !!range || choosing, available: () => !bar.hidden && !ab.hidden },
    looping: () => !!range,
    cancel,
  };
}
