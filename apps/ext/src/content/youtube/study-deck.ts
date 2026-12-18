import { maskDictationPrompt, SUBTITLE_SPEED_OPTIONS } from '@vocamori/shared';
import { button, lineSave, stamp, type DrawerOptions, type HistoryCue } from './drawers';
import type { openPractice } from './practice-view';
import { firstAfter } from './watch-transcript';
import { subtitleWindow } from './subtitle-window';

// The shared word card can be in the page or the fullscreen player.
export function lookupIsOpen() {
  return !!document.getElementById?.('vocamori-web-tools-root')?.shadowRoot?.querySelector('.bubble.open');
}

type Practice = ReturnType<typeof openPractice>;

// The selected exercise owns its input. Moving it must not create a second
// editor, reset its selection or replace the scoring target during playback.
function practiceRail(options: DrawerOptions, exercise: Practice) {
  const { drawer } = options;
  let currentText: HTMLElement | undefined;
  const list = document.createElement('div');
  list.className = 'history-list practice-lines';
  const follow = button('hud-btn follow-practice', () => timeline.follow());
  drawer.append(list, follow);
  drawer.classList.add('has-timeline');
  const timeline = subtitleWindow(
    list,
    follow,
    (line) => {
      const row = document.createElement('div'),
        play = button('cue-row', () => exercise.chooseLine(line));
      row.className = 'history-item';
      const time = document.createElement('span'),
        text = document.createElement('span'),
        meaning = document.createElement('span');
      time.className = 'cue-time';
      time.textContent = stamp(line.time);
      text.className = 'cue-orig';
      meaning.className = 'cue-trans';
      play.append(time, text, meaning);
      row.append(play);
      return { row, play, text, meaning };
    },
    ({ row, play, text, meaning }, line, active) => {
      row.setAttribute('data-selected', String(active));
      play.setAttribute('aria-current', String(active));
      const hidden = active && (!exercise.speaking || exercise.masked());
      const masked = hidden && (exercise.speaking || options.preferences().youtubeDictationBoxes);
      if (masked) {
        text.replaceChildren(
          ...line.source.split(/\s+/u).map((word) => {
            const part = document.createElement('span');
            part.className = 'hidden-word';
            part.style.width = Math.min(16, Array.from(word).length * 0.5 + 1) + 'em';
            return part;
          }),
        );
      } else if (exercise.speaking && active) {
        currentText = text;
        options.guide.render(text, line);
      } else text.textContent = hidden ? maskDictationPrompt(line.source).replace(/\p{N}/gu, '•') : line.source;
      meaning.textContent =
        active && !(exercise.speaking ? exercise.translated() : options.preferences().youtubeDictationTranslation)
          ? ''
          : line.translation;
      if (active)
        play.setAttribute('aria-label', (options.language() === 'vi' ? 'Nghe lại ' : 'Replay ') + stamp(line.time));
      else play.removeAttribute('aria-label');
    },
    () => options.preferences().youtubeAnchor,
  );
  let last: HistoryCue | undefined,
    track: HistoryCue[] | undefined,
    prior = '';
  return {
    tick(cue: HistoryCue) {
      if (currentText) options.guide.paint(currentText, cue, options.clock(), true);
    },
    update(cue: HistoryCue) {
      const p = options.preferences();
      const key = [
        cue.translation,
        exercise.masked(),
        exercise.translated(),
        p.youtubeAnchor,
        p.youtubeDictationBoxes,
        p.youtubeDictationTranslation,
        options.language(),
      ].join('/');
      if (last === cue && track === options.timeline() && prior === key) return;
      currentText = undefined;
      last = cue;
      track = options.timeline();
      prior = key;
      follow.textContent = options.language() === 'vi' ? 'Về câu đang học' : 'Current exercise';
      timeline.update(track, cue, false);
    },
    dispose() {
      timeline.dispose();
      list.remove();
      follow.remove();
      drawer.classList.remove('has-timeline');
    },
  };
}

