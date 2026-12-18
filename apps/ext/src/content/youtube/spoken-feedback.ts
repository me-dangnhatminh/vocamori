import type { evaluateShadowingAttempt } from '@vocamori/shared';
import { button, type HistoryCue } from './drawers';
import { practiceExcerpt } from './study-model';

export function spokenFeedback(
  prompt: HTMLElement,
  container: HTMLElement,
  cue: HistoryCue,
  score: ReturnType<typeof evaluateShadowingAttempt>,
  previous: number | undefined,
  vi: boolean,
  play: (line: HistoryCue) => void,
) {
  const words = score.tokens.filter((t) => t.status !== 'extra').map((t) => t.expected);
  const controls = document.createElement('div');
  controls.className = 'diff-wrap';
  const output = document.createElement('div');
  output.className = 'spoken-result';
  const change =
    previous === undefined
      ? ''
      : ' · ' +
        (score.accuracyScore > previous ? '+' : '') +
        (score.accuracyScore - previous) +
        (vi ? ' điểm so với lần trước' : ' points vs last try');
  output.textContent = (vi ? 'Khớp văn bản ' : 'Text match ') + score.accuracyScore + '%' + change;
  let cursor = 0,
    index = 0;
  prompt.replaceChildren();
  for (const token of score.tokens) {
    const extra = token.status === 'extra';
    const at = index;
    if (!extra) {
      index++;
      const start = cue.source.indexOf(token.expected, cursor);
      if (start >= 0) {
        const part = document.createElement('span');
        part.className = 'spoken-' + token.status;
        part.textContent = token.expected;
        prompt.append(document.createTextNode(cue.source.slice(cursor, start)), part);
        cursor = start + token.expected.length;
      }
    }
    if (token.status === 'correct') continue;
    const clip = extra ? cue : practiceExcerpt(cue, words, at);
    const chip = button('hud-btn diff-chip diff-' + token.status, () => play(clip));
    chip.setAttribute('data-icon', 'volume');
    chip.textContent = extra
      ? (vi ? 'Thừa ' : 'Extra ') + token.actual
      : token.status === 'missing'
        ? (vi ? 'Thiếu ' : 'Missing ') + token.expected
        : token.actual + ' → ' + token.expected;
    chip.title =
      clip === cue
        ? vi
          ? 'Nghe cả câu'
          : 'Play full sentence'
        : vi
          ? 'Nghe cụm từ · thời gian ước tính'
          : 'Play phrase · estimated timing';
    chip.setAttribute('aria-label', chip.title + ' · ' + chip.textContent);
    controls.append(chip);
  }
  prompt.append(document.createTextNode(cue.source.slice(cursor)));
  container.append(output, controls);
}
