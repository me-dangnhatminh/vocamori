import { type YoutubePreferences } from '@vocamori/shared';
import { button, stamp, type DrawerOptions, type HistoryCue } from './drawers';

import { indexTerms } from './study-model';

export function studyTools(options: DrawerOptions, heading: Element, list: HTMLElement) {
  const { drawer, view, track } = options;
  const label = (en: string, vi: string) => (options.language() === 'vi' ? vi : en);
  const bar = document.createElement('div');
  bar.className = 'study-toolbar';
  const toggle = button('hud-btn vocabulary-tab', () => {
    showTerms = !showTerms;
    revision = -1;
    refresh();
  });
  const gear = button('hud-btn guide-toggle', () => {
    menu.hidden = !menu.hidden;
    refresh();
  });
  gear.textContent = '•••';
  const menu = document.createElement('div');
  menu.className = 'study-menu guide-menu';
  menu.hidden = true;
  const mode = document.createElement('select');
  for (const key of ['progress', 'word', 'line']) {
    const item = document.createElement('option');
    item.value = key;
    mode.append(item);
  }
  mode.addEventListener('change', () =>
    options.setYoutube({ youtubeGuide: mode.value as YoutubePreferences['youtubeGuide'] }),
  );
  const title = document.createElement('label'),
    description = document.createElement('span');
  title.append(description, mode);
  const note = document.createElement('small');
  const highlight = button('hud-btn', () =>
    options.setYoutube({ youtubeHighlights: !options.preferences().youtubeHighlights }),
  );
  const translation = button('hud-btn', options.toggleTranslation);
  const pause = button('hud-btn', () => options.setYoutube({ youtubePause: !options.preferences().youtubePause }));
  menu.append(translation, pause, highlight, title, note);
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
  });
  const message = document.createElement('span');
  message.setAttribute('role', 'status');
  bar.append(toggle, ab, message, gear, menu);
  heading.append(bar);
  function cancel() {
    range = first = undefined;
    choosing = false;
    refresh();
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
    toggle.textContent = showTerms ? label('Back to lines', 'Về phụ đề') : label('Vocabulary', 'Từ vựng');
    toggle.hidden = choosing;
    toggle.setAttribute('aria-pressed', String(showTerms));
    gear.title = label('Display settings', 'Cài đặt hiển thị');
    gear.setAttribute('aria-label', gear.title);
    gear.setAttribute('aria-expanded', String(!menu.hidden));
    ab.hidden = !timed || showTerms;
    ab.textContent = choosing ? label('Cancel', 'Hủy') : range ? label('Stop A–B', 'Dừng A–B') : 'A–B';
    ab.setAttribute('aria-pressed', String(choosing || !!range));
    message.textContent = choosing
      ? first
        ? label('Pick last line', 'Chọn câu cuối')
        : label('Pick first line', 'Chọn câu đầu')
      : range
        ? stamp(range.start) + ' – ' + stamp(range.end)
        : '';
    description.textContent = label('Highlight', 'Tô sáng');
    const labels = [label('Progress', 'Tiến trình'), label('Word', 'Từng từ'), label('Line', 'Cả câu')];
    labels.forEach((text, i) => {
      mode.children[i]!.textContent = text;
    });
    mode.value = options.preferences().youtubeGuide;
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
      gear.focus();
      return true;
    }
    if (choosing) {
      cancel();
      return true;
    }
    if (showTerms) {
      showTerms = false;
      refresh();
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
    replay,
    refresh,
    tick,
    onSeek,
    dismiss,
    dispose() {
      ticket++;
    },
    looping: () => !!range,
    cancel,
  };
}