export function createStudyDeck(
  options: DrawerOptions,
  overlay: ShadowRoot,
  css: string,
  actions: {
    move: (step: 1 | -1) => void;
    replay: () => void;
    range: () => { active: () => boolean; available: () => boolean; toggle: () => void } | undefined;
    back: () => void;
  },
) {
  const { drawer, guide } = options;
  const deck = document.createElement('section');
  deck.className = 'study-deck';
  const reading = document.createElement('div'),
    text = document.createElement('div'),
    translation = document.createElement('div');
  reading.className = 'study-reading';
  text.className = 'study-source';
  translation.className = 'study-translation';
  const controls = document.createElement('div'),
    counter = document.createElement('span');
  controls.className = 'study-controls';
  const speed = document.createElement('select');
  SUBTITLE_SPEED_OPTIONS.forEach((value) => {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = value + '×';
    speed.append(option);
  });
  speed.addEventListener('change', () => options.rate(Number(speed.value)));
  const play = button('hud-btn deck-play', () => {
    if (video?.paused) void video.play()?.catch(() => {});
    else video?.pause();
  });
  const prev = button('hud-btn', () => actions.move(-1));
  const next = button('hud-btn', () => actions.move(1));
  const replay = button('hud-btn', actions.replay);
  const ab = button('hud-btn deck-ab', () => actions.range()?.toggle());
  ab.textContent = 'A–B';
  const translate = button('hud-btn deck-translate', options.toggleTranslation);
  const save = lineSave(options, () => active!);
  const dictate = button('hud-btn deck-dictate', () => options.start('dictation'));
  controls.append(play, prev, next, replay, counter, ab, speed, translate, save.control, dictate);
  reading.append(text, translation);
  deck.append(reading, controls);
  for (const type of ['click', 'dblclick', 'keyup']) deck.addEventListener(type, (e) => e.stopPropagation());
  deck.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing) {
      if (lookupIsOpen()) return;
      e.preventDefault();
      actions.back();
    }
    e.stopPropagation();
  });
  let host: HTMLElement | undefined, rail: ReturnType<typeof practiceRail> | undefined;
  let video: HTMLVideoElement | undefined, exercise: Practice | undefined, active: HistoryCue | undefined;
  function relocate(element: HTMLElement, where: HTMLElement | ShadowRoot) {
    if (element.parentNode === where) return;
    const focus = (element.getRootNode() as ShadowRoot).activeElement as HTMLElement | null;
    const restore = focus && element.contains(focus);
    where.append(element);
    if (restore) focus.focus({ preventScroll: true });
  }
  function restore() {
    if (!exercise) return;
    rail?.dispose();
    rail = undefined;
    if (exercise.body.parentElement === deck) relocate(exercise.body, drawer);
    exercise = undefined;
  }
  function clear() {
    restore();
    if (video) {
      options.view.cancel();
      deck.remove();
      host?.remove();
      host = undefined;
      video = undefined;
      active = undefined;
    }
    if (overlay.host?.hasAttribute('data-study-deck')) overlay.host.removeAttribute('data-study-deck');
  }
  function tick() {
    if (!video || (exercise && !exercise.speaking)) return;
    if (exercise && active) rail?.tick(active);
    if (!exercise) {
      const clock = stamp(video.currentTime) + (Number.isFinite(video.duration) ? ' / ' + stamp(video.duration) : '');
      if (counter.textContent !== clock) counter.textContent = clock;
      const range = actions.range();
      const available = !!range?.available();
      if (ab.hidden === available) ab.hidden = !available;
      const pressed = String(!!range?.active());
      if (ab.getAttribute('aria-pressed') !== pressed) {
        ab.setAttribute('aria-pressed', pressed);
        ab.title =
          pressed === 'true'
            ? options.language() === 'vi'
              ? 'Dừng lặp'
              : 'Stop loop'
            : options.language() === 'vi'
              ? 'Chọn đoạn lặp'
              : 'Select loop';
      }
    }
    if (active) guide.paint(text, active, video.currentTime, true);
    const icon = video.paused ? 'play' : 'pause';
    if (play.getAttribute('data-icon') !== icon) {
      play.setAttribute('data-icon', icon);
      play.title = options.language() === 'vi' ? (video.paused ? 'Phát' : 'Tạm dừng') : video.paused ? 'Play' : 'Pause';
      play.setAttribute('aria-label', play.title);
    }
  }
  function update(
    player: HTMLElement,
    media: HTMLVideoElement,
    docked: boolean,
    writing: Practice | undefined,
    cue: HistoryCue | null,
    meaning: string,
  ) {
    const watch = player.closest?.('ytd-watch-flexy');
    if (
      !overlay.host ||
      !watch ||
      !cue ||
      (writing && (!cue.fromTranscript || options.timeline()[firstAfter(options.timeline(), cue.time) - 1] !== cue))
    )
      return clear();
    const slot =
      docked &&
      drawer.getRootNode() instanceof ShadowRoot &&
      (drawer.getRootNode() as ShadowRoot).host.getAttribute('data-dock') === 'side'
        ? watch.querySelector<HTMLElement>('#below')
        : null;
    const rect = player.getBoundingClientRect(),
      below = slot?.getBoundingClientRect();
    const focus = !!slot && document.documentElement.hasAttribute('data-vocamori-study');
    const side =
      slot && below && (focus || (below.width >= 480 && below.top >= rect.bottom - 12)) && !player.contains(slot);
    const split = !docked && overlay.host.getAttribute('data-split') === 'true' && rect.height >= 560;
    if (!side && !split) return clear();
    if (exercise !== writing) restore();
    if (writing?.masked())
      deck.setAttribute('aria-label', options.language() === 'vi' ? 'Đã ẩn câu gốc' : 'Source hidden');
    else deck.removeAttribute('aria-label');
    video = media;
    active = cue;
    deck.setAttribute('data-size', options.font());
    deck.setAttribute('data-blind', String(!!writing?.masked()));
    if (side) {
      if (!host) {
        host = document.createElement('div');
        host.id = 'vocamori-study-deck';
        host.style.cssText = 'all:initial;display:block;container-type:inline-size;margin:12px 0';
        host.setAttribute('data-dock', 'below');
        const style = document.createElement('style');
        style.textContent = css;
        host.attachShadow({ mode: 'open' }).append(style);
      }
      host.toggleAttribute('data-focus', focus);
      const theme =
        options.preferences().youtubeTheme !== 'auto'
          ? options.preferences().youtubeTheme
          : document.documentElement.hasAttribute('dark')
            ? 'dark'
            : 'light';
      if (host.getAttribute('data-theme') !== theme) host.setAttribute('data-theme', theme);
      // The watch metadata column can trap popovers under player notices.
      // Only move our own host. The native player remains in its watch tree.
      const parent = focus ? document.body : slot;
      if (host.parentNode !== parent) parent.prepend(host);
      relocate(deck, host.shadowRoot!);
    } else {
      relocate(deck, overlay);
      host?.remove();
      host = undefined;
    }
    overlay.host.toggleAttribute('data-study-deck', !!writing || !options.preferences().youtubeOverlay);
    deck.hidden = false;
    if (split) {
      const inset =
        deck.offsetHeight +
        parseFloat((overlay.host as HTMLElement).style.getPropertyValue('--vocamori-bottom-clearance') || '0') +
        12;
      media.style.setProperty('--vocamori-height', Math.max(90, rect.height - inset) + 'px');
    }
    reading.hidden = !!writing && !writing.speaking;
    controls.hidden = !!writing;
    if (writing) {
      if (!exercise) {
        exercise = writing;
        if (!writing.speaking) relocate(writing.body, deck);
        rail = practiceRail(options, writing);
      }
      rail?.update(cue);
      if (!writing.speaking) return;
      meaning = writing.translated() ? cue.translation : '';
      guide.render(text, cue);
      if (translation.textContent !== meaning) translation.textContent = meaning;
      tick();
      return;
    }
    const vi = options.language() === 'vi';
    guide.render(text, cue, true);
    if (translation.textContent !== meaning) translation.textContent = meaning;
    const track = options.timeline();
    const index = cue.fromTranscript ? firstAfter(track, cue.time) - 1 : -1;
    save.refresh();
    dictate.textContent = vi ? 'Nghe chép' : 'Dictation';
    translate.setAttribute('aria-pressed', String(options.showTranslation()));
    counter.title =
      (index >= 0 ? index + 1 + ' / ' + track.length + ' · ' : '') +
      (vi ? 'Tiến trình từ được ước tính theo thời gian câu' : 'Word progress estimated from line timing');
    speed.value = String(options.speed());
    speed.setAttribute('aria-label', vi ? 'Tốc độ' : 'Speed');
    for (const [btn, icon, title] of [
      [
        translate,
        'translate',
        options.showTranslation()
          ? vi
            ? 'Ẩn bản dịch'
            : 'Hide translation'
          : vi
            ? 'Hiện bản dịch'
            : 'Show translation',
      ],
      [dictate, 'dictate', dictate.textContent],
      [prev, 'prev', vi ? 'Câu trước' : 'Previous'],
      [next, 'next', vi ? 'Câu sau' : 'Next'],
      [replay, 'replay', vi ? 'Nghe lại' : 'Replay'],
    ] as const) {
      btn.setAttribute('data-icon', icon);
      btn.title = title;
      btn.setAttribute('aria-label', title);
    }
    tick();
  }
  return {
    update,
    clear,
    tick,
    hide() {
      deck.hidden = true;
    },
    active: () => !!video,
  };
}
