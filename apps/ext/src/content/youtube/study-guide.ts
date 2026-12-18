import { segmentCaptionTokens, type YoutubePreferences } from '@vocamori/shared';
import type { HistoryCue } from './drawers';
import type { createCaptionView } from './caption-view';

import { readingProgress, selectedPhrase } from './study-model';

type GuideMode = YoutubePreferences['youtubeGuide'];

export function createStudyGuide(
  view: ReturnType<typeof createCaptionView>,
  prefs: () => YoutubePreferences,
  language: () => string,
) {
  const runs = new WeakMap<HTMLElement, { key: string; paint: (progress: number, mode: GuideMode) => void }>();
  function render(node: HTMLElement, cue: HistoryCue, interactive = false) {
    const settings = prefs();
    const key = [view.version(), language(), settings.youtubeHighlights, interactive, cue.source].join('/');
    if (runs.get(node)?.key === key && node.querySelector?.('.guide-word')) return;
    const tokens = segmentCaptionTokens(cue.source, language()),
      matches = view.match(tokens);
    let total = 0;
    let anchor: number | undefined;
    const selectable = new Map<number, HTMLElement>();
    function resetSelection() {
      if (anchor === undefined) return;
      anchor = undefined;
      for (const word of selectable.values()) word.classList.remove('selecting');
    }
    if (interactive) {
      node.onpointercancel = node.onpointerleave = node.onpointerup = resetSelection;
    }
    const words: Array<{ node: HTMLElement; start: number; size: number; fill: number }> = [];
    const pieces = tokens.map(({ text, isWord }, i) => {
      if (!isWord) return document.createTextNode(text);
      const word: HTMLElement = document.createElement(interactive ? 'button' : 'span');
      word.className = 'guide-word';
      word.textContent = text;
      const term = matches.get(i) ?? text;
      if (matches.has(i) && settings.youtubeHighlights) word.classList.add('learned');
      if (interactive) {
        selectable.set(i, word);
        word.setAttribute('type', 'button');
        word.addEventListener('click', () => view.open(term, cue.source, word));
        word.addEventListener('pointerdown', (event) => {
          if (event.pointerType === 'mouse' && event.button === 0) anchor = i;
        });
        word.addEventListener('pointerup', (event) => {
          if (anchor === undefined || event.button !== 0) return;
          const phrase = selectedPhrase(tokens, anchor, i, language());
          if (phrase) view.open(phrase, cue.source, word);
        });
        word.addEventListener('pointerenter', (event) => {
          if (anchor !== undefined && event.buttons === 1) {
            const valid = selectedPhrase(tokens, anchor, i, language());
            for (const [index, part] of selectable) {
              part.classList.toggle(
                'selecting',
                !!valid && index >= Math.min(anchor, i) && index <= Math.max(anchor, i),
              );
            }
            return;
          }
          if (event.pointerType !== 'touch') view.enter(word, term, cue.source, matches.has(i));
        });
        word.addEventListener('pointerleave', view.leave);
      }
      const size = Math.max(2, Array.from(text).length);
      words.push({ node: word, start: total, size, fill: -1 });
      total += size;
      return word;
    });
    node.replaceChildren(...pieces);
    runs.set(node, {
      key,
      paint(progress, mode) {
        const position = progress * total;
        for (const w of words) {
          const fraction = (position - w.start) / w.size;
          const fill =
            mode === 'off'
              ? 0
              : mode === 'line'
                ? 100
                : mode === 'word'
                  ? fraction >= 0 && (fraction < 1 || (position === total && w === words.at(-1)))
                    ? 100
                    : 0
                  : Math.round(100 * Math.max(0, Math.min(1, fraction)));
          if (w.fill !== fill) {
            w.node.style.setProperty('--read', fill + '%');
            w.fill = fill;
          }
        }
      },
    });
  }
  function paint(node: HTMLElement, cue: HistoryCue, time: number, active: boolean) {
    const end = cue.end;
    const timed = active && cue.fromTranscript && end !== undefined && end > cue.time;
    const progress = timed ? readingProgress(time, cue.time, end) : 0;
    runs
      .get(node)
      ?.paint(progress, active && prefs().youtubeGuide !== 'off' ? (timed ? prefs().youtubeGuide : 'line') : 'off');
  }
  return { render, paint };
}
