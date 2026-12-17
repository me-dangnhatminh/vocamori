import { maskDictationPrompt, SUBTITLE_SPEED_OPTIONS } from '@vocamori/shared';
import { button, stamp, type DrawerOptions, type HistoryCue } from './drawers';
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
        play = button('cue-row', () => exercise.switchTo(line));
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
      const masked = active && options.preferences().youtubeDictationBoxes;
      if (masked) {
        text.replaceChildren(
          ...line.source.split(/\s+/u).map((word) => {
            const part = document.createElement('span');
            part.className = 'hidden-word';
            part.style.width = Math.min(16, Array.from(word).length * 0.5 + 1) + 'em';
            return part;
          }),
        );
      } else text.textContent = active ? maskDictationPrompt(line.source).replace(/\p{N}/gu, '•') : line.source;
      meaning.textContent = active && !options.preferences().youtubeDictationTranslation ? '' : line.translation;
      if (active)
        play.setAttribute('aria-label', (options.language() === 'vi' ? 'Nghe lại ' : 'Replay ') + stamp(line.time));
      else play.removeAttribute('aria-label');
    },
  );
  let last: HistoryCue | undefined,
    track: HistoryCue[] | undefined,
    prior = '';
  return {
    update(cue: HistoryCue) {
      const p = options.preferences();
      const key = [cue.translation, p.youtubeDictationBoxes, p.youtubeDictationTranslation, options.language()].join(
        '/',
      );
      if (last === cue && track === options.timeline() && prior === key) return;
      last = cue;
      track = options.timeline();
      prior = key;
      follow.textContent = options.language() === 'vi' ? 'Về câu đang chép' : 'Current exercise';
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
    rate: (value: number) => void;
    speed: () => number;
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
  speed.addEventListener('change', () => actions.rate(Number(speed.value)));
  const play = button('hud-btn deck-play', () => {
    if (video?.paused) void video.play()?.catch(() => {});
    else video?.pause();
  });
  const prev = button('hud-btn', () => actions.move(-1));
  const next = button('hud-btn', () => actions.move(1));
  const replay = button('hud-btn', actions.replay);
  controls.append(counter, prev, play, next, replay, speed);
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
      deck.remove();
      host?.remove();
      host = undefined;
      video = undefined;
      active = undefined;
    }
    if (overlay.host?.hasAttribute('data-study-deck')) overlay.host.removeAttribute('data-study-deck');
  }
  function tick() {
    if (!video || exercise) return;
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
    video = media;
    active = cue;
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
      const theme = document.documentElement.hasAttribute('dark') ? 'dark' : 'light';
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
    if (!overlay.host.hasAttribute('data-study-deck')) overlay.host.setAttribute('data-study-deck', '');
    deck.hidden = false;
    if (split) {
      const inset =
        deck.offsetHeight +
        parseFloat((overlay.host as HTMLElement).style.getPropertyValue('--vocamori-bottom-clearance') || '0') +
        12;
      media.style.setProperty('--vocamori-height', Math.max(90, rect.height - inset) + 'px');
    }
    reading.hidden = controls.hidden = !!writing;
    if (writing) {
      if (!exercise) {
        exercise = writing;
        relocate(writing.body, deck);
        rail = practiceRail(options, writing);
      }
      rail?.update(cue);
      return;
    }
    const vi = options.language() === 'vi';
    guide.render(text, cue, true);
    if (translation.textContent !== meaning) translation.textContent = meaning;
    const track = options.timeline();
    const index = cue.fromTranscript ? firstAfter(track, cue.time) - 1 : -1;
    counter.textContent = index >= 0 ? (vi ? 'Câu ' : 'Line ') + (index + 1) + ' / ' + track.length : stamp(cue.time);
    counter.title = vi ? 'Tiến trình từ được ước tính theo thời gian câu' : 'Word progress estimated from line timing';
    speed.value = String(actions.speed());
    speed.setAttribute('aria-label', vi ? 'Tốc độ' : 'Speed');
    for (const [btn, icon, title] of [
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
