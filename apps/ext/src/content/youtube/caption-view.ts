import { isRecord, segmentCaptionTokens, t, type UiLanguage, type YoutubePreferences } from '@vocamori/shared';
import {
  canListenForRuntimeMessages,
  onRuntimeMessage,
  sendRuntimeMessageWithCallback as send,
} from '../../platform/messaging';
import { createWordFill } from './word-fill';
import { readingProgress } from './study-model';
import { captionIndex } from './word-index';
import { createWordHover } from './word-hover';

interface ViewState extends YoutubePreferences {
  language: string;
  target: string;
  ui: UiLanguage;
  engine: string;
  current: HTMLVideoElement | null;
  allowed: boolean;
  targetOnly: boolean;
}

export function createCaptionView(
  host: HTMLElement,
  box: HTMLElement,
  original: HTMLElement,
  state: () => ViewState,
  changed?: () => void,
) {
  let revision = 0;
  let version = 0;
  let pair = '';
  let groups: string[][] = [];
  let match = captionIndex([], '', true, true);
  let tokens: ReturnType<typeof segmentCaptionTokens> = [];
  let matches = new Map<number, string>();
  let buttons = new Map<number, HTMLButtonElement>();
  let karaoke: ((time: number) => void) | undefined;
  let progressive: { start: number; end: number } | undefined;
  let revealed = false;
  let sentence = '';
  let disposeMessages: (() => void) | undefined;
  const hover = createWordHover(host, {
    current: () => state().current,
    options: state,
    pair: () => {
      const s = state();
      return { sourceLanguage: s.language, targetLanguage: s.target, engine: s.engine, vi: s.ui === 'vi' };
    },
    open,
  });
  function open(word: string, context: string, node: HTMLElement) {
    hover.cancel();
    const s = state();
    if (!s.current || !s.allowed) return;
    s.current.pause?.();
    const rect = node.getBoundingClientRect?.();
    send({
      type: 'open-caption-word',
      word,
      context,
      sourceLanguage: s.language,
      language: s.target,
      rect: rect
        ? { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width }
        : { left: 0, top: 0, bottom: 0, width: 0 },
    });
  }
  function mark() {
    const s = state();
    matches = match(tokens);
    for (const [i, button] of buttons) {
      const saved = matches.has(i) && s.youtubeHighlights;
      button.classList.toggle('saved', saved);
      const word = matches.get(i) ?? button.textContent!;
      const label = t(s.ui, 'lookup', { word }) + (saved ? (s.ui === 'vi' ? ' · Đã lưu' : ' · Saved') : '');
      button.setAttribute('aria-label', label);
    }
  }
  function reindex() {
    const s = state();
    version++;
    match = captionIndex(groups, s.language, s.youtubeForms, s.youtubePhrases);
    mark();
    changed?.();
  }
  function reset() {
    revision++;
    pair = '';
    groups = [];
    hover.cancel();
    reindex();
  }
  function load(force = false) {
    const s = state();
    const next = s.allowed && (s.youtubeHighlights || s.youtubeHover === 'saved') ? s.language + '-' + s.target : '';
    if (next !== pair) reset();
    else if (!force) return;
    // A disconnected script must not retain private vocabulary after logout.
    if (!next || !disposeMessages) return;
    pair = next;
    const version = ++revision;
    send({ type: 'get-caption-terms', sourceLanguage: s.language, targetLanguage: s.target }, (response) => {
      if (version !== revision) return;
      groups = Array.isArray(response.groups)
        ? response.groups.filter((g): g is string[] => Array.isArray(g) && g.every((x) => typeof x === 'string'))
        : [];
      reindex();
    });
  }
  function connect() {
    if (!disposeMessages && canListenForRuntimeMessages()) {
      disposeMessages = onRuntimeMessage((message) => {
        if (!isRecord(message)) return;
        if (message.type === 'reading-account-changed') reset();
        else if (message.type !== 'refresh-highlights') return;
        if (state().current) load(true);
        else pair = '';
      });
    }
    load();
  }

  // Only gradual display hides words. Karaoke leaves every button available.
  function tick(time: number) {
    karaoke?.(time);
    if (!progressive || !buttons.size) return;
    const fraction = (time - progressive.start) / (progressive.end - progressive.start);
    const visible = Math.max(1, Math.floor(fraction * buttons.size) + 1);
    let index = 0;
    for (const button of buttons.values()) {
      const hidden = ++index > visible;
      if (button.disabled !== hidden) {
        button.disabled = hidden;
        button.classList.toggle('unspoken', hidden);
      }
    }
  }
  function render(text: string, timing?: { start: number; end: number }, previousLength = 0, keep = false) {
    hover.cancel(true);
    if (!keep || sentence !== text) revealed = false;
    sentence = text;
    const s = state();
    tokens = segmentCaptionTokens(text, s.language);
    buttons = new Map();
    if (karaoke) original.removeAttribute('data-ink');
    karaoke = undefined;
    progressive = undefined;
    box.classList.remove('waiting-words');
    if (s.youtubeDisplay === 'listen' && !revealed && !s.targetOnly) {
      const reveal = document.createElement('button');
      reveal.type = 'button';
      reveal.className = 'listen-reveal';
      reveal.textContent = s.ui === 'vi' ? 'Hiện phụ đề' : 'Reveal captions';
      reveal.addEventListener('click', (event) => {
        event.stopPropagation();
        revealed = true;
        render(text, timing, 0, true);
        buttons.values().next().value?.focus?.({ preventScroll: true });
      });
      original.replaceChildren(reveal);
      box.classList.add('waiting-words');
      return;
    }
    if (s.youtubeDisplay === 'progressive' && !s.targetOnly && timing && timing.end > timing.start)
      progressive = timing;
    let offset = 0;
    // A button is an atomic line box. Bind trailing punctuation to it without
    // including that punctuation in lookup, speech or karaoke text.
    const nodes: Node[] = [];
    tokens.forEach(({ text: piece, isWord }, i) => {
      const start = offset;
      offset += piece.length;
      if (!isWord) {
        const mark = piece.match(/^[,.;:!?…。，、！？]+/u)?.[0];
        const preceding = buttons.get(i - 1);
        if (mark && preceding) {
          const group = document.createElement('span');
          group.className = 'caption-term';
          group.append(preceding, document.createTextNode(mark));
          nodes[nodes.length - 1] = group;
          if (mark.length < piece.length) nodes.push(document.createTextNode(piece.slice(mark.length)));
        } else nodes.push(document.createTextNode(piece));
        return;
      }
      const button = document.createElement('button');
      buttons.set(i, button);
      button.type = 'button';
      button.className = 'word';
      button.textContent = piece;
      if (previousLength > 0 && start >= previousLength) button.classList.add('spoken');
      const term = () => matches.get(i) ?? piece;
      button.addEventListener('click', (event) => {
        event?.stopPropagation();
        open(term(), text, button);
      });
      button.addEventListener('pointerenter', (event) => {
        if (event.pointerType !== 'touch' && s.allowed && !button.disabled)
          hover.enter(button, term(), text, matches.has(i));
      });
      button.addEventListener('pointerleave', hover.leave);
      nodes.push(button);
    });
    original.replaceChildren(...nodes);
    if (
      s.youtubeDisplay === 'karaoke' &&
      s.youtubeGuide !== 'off' &&
      !s.targetOnly &&
      timing &&
      timing.end > timing.start
    ) {
      original.setAttribute('data-ink', s.youtubeInk);
      const paint = createWordFill(buttons.values());
      karaoke = (time) => paint(readingProgress(time, timing.start, timing.end), s.youtubeGuide);
    }
    mark();
    tick(s.current?.currentTime ?? 0);
  }
  return {
    tip: hover.tip,
    version: () => version,
    match: (pieces: typeof tokens) => match(pieces),
    open,
    enter: (node: HTMLElement, term: string, text: string, saved: boolean) => {
      if (state().allowed) hover.enter(node, term, text, saved);
    },
    leave: hover.leave,
    connect,
    render,
    tick,
    animating: () => !!karaoke,
    cancel: hover.cancel,
    refresh() {
      hover.cancel();
      load();
      reindex();
    },
    detach() {
      disposeMessages?.();
      disposeMessages = undefined;
      sentence = '';
      tokens = [];
      buttons.clear();
      if (karaoke) original.removeAttribute('data-ink');
      karaoke = undefined;
      progressive = undefined;
      reset();
    },
  };
}
