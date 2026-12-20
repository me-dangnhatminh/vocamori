import {
  YOUTUBE_INKS,
  YOUTUBE_HOVER,
  type YoutubePreferences,
  SUBTITLE_LANGUAGE_MODES,
  SUBTITLE_SPEED_OPTIONS,
  type SubtitleLanguageMode,
} from '@vocamori/shared';
import { currentFlow, flowNames, flowPatch, flows, inkNames } from './caption-options';
import { themes } from '@vocamori/ui/tokens';
import { markPaths } from '@vocamori/ui/assets/mark.ts';

const mark = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="50 50 412 412">${markPaths.map(({ fill, d }) => `<path fill="${fill}" d="${d}"/>`).join('')}</svg>`,
);
export const playerButtonStyle = `
html[data-vocamori-study] {
  --vm-page: ${themes.light.bgPage};
  --vm-primary: ${themes.light.actionPrimary};
}
html[data-vocamori-study]:has(#vocamori-study-panel[data-theme="dark"]) {
  --vm-page: ${themes.dark.bgPage};
}
#movie_player .ytp-right-controls .vocamori-control {
  position:relative; flex:none; width:var(--vocamori-button-size,40px); height:var(--vocamori-button-height,100%);
  vertical-align:top; padding:0; border:0; background:transparent; cursor:pointer;
}
#movie_player .vocamori-control::before {
  content:"";position:absolute;inset:50% auto auto 50%;transform:translate(-50%,-50%);
  width:26px;height:26px;background:url("data:image/svg+xml,${mark}") center / contain no-repeat;
  filter:drop-shadow(0 1px 2px #0006);
}
#movie_player .vocamori-control[data-off="true"]::before {opacity:.55;filter:grayscale(1)}
#movie_player .vocamori-control:focus-visible {outline:2px solid white;outline-offset:-4px;border-radius:8px}
#movie_player .vocamori-control[aria-expanded="true"]::after {
  content:"";position:absolute;bottom:5%;left:30%;width:40%;height:3px;background:${themes.dark.actionPrimary};border-radius:4px;
}`;

type Source = 'auto' | 'cc' | 'transcript';
interface MenuState {
  youtube: YoutubePreferences;
  vi: boolean;
  visible: boolean;
  lesson: boolean;
  focused: boolean;
  canFocus: boolean;
  practicing: boolean;
  hasCue: boolean;
  saved: boolean;
  saving: boolean;
  source: Source;
  sourceStatus: string;
  notice: boolean;
  language: string;
  target: string;
  mode: SubtitleLanguageMode;
  rate: number;
  pause: boolean;
  hasDraft: boolean;
  shortcutsEnabled: boolean;
  preferenceNotice: string;
}

interface Actions {
  triggerState: () => Pick<MenuState, 'vi' | 'visible'>;
  state: () => MenuState;
  available: () => boolean;
  toggle: () => void;
  keys: () => void;
  recovery: () => void;
  lesson: (focus: boolean) => void;
  replay: () => void;
  neighbor: (direction: 1 | -1) => void;
  save: () => void;
  source: (value: Source) => void;
  language: (value: string) => void;
  youtube: (
    patch: Partial<YoutubePreferences> & { subtitleMode?: SubtitleLanguageMode; autoPauseSubtitle?: boolean },
  ) => void;
  mode: (value: SubtitleLanguageMode) => void;
  rate: (value: number) => void;
  pause: () => void;
  more: () => void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function buildMenu(root: ShadowRoot, actions: Actions, dismiss: () => void) {
  const menu = element('section', 'player-menu');
  menu.setAttribute('role', 'dialog');
  menu.hidden = true;
  const heading = element('div', 'player-menu-heading');
  const name = element('strong', 'player-menu-name');
  name.textContent = 'VocaMori';
  const shortcuts = element('div', 'player-menu-shortcuts');
  const status = element('span', 'player-menu-status');
  status.setAttribute('role', 'status');
  const settings = element('div', 'player-menu-settings');
  function button(className: string, action: () => void, icon?: string) {
    const btn = element('button', 'hud-btn ' + className);
    btn.type = 'button';
    if (icon) btn.setAttribute('data-icon', icon);
    btn.addEventListener('click', (event) => {
      if (!event.isTrusted || !actions.available()) return;
      action();
      if (!menu.hidden) refresh();
    });
    return btn;
  }
  const advanced = element('details', 'player-advanced');
  const summary = element('summary', '');
  const scope = element('p', 'player-scope');
  const defaultsHint = element('p', 'player-scope');
  const reasonText = element('p', 'player-reason');
  reasonText.id = 'player-lock';
  const appearance = element('details', 'player-appearance');
  const appearanceTitle = element('summary', '');
  appearance.append(appearanceTitle);
  advanced.append(summary, scope, reasonText);
  const keys = button('player-keys', actions.keys);
  keys.setAttribute('role', 'switch');
  const recover = button('player-recover', () => {
    dismiss();
    actions.recovery();
  });
  const quick = element('div', 'player-quick');
  quick.id = 'player-quick';
  quick.append(defaultsHint);
  const adjust = button('player-adjust', () => {
    setAdjust(adjust.getAttribute('aria-expanded') !== 'true', actions.state().vi);
  });
  adjust.setAttribute('aria-controls', quick.id);
  const adjustTitle = element('span', '');
  const adjustValue = element('span', 'player-current');
  adjust.append(adjustTitle, adjustValue);
  const sourceTitle = element('span', '');
  const sourceValue = element('span', 'player-current');
  summary.append(sourceTitle, sourceValue);
  function adjustLabel(open: boolean, vi: boolean) {
    return open
      ? vi
        ? '‹ Ghi nhớ cho lần sau'
        : '‹ Saved for future videos'
      : vi
        ? 'Hiển thị, tốc độ'
        : 'Display & speed';
  }
  function setAdjust(open: boolean, vi: boolean) {
    adjust.setAttribute('aria-expanded', String(open));
    adjustTitle.textContent = adjustLabel(open, vi);
    menu.scrollTop = 0;
  }
  function setting<T extends string>(id: string, values: readonly T[], change: (value: T) => void) {
    const label = element('label', 'player-option');
    const text = element('span', '');
    const select = element('select', 'player-' + id);
    const entries = values.map((value) => {
      const opt = document.createElement('option');
      opt.value = value;
      select.append(opt);
      return opt;
    });
    label.append(text, select);
    const group =
      id === 'mode' || id === 'speed' ? quick : id === 'language' || id === 'source' ? advanced : appearance;
    group.append(label);
    select.addEventListener('change', (event) => {
      const value = values.find((item) => item === select.value);
      if (!event.isTrusted || !value || !actions.available()) return;
      change(value);
      if (!menu.hidden) refresh();
    });
    // Older profiles can still contain a language outside the current choices.
    const saved = document.createElement('option');
    saved.disabled = true;
    saved.hidden = true;
    select.append(saved);
    return (title: string, value: string, names: Record<T, string>, disabled = false, reason = '') => {
      text.textContent = title;
      entries.forEach((opt, i) => {
        const next = names[values[i]!];
        if (opt.textContent !== next) opt.textContent = next;
      });
      if (!values.some((item) => item === value)) {
        saved.value = value;
        saved.textContent = value;
      }
      label.title = reason;
      if (disabled) select.setAttribute('aria-describedby', reasonText.id);
      else select.removeAttribute('aria-describedby');
      if (id === 'mode') {
        const multi = entries[values.indexOf('multilingual' as T)];
        if (multi) multi.disabled = multi.hidden = value !== 'multilingual';
      }
      if (select.value !== value) select.value = value;
      select.disabled = disabled;
    };
  }
  const power = button('player-power', actions.toggle);
  power.setAttribute('role', 'switch');
  const layouts = element('div', 'player-layouts');
  const openLesson = (focus: boolean) => {
    dismiss();
    actions.lesson(focus);
  };
  const learn = button('player-learn', () => openLesson(false), 'panel');
  const focus = button('player-focus', () => openLesson(true), 'focus');
  layouts.append(learn, focus);
  const replay = button(
    'player-replay',
    () => {
      dismiss();
      actions.replay();
    },
    'replay',
  );
  const save = button('player-save', actions.save, 'save');
  const preset = setting('preset', ['watch', 'study', 'listen', 'custom'] as const, (value) => {
    if (value === 'custom') {
      advanced.open = true;
      return;
    }
    const study = value === 'study',
      listening = value === 'listen';
    actions.youtube({
      subtitleMode: 'bilingual',
      autoPauseSubtitle: false,
      ...flowPatch(listening ? 'listen' : 'karaoke'),
      youtubeHover: listening ? 'off' : study ? 'all' : 'saved',
      youtubePause: study,
      youtubeHighlights: !listening,
      youtubeBuffer: true,
      youtubeForms: true,
      youtubePhrases: true,
    });
  });
  const language = setting('language', ['en', 'vi'] as const, actions.language);
  const source = setting('source', ['auto', 'cc', 'transcript'] as const, actions.source);
  const mode = setting('mode', SUBTITLE_LANGUAGE_MODES, actions.mode);
  const speeds = SUBTITLE_SPEED_OPTIONS.map(String);
  const speed = setting('speed', speeds, (value) => actions.rate(Number(value)));
  const flow = setting('flow', flows, (value) => actions.youtube(flowPatch(value)));
  const ink = setting('ink', YOUTUBE_INKS, (youtubeInk) => actions.youtube({ youtubeInk }));
  const hover = setting('hover', YOUTUBE_HOVER, (youtubeHover) => actions.youtube({ youtubeHover }));
  function toggle(
    key: 'youtubePause' | 'youtubeHighlights' | 'youtubeBuffer' | 'youtubeForms' | 'youtubePhrases',
    en: string,
    vi: string,
  ) {
    const control = button('player-switch', () => actions.youtube({ [key]: !actions.state().youtube[key] }));
    control.setAttribute('role', 'switch');
    appearance.append(control);
    return (s: MenuState) => {
      control.textContent = s.vi ? vi : en;
      control.setAttribute('aria-checked', String(s.youtube[key]));
      control.disabled = s.practicing;
      if (control.disabled) control.setAttribute('aria-describedby', reasonText.id);
      else control.removeAttribute('aria-describedby');
    };
  }
  const toggles = [
    toggle('youtubePause', 'Pause on hover', 'Dừng khi rê chuột'),
    toggle('youtubeHighlights', 'Mark saved words', 'Đánh dấu từ đã lưu'),
    toggle('youtubeForms', 'Include word forms', 'Cả biến thể từ'),
    toggle('youtubePhrases', 'Include phrases', 'Cả cụm từ'),
    toggle('youtubeBuffer', 'Translate ahead', 'Dịch trước'),
  ];
  const rates = Object.fromEntries(speeds.map((value) => [value, value + '×']));
  const previousLine = button('player-prev', () => actions.neighbor(-1), 'prev');
  const nextLine = button('player-next', () => actions.neighbor(1), 'next');
  const pause = button('player-pause', actions.pause, 'pause');
  pause.setAttribute('role', 'switch');
  const more = button(
    'player-more',
    () => {
      dismiss();
      actions.more();
    },
    'tools',
  );
  heading.append(name, power);
  shortcuts.append(layouts, previousLine, replay, nextLine, save);
  quick.append(pause);
  advanced.append(appearance, keys, more);
  settings.append(adjust, quick, advanced);
  menu.append(heading, status, recover, shortcuts, settings);
  for (const type of ['click', 'dblclick', 'keydown', 'keyup', 'pointerdown', 'wheel'])
    menu.addEventListener(type, (e) => e.stopPropagation());
  root.append(menu);

  let previous: MenuState | undefined;
  function refresh() {
    const s = actions.state();
    // Layout runs on pointer movement and video updates, even while a select is open.
    if (previous && (Object.keys(s) as (keyof MenuState)[]).every((key) => previous?.[key] === s[key])) return;
    previous = s;
    const { vi } = s;
    const label = vi ? 'VocaMori trên video này' : 'VocaMori on this video';
    menu.setAttribute('aria-label', label);
    power.setAttribute('aria-label', label);
    power.setAttribute('aria-checked', String(s.visible));
    power.textContent = vi ? 'Video này' : 'This video';
    const adjusting = s.visible && adjust.getAttribute('aria-expanded') === 'true';
    const labelText = adjustLabel(adjusting, vi);
    if (adjustTitle.textContent !== labelText) adjustTitle.textContent = labelText;
    adjust.setAttribute('aria-expanded', String(adjusting));
    if (!s.visible) advanced.open = false;
    defaultsHint.textContent = vi ? 'Ghi nhớ cho lần sau' : 'Remembered for future videos';
    scope.textContent = vi
      ? 'Ngôn ngữ và nguồn chỉ áp dụng cho video này.'
      : 'Language and source apply to this video only.';
    appearanceTitle.textContent = vi ? 'Mẫu và hiển thị · Ghi nhớ' : 'Presets & appearance · Saved';
    keys.textContent = vi ? 'Phím tắt chữ · Phiên này' : 'Letter shortcuts · This session';
    keys.setAttribute('aria-checked', String(s.shortcutsEnabled));
    recover.hidden = !s.visible || s.hasCue || s.lesson || advanced.open;
    recover.textContent = vi ? 'Mở bài học để chọn nguồn' : 'Open lesson for caption options';
    settings.hidden = shortcuts.hidden = !s.visible;
    learn.textContent = vi ? 'Bảng bên' : 'Side panel';
    focus.textContent = vi ? 'Tập trung' : 'Focus mode';
    learn.setAttribute('aria-pressed', String(s.lesson && !s.focused));
    focus.setAttribute('aria-pressed', String(s.focused));
    focus.disabled = !s.canFocus && !s.focused;
    focus.title = focus.disabled
      ? vi
        ? 'Thoát toàn màn hình hoặc mở rộng cửa sổ'
        : 'Exit fullscreen or enlarge the window'
      : '';
    replay.textContent = replay.title = vi ? 'Nghe lại' : 'Replay';
    save.title = s.saving
      ? vi
        ? 'Đang lưu…'
        : 'Saving…'
      : s.saved
        ? vi
          ? 'Đã lưu'
          : 'Saved'
        : vi
          ? 'Lưu câu'
          : 'Save line';
    previousLine.hidden = nextLine.hidden = !s.lesson || s.practicing;
    previousLine.title = vi ? 'Câu trước (A)' : 'Previous line (A)';
    nextLine.title = vi ? 'Câu sau (D)' : 'Next line (D)';
    sourceTitle.textContent = advanced.open ? (vi ? '‹ Quay lại' : '‹ Back') : vi ? 'Nguồn và mẫu' : 'Source & presets';
    save.textContent = save.title;
    for (const item of [replay, save, previousLine, nextLine]) item.setAttribute('aria-label', item.title);
    replay.disabled = !s.hasCue;
    save.disabled = !s.hasCue || s.saved || s.saving;
    save.setAttribute('aria-pressed', String(s.saved));
    const lock = s.practicing
      ? vi
        ? 'Thoát bài tập để đổi nguồn hoặc ngôn ngữ'
        : 'Leave the exercise to change source or language'
      : '';
    const pair = s.language.toUpperCase() + ' → ' + s.target.toUpperCase();
    language(
      vi ? 'Ngôn ngữ' : 'Languages',
      ['en', 'vi'].includes(s.language) ? s.language : pair,
      {
        en: s.language === 'en' ? pair : 'EN → VI',
        vi: s.language === 'vi' ? pair : 'VI → EN',
      },
      s.hasDraft || s.practicing,
      lock ||
        (s.hasDraft ? (vi ? 'Hoàn tất bài đang làm để đổi ngôn ngữ' : 'Finish your draft to change languages') : ''),
    );
    source(
      vi ? 'Nguồn phụ đề' : 'Caption source',
      s.source,
      { auto: vi ? 'Tự động' : 'Automatic', cc: 'YouTube CC', transcript: vi ? 'Bản chép lời' : 'Transcript' },
      s.practicing,
      lock,
    );
    const modeNames = {
      original: vi ? 'Bản gốc' : 'Original',
      target: vi ? 'Bản dịch' : 'Translation',
      bilingual: vi ? 'Song ngữ' : 'Bilingual',
      multilingual: vi ? 'Đa ngôn ngữ' : 'Multilingual',
      blur: vi ? 'Làm mờ bản dịch' : 'Blur translation',
    };
    mode(vi ? 'Hiển thị' : 'Display', s.mode, modeNames);
    adjustValue.textContent = modeNames[s.mode] + ' · ' + s.rate + '×';
    sourceValue.textContent = pair;
    const sourceHint = vi ? 'Nguồn, ngôn ngữ và mẫu' : 'Source, languages & presets';
    summary.title = advanced.open ? '' : sourceHint;
    const y = s.youtube;
    const display = currentFlow(y);
    const defaults = s.mode === 'bilingual' && !s.pause && y.youtubeBuffer && y.youtubeForms && y.youtubePhrases;
    const choice = !defaults
      ? 'custom'
      : display === 'karaoke' && y.youtubeHighlights && y.youtubePause && y.youtubeHover === 'all'
        ? 'study'
        : display === 'karaoke' && y.youtubeHighlights && !y.youtubePause && y.youtubeHover === 'saved'
          ? 'watch'
          : y.youtubeDisplay === 'listen' && !y.youtubeHighlights && !y.youtubePause && y.youtubeHover === 'off'
            ? 'listen'
            : 'custom';
    preset(
      vi ? 'Chế độ' : 'Preset',
      choice,
      {
        watch: vi ? 'Xem' : 'Watch',
        study: vi ? 'Học' : 'Study',
        listen: vi ? 'Luyện nghe' : 'Listen',
        custom: vi ? 'Tùy chỉnh' : 'Custom',
      },
      s.practicing,
    );
    const disabled = s.practicing || s.mode === 'target';
    reasonText.hidden = !(disabled || s.hasDraft);
    reasonText.textContent = [
      lock ||
        (s.hasDraft ? (vi ? 'Hoàn tất bản nháp để đổi ngôn ngữ.' : 'Finish your draft to change languages.') : ''),
      s.mode === 'target'
        ? vi
          ? 'Bật dòng gốc để chỉnh màu và cách đọc.'
          : 'Show the original to change its color and timing.'
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (s.practicing)
      reasonText.textContent = vi
        ? 'Thoát bài tập để đổi nguồn, ngôn ngữ hoặc kiểu hiển thị.'
        : 'Leave the exercise to change source, language or reading style.';
    flow(vi ? 'Dòng gốc (ước tính)' : 'Original (estimated)', display, flowNames(vi), disabled);
    ink(vi ? 'Màu tô' : 'Highlight color', y.youtubeInk, inkNames(vi), disabled);
    hover(
      vi ? 'Tra khi rê chuột' : 'Quick lookup',
      y.youtubeHover,
      {
        off: vi ? 'Chỉ khi nhấp' : 'Click only',
        saved: vi ? 'Từ đã lưu' : 'Saved words',
        all: vi ? 'Mọi từ' : 'All words',
      },
      s.practicing,
    );
    toggles.forEach((row) => row(s));
    speed(vi ? 'Tốc độ phát' : 'Playback speed', String(s.rate), rates);
    pause.setAttribute('aria-checked', String(s.pause));
    pause.textContent = vi ? 'Tự dừng sau mỗi câu' : 'Pause after each line';
    more.textContent = vi ? 'Thêm công cụ' : 'More tools';
    const message = s.visible
      ? s.preferenceNotice ||
        (s.saved && !s.notice
          ? vi
            ? 'Câu đã lưu · Xem trong bài học'
            : 'Saved line · Find it in the lesson'
          : s.sourceStatus)
      : vi
        ? 'Đã tắt cho video này'
        : 'Off for this video';
    status.setAttribute('data-routine', String(s.hasCue && !s.notice && !s.preferenceNotice && !s.saved));
    status.hidden = !message;
    if (status.textContent !== message) status.textContent = message;
  }
  advanced.addEventListener('toggle', () => {
    if (!advanced.open) appearance.open = false;
    else adjust.setAttribute('aria-expanded', 'false');
    menu.scrollTop = 0;
    previous = undefined;
    if (!menu.hidden) refresh();
  });
  appearance.addEventListener('toggle', () => {
    if (advanced.open) menu.scrollTop = 0;
  });
  return {
    menu,
    reset() {
      advanced.open = appearance.open = false;
      setAdjust(false, actions.state().vi);
    },
    refresh,
    back() {
      if (adjust.getAttribute('aria-expanded') === 'true' && adjust.offsetWidth) {
        setAdjust(false, actions.state().vi);
        adjust.focus();
        return true;
      }
      if (!advanced.open) return false;
      if (appearance.open) {
        appearance.open = false;
        appearanceTitle.focus();
      } else {
        advanced.open = false;
        summary.focus();
      }
      return true;
    },
    focus: () => (settings.hidden ? power : learn).focus({ preventScroll: true }),
  };
}

export function createPlayerControls(root: ShadowRoot, actions: Actions) {
  let trigger: HTMLButtonElement | undefined;
  let popup: ReturnType<typeof buildMenu> | undefined;
  let events: AbortController | undefined;
  function close(focus = false) {
    if (!popup || popup.menu.hidden) return;
    popup.menu.hidden = true;
    popup.reset();
    events?.abort();
    trigger?.setAttribute('aria-expanded', 'false');
    if (focus) trigger?.focus({ preventScroll: true });
  }
  function detach() {
    close();
    trigger?.remove();
    trigger = undefined;
  }
  function toggle() {
    if (!actions.available()) return;
    if (popup && !popup.menu.hidden) return close(true);
    popup ??= buildMenu(root, actions, () => close(true));
    const { menu } = popup;
    popup.refresh();
    menu.hidden = false;
    trigger?.setAttribute('aria-expanded', 'true');
    events = new AbortController();
    const options = { capture: true, signal: events.signal };
    function outside(event: Event) {
      const path = event.composedPath();
      if (!path.includes(menu) && (!trigger || !path.includes(trigger))) close();
    }
    document.addEventListener('pointerdown', outside, options);
    document.addEventListener('focusin', outside, options);
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!popup?.back()) close(true);
      },
      options,
    );
    menu.scrollTop = 0;
    popup.focus();
  }
  function refresh() {
    if (!trigger) {
      if (popup && !popup.menu.hidden) popup.refresh();
      return;
    }
    const { vi, visible } = actions.triggerState();
    const title = vi ? 'VocaMori · Học và cài đặt' : 'VocaMori · Learn and settings';
    if (trigger.title !== title) {
      trigger.title = title;
      trigger.setAttribute('aria-label', title);
    }
    if (trigger.dataset.off !== String(!visible)) trigger.dataset.off = String(!visible);
    if (popup && !popup.menu.hidden) popup.refresh();
  }
  function mount(player: HTMLElement) {
    const controls = player.querySelector<HTMLElement>('.ytp-chrome-bottom .ytp-right-controls');
    const cc = controls?.querySelector<HTMLButtonElement>('.ytp-subtitles-button');
    const gear = controls?.querySelector<HTMLButtonElement>('.ytp-settings-button');
    const anchor = cc?.offsetWidth ? cc : (gear ?? cc);
    const bounds = player.getBoundingClientRect();
    if (controls && (!trigger || !controls.contains(trigger))) {
      // YouTube may clone the bar along with our button but without its listeners.
      controls.querySelectorAll('.ytp-button.vocamori-control').forEach((copy) => copy.remove());
    }
    if (!controls || !anchor?.parentElement || bounds.width < 600 || bounds.height < 230) {
      if (trigger) detach();
      return false;
    }
    if (!trigger) {
      trigger = element('button', 'ytp-button vocamori-control');
      trigger.type = 'button';
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.addEventListener('click', (event) => {
        event.stopPropagation();
        if (event.isTrusted && event.currentTarget === trigger) toggle();
      });
    }
    if (trigger.nextElementSibling !== anchor) anchor.before(trigger);
    for (const [key, size] of [
      ['--vocamori-button-size', anchor.offsetWidth],
      ['--vocamori-button-height', anchor.offsetHeight],
    ] as const) {
      if (size && trigger.style.getPropertyValue(key) !== size + 'px') trigger.style.setProperty(key, size + 'px');
    }
    refresh();
    const mounted = trigger.offsetWidth > 0 && trigger.offsetHeight > 0;
    if (!mounted) close();
    return mounted;
  }
  return {
    mount,
    toggle,
    detach,
    refresh,
    focus: () => trigger?.focus({ preventScroll: true }),
    open: () => !!popup && !popup.menu.hidden,
  };
}
