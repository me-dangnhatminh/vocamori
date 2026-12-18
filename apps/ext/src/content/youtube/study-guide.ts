import { segmentCaptionTokens, type YoutubePreferences } from '@vocamori/shared';
import type { HistoryCue } from './drawers';
import type { createCaptionView } from './caption-view';

import { createWordFill } from './word-fill';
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
    const words: HTMLElement[] = [];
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
      words.push(word);
      return word;
    });
    node.replaceChildren(...pieces);
    runs.set(node, { key, paint: createWordFill(words) });
  }
  function paint(node: HTMLElement, cue: HistoryCue, time: number, active: boolean) {
    const { youtubeGuide, youtubeInk } = prefs();
    if (active && node.getAttribute('data-ink') !== youtubeInk) node.setAttribute('data-ink', youtubeInk);
    const end = cue.end;
    const timed = active && cue.fromTranscript && end !== undefined && end > cue.time;
    const progress = timed ? readingProgress(time, cue.time, end) : 0;
    runs.get(node)?.paint(progress, active && youtubeGuide !== 'off' ? (timed ? youtubeGuide : 'line') : 'off');
  }
  return { render, paint };
}
