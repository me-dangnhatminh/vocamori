import {
  SUBTITLE_SPEED_OPTIONS,
  evaluateDictationAttempt,
  evaluateShadowingAttempt,
  maskDictationPrompt,
  t,
  translateFixedUi,
} from '@vocamori/shared';
import {
  button,
  header,
  practiceShortcuts,
  stamp,
  lineSave,
  type DrawerOptions,
  type HistoryCue,
  type PracticeMode,
} from './drawers';
import { firstAfter } from './watch-transcript';
import { followingLine } from './lesson';
import type { PracticePhase } from './practice-playback';
import { createDictation } from './dictation';
import { spokenFeedback } from './spoken-feedback';
import { createRecorder } from './recorder';

// Follow word boundaries so a typo or omitted punctuation doesn't shift the rest of the line.
function remainingPrompt(source: string, draft: string, hint: boolean) {
  const words = source.normalize('NFC').split(/\s+/u);
  const typed = draft.trimStart().normalize('NFC').split(/\s+/u);
  const index = typed.length - 1;
  if (index >= words.length) return '';
  const offset = Array.from(typed[index]!).length;
  const current = Array.from(words[index]!).slice(offset).join('');
  const rest = words.slice(index + 1).join(' ');
  return (
    maskDictationPrompt(current, hint && !offset) + (rest ? ' ' + maskDictationPrompt(rest, hint && offset > 0) : '')
  );
}

export function openPractice(
  options: DrawerOptions,
  mode: PracticeMode,
  initial: HistoryCue,
  select: (cue: HistoryCue) => void,
) {
  const { drawer, language, current, replay } = options;
  const { title, setTitle, layoutButton, finish } = header(options);
  const dictation = mode === 'dictation';
  drawer.onscroll = null;
  const back = button('hud-btn back-lines', options.back);
  back.setAttribute('data-icon', 'back');
  const watch = button('hud-btn mode-watch', options.resume);
  watch.setAttribute('data-icon', 'play');
  const modes = document.createElement('div');
  modes.className = 'practice-switch';
  const shortcuts = practiceShortcuts(options, modes, mode);
  const time = document.createElement('span');
  time.className = 'practice-time';
  const caption = document.createElement('div');
  caption.className = 'lesson-caption';
  caption.append(title, time);
  const ui = (text: string) => translateFixedUi(text, language());
  const copy = (en: string, vi: string) => (language() === 'vi' ? vi : en);
  let cue = initial;
  const save = lineSave(options, () => cue);
  finish(back, caption, watch, modes, save.control, layoutButton);
  let hint = false;
  let hideOriginal = false,
    showMeaning = false;
  let rangeStart: HistoryCue | undefined, rangeEnd: HistoryCue | undefined;
  const range = button('hud-btn writing-range', () => {
    if (rangeStart) rangeStart = rangeEnd = undefined;
    else {
      options.pause();
      rangeStart = cue;
    }
    sync();
    focusInput();
  });
  function chooseLine(line: HistoryCue) {
    if (rangeStart && !rangeEnd) {
      rangeEnd = line;
      if (rangeStart.time > rangeEnd.time) [rangeStart, rangeEnd] = [rangeEnd, rangeStart];
      switchTo(rangeStart);
    } else if (line === cue) replayAttempt();
    else switchTo(line);
  }
  let lastScore: number | undefined;
  const visibility = button('hud-btn voice-eye', () => {
    hideOriginal = !hideOriginal;
    sync();
    options.layout();
  });
  const meaning = button('hud-btn voice-meaning', () => {
    showMeaning = !showMeaning;
    sync();
    options.layout();
  });
  visibility.setAttribute('data-icon', 'eye');
  meaning.setAttribute('data-icon', 'translate');
  const rate = button('hud-btn voice-rate', () => {
    const rates: readonly number[] = SUBTITLE_SPEED_OPTIONS;
    options.rate(rates[(rates.indexOf(options.speed()) + 1) % rates.length]!);
    sync();
  });
  function toggleSample() {
    if (options.phase() === 'sample') {
      stopAuto();
      options.pause();
    } else replayAttempt();
  }
  const continuous = !options.search.review && !options.search.saved && !options.search.query;
  let handsFree = false;
  let turnDelay = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let compareAfter = false;
  let turnNumber = 1;
  const status = document.createElement('div');
  status.className = 'turn-status';
  status.setAttribute('role', 'status');
  const translation = document.createElement('div');
  translation.className = 'cue-trans model-translation';
  function cancelTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    turnDelay = 0;
    status.classList.remove('counting');
  }
  function stopAuto() {
    cancelTimer();
    handsFree = false;
    compareAfter = false;
    auto.setAttribute('aria-pressed', 'false');
  }
  let attemptScore:
    ReturnType<typeof evaluateDictationAttempt> | ReturnType<typeof evaluateShadowingAttempt> | undefined;
  let checked = false;
  let revealed = false;
  let wordCount = dictation ? evaluateDictationAttempt(cue.source, '').totalCount : 0;
  const body = document.createElement('div');
  body.className = 'exercise';
  const prompt = document.createElement('div');
  prompt.className = 'cue-orig';
  const form = document.createElement('form');
  form.className = 'practice-input-row';
  const input = document.createElement('textarea');
  input.className = 'practice-input';
  input.rows = 2;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.autocapitalize = 'off';
  input.maxLength = 2000;
  input.value = cue.drafts?.[mode] ?? '';
  function remember() {
    cue.drafts ??= {};
    if (input.value && !checked && !revealed) cue.drafts[mode] = input.value;
    else {
      delete cue.drafts[mode];
      if (dictation && (checked || revealed)) {
        delete cue.boxDraft;
        delete cue.boxCursor;
      }
    }
  }
  const check = document.createElement('button');
  check.type = 'submit';
  check.className = 'hud-btn active';
  form.append(input, check);
  // Keep selection, undo and IME composition native. The non-interactive layer
  // reserves the width of the draft and draws only the remaining dots.
  const mask = document.createElement('div');
  const prefix = document.createElement('span');
  const remaining = document.createElement('span');
  if (dictation) {
    form.classList.add('dictation-row');
    input.rows = 1;
    mask.className = 'cue-mask';
    mask.setAttribute('aria-hidden', 'true');
    prefix.className = 'mask-prefix';
    remaining.className = 'mask-remaining';
    // The suffix can wrap independently without pushing the typed word ahead of the caret.
    mask.append(prefix, document.createElement('wbr'), remaining);
    form.append(mask);
    input.addEventListener('scroll', syncScroll);
  }
  function syncScroll() {
    mask.scrollTop = input.scrollTop;
    mask.scrollLeft = input.scrollLeft;
  }
  const resize = dictation && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncScroll) : undefined;
  resize?.observe(input);
  function updateMask() {
    if (!dictation) return;
    const draft = input.value || '';
    prefix.textContent = draft;
    remaining.textContent = checked || revealed ? '' : remainingPrompt(cue.source, draft, hint).replace(/\p{N}/gu, '•');
    syncScroll();
  }
  const result = document.createElement('div');
  result.className = 'practice-result';
  result.setAttribute('aria-live', 'polite');
  const actions = document.createElement('div');
  actions.className = 'practice-actions';
  function showInDrawer(element: HTMLElement) {
    if (!element.getBoundingClientRect || !drawer.getBoundingClientRect) return;
    const bounds = drawer.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    if (!drawer.contains(element)) {
      const scroller = body.parentElement;
      if (scroller) {
        const bounds = scroller.getBoundingClientRect(),
          rect = element.getBoundingClientRect();
        if (rect.top < bounds.top) scroller.scrollTop += rect.top - bounds.top - 4;
        else if (rect.bottom > bounds.bottom) scroller.scrollTop += rect.bottom - bounds.bottom + 4;
      }
      return;
    }
    const top = bounds.top + (drawer.children[0]?.clientHeight || 0);
    if (rect.top < top || rect.height >= bounds.bottom - top - 8) drawer.scrollTop += rect.top - top - 4;
    else if (rect.bottom > bounds.bottom - 4) drawer.scrollTop += rect.bottom - bounds.bottom + 4;
  }
  function focusInput() {
    if (editor) showInDrawer(editor.focus());
    else {
      input.focus?.({ preventScroll: true });
      showInDrawer(input);
    }
  }
  function replayAttempt(slow = false) {
    replay(cue, slow);
    if (!form.hidden) focusInput();
    else body.focus?.({ preventScroll: true });
  }
  const again = button('hud-btn practice-replay', () => replayAttempt());
  again.setAttribute('data-icon', 'volume');
  const slow = button('hud-btn practice-slow', () => replayAttempt(true));
  const model = button('hud-btn model-play', toggleSample);
  model.setAttribute('data-icon', 'volume');
  const recorder = dictation
    ? undefined
    : createRecorder(
        language,
        () => {
          stopAuto();
          options.pause();
          sync();
        },
        () => {
          stopAuto();
          form.hidden = !form.hidden;
          sync();
          if (!form.hidden) focusInput();
          return !form.hidden;
        },
        () => {
          stopAuto();
          replayAttempt();
          compareAfter = true;
        },
      );
  form.hidden = !!recorder && !input.value;
  const proceed = button('hud-btn active voice-next', () => (checked ? advance() : goForward(nextObserved())));
  const skip = button('hud-btn practice-skip', () => goForward(nextObserved()));
  const more = button('hud-btn listen-more', () => {
    options.more();
    if (dictation) focusInput();
  });
  const auto = button('hud-btn voice-auto', () => {
    if (handsFree) stopAuto();
    else {
      handsFree = true;
      replayAttempt();
    }
    sync();
  });
  function goForward(target: HistoryCue | undefined) {
    if (options.phase() === 'search') return options.cancelSearch();
    if (target === cue) {
      replayAttempt();
      return;
    }
    if (target) return switchTo(target);
    if (options.phase() === 'end') return options.back();
    if (!continuous) return options.resume();
    remember();
    cancelTimer();
    options.searchNext(cue, switchTo);
  }
  again.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
  function remainingLine() {
    if (rangeEnd || continuous) return nextObserved();
    const pool = options.search.saved ? options.history.filter((line) => line.saved) : options.history;
    return followingLine(pool, cue, options.search.review);
  }
  function nextObserved() {
    if (rangeStart && rangeEnd) {
      const lines = options.timeline();
      return cue.time >= rangeEnd.time ? rangeStart : lines[firstAfter(lines, cue.time)];
    }
    // Follow chronological order even when replay has moved a row to the top of History.
    if (continuous && cue.fromTranscript && options.transcript().count) {
      // A manual seek can leave a much later cue in History. Step through the
      // timed track without retaining unseen lines or treating gaps as speech.
      const lines = options.timeline();
      const nextIndex = firstAfter(lines, cue.time);
      if (lines[nextIndex - 1] === cue) return lines[nextIndex];
      return options.history.find((line) => line.fromTranscript && line.time === cue.end);
    }
    return options.history
      .filter(
        (line) =>
          line.time > cue.time &&
          (!options.search.saved || line.saved) &&
          (!options.search.review || (line.score !== undefined && line.score < 100)),
      )
      .sort((a, b) => a.time - b.time)[0];
  }
  function nextLine() {
    return checked || revealed ? remainingLine() : current();
  }
  function isSelected(live: HistoryCue | null | undefined) {
    return !live || live === cue || (live.source === cue.source && Math.abs(live.time - cue.time) < 0.5);
  }
  function advance() {
    if (options.phase() === 'search') return options.cancelSearch();
    const live = nextLine();
    if (rangeEnd && live === cue) {
      retry();
      replayAttempt();
      return;
    }
    if (!live && (checked || revealed)) {
      goForward(undefined);
      return;
    }
    if (!live || isSelected(live)) return;
    switchTo(live);
  }
  function switchTo(target: HistoryCue) {
    if (rangeStart && (!rangeEnd || target.time < rangeStart.time || target.time > rangeEnd.time))
      rangeStart = rangeEnd = undefined;
    cancelTimer();
    compareAfter = false;
    turnNumber++;
    remember();
    recorder?.reset();
    cue = target;
    lastScore = undefined;
    checked = revealed = hint = false;
    input.value = cue.drafts?.[mode] ?? '';
    form.hidden = !!recorder && !input.value;
    if (dictation) wordCount = evaluateDictationAttempt(cue.source, '').totalCount;
    select(target);
    update();
    drawer.scrollTop = 0;
    if (!form.hidden) focusInput();
    else body.focus?.({ preventScroll: true });
  }
  const next = button('hud-btn practice-next', advance);
  const clue = button('hud-btn practice-hint', () => {
    hint = editor?.hint() ?? false;
    update();
    focusInput();
  });
  const answer = button('hud-btn practice-reveal', () => {
    if (checked || revealed) {
      retry();
      return;
    }
    options.pause();
    revealed = true;
    editor?.clearHint();
    update();
    focusInput();
    showInDrawer(result);
  });
  actions.append(again, next, clue, answer);
  if (dictation) actions.append(slow, skip);
  actions.append(more);
  body.append(prompt, form, result, actions);
  if (recorder) {
    body.classList.add('speaking');
    const close = button('hud-btn voice-close', options.back);
    close.setAttribute('data-icon', 'close');
    close.title = copy('Close Shadowing', 'Đóng nói nhại') + ' (Esc)';
    close.setAttribute('aria-label', close.title);
    const heading = document.createElement('div');
    heading.className = 'voice-heading';
    heading.append(status, close);
    body.append(heading);
    const sample = document.createElement('div');
    sample.className = 'voice-sample';
    const backLine = button('hud-btn voice-prev', previousLine);
    backLine.setAttribute('data-icon', 'prev');
    backLine.title = copy('Previous line', 'Câu trước') + ' (←)';
    backLine.setAttribute('aria-label', backLine.title);
    proceed.setAttribute('data-icon', 'next');
    sample.append(rate, backLine, model, recorder.record, recorder.listen, recorder.empty, proceed, meaning);
    const interval = document.createElement('select');
    interval.title = copy('Speaking time after the sample', 'Thời gian chờ nói sau câu mẫu');
    interval.setAttribute('aria-label', interval.title);
    for (const seconds of [0, 3, 5, 8, 10, 15]) {
      const option = document.createElement('option');
      option.value = String(seconds);
      option.textContent = seconds ? seconds + ' s' : copy('Auto', 'Tự động');
      interval.append(option);
    }
    interval.value = String(options.preferences().youtubeSpeakingWait);
    interval.addEventListener('change', () => {
      options.setYoutube({ youtubeSpeakingWait: Number(interval.value) });
      if (handsFree) replayAttempt();
    });
    const extras = document.createElement('div');
    extras.className = 'voice-extras';
    extras.append(visibility, slow, auto, interval);
    body.append(translation, recorder.panel, extras, sample);
    body.tabIndex = -1;
    body.addEventListener('click', (event) => {
      if (event.detail && (event.target as HTMLElement).closest?.('button') && form.hidden)
        body.focus?.({ preventScroll: true });
    });
    body.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.altKey || event.target === input)
        return;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        if (!event.repeat) replayAttempt(event.shiftKey);
      } else if (event.target === proceed && event.repeat) event.preventDefault();
    });
  }
  const keys = document.createElement('div');
  keys.className = 'practice-keys';
  const editor = dictation
    ? createDictation(options, copy, () => cue, input, mask, form, body, edited, onEnter)
    : undefined;
  let previous: HTMLButtonElement | undefined;
  function previousLine() {
    const lines = cue.fromTranscript ? options.timeline() : options.history;
    const prior = lines.reduce<HistoryCue | undefined>(
      (last, line) => (line.time < cue.time && (!last || line.time > last.time) ? line : last),
      undefined,
    );
    if (rangeStart === cue && rangeEnd) switchTo(rangeEnd);
    else if (prior) switchTo(prior);
  }
  if (dictation) {
    previous = button('hud-btn practice-prev', previousLine);
    for (const [control, icon] of [
      [previous, 'prev'],
      [skip, 'next'],
      [clue, 'hint'],
      [answer, 'eye'],
      [check, 'check'],
    ] as const)
      control.setAttribute('data-icon', icon);
    previous.textContent = copy('Previous', 'Câu trước');
    actions.append(previous);
    const exit = button('hud-btn exit-writing', options.back);
    exit.setAttribute('data-icon', 'close');
    exit.textContent = copy('Exit', 'Thoát');
    exit.title = copy('Exit dictation', 'Thoát nghe chép') + ' (Esc)';
    const submitButton = button('hud-btn deck-check', () => form.requestSubmit());
    submitButton.setAttribute('data-icon', 'check');
    submitButton.textContent = ui('Check');
    submitButton.title = submitButton.textContent + ' (Enter)';
    actions.append(submitButton, exit);
    const tools = document.createElement('div');
    tools.className = 'writing-tools';
    tools.append(range, rate);
    body.append(translation, keys, tools);
  }
  if (dictation) body.append(status);
  drawer.append(body);
  function retry() {
    editor?.reset();
    input.value = '';
    remember();
    checked = revealed = hint = false;
    update();
    focusInput();
  }
  function feedback() {
    result.replaceChildren();
    if (!checked && !revealed) return;
    if (!dictation && attemptScore && 'wordsToPractice' in attemptScore) {
      spokenFeedback(prompt, result, cue, attemptScore, lastScore, language() === 'vi', (line) => {
        stopAuto();
        replay(line);
      });
      return;
    }
    const expected = document.createElement('div');
    expected.className = 'cue-orig';
    // Keep the original punctuation and spacing, including unsegmented scripts.
    if (dictation && checked && attemptScore) {
      let offset = 0;
      for (const token of attemptScore.tokens) {
        if (token.status === 'extra' || !token.expected) continue;
        const at = cue.source.indexOf(token.expected, offset);
        if (at < 0) continue;
        if (token.status !== 'correct') {
          expected.append(document.createTextNode(cue.source.slice(offset, at)));
          const mark = document.createElement('mark');
          mark.textContent = token.expected;
          expected.append(mark);
        } else expected.append(document.createTextNode(cue.source.slice(offset, at + token.expected.length)));
        offset = at + token.expected.length;
      }
      expected.append(document.createTextNode(cue.source.slice(offset)));
    } else expected.textContent = cue.source;
    if (checked && attemptScore) {
      const score = attemptScore;
      const line = document.createElement('div');
      line.className = 'cue-trans';
      line.textContent =
        'correctCount' in score
          ? copy(
              `${score.correctCount} of ${score.totalCount} words correct`,
              `Đúng ${score.correctCount}/${score.totalCount} từ`,
            )
          : t(language(), 'textMatch', {
              score: score.accuracyScore,
              feedback: score.feedback.startsWith('Check these words: ')
                ? t(language(), 'checkWords', { words: score.wordsToPractice.slice(0, 3).join(', ') })
                : ui(score.feedback),
            });
      if ('correctCount' in score) {
        let position = 0,
          assisted = 0;
        for (const token of score.tokens) {
          if (token.status === 'extra') continue;
          if (token.status === 'correct' && cue.hints?.has(position)) assisted++;
          position++;
        }
        if (cue.hints?.size)
          line.textContent +=
            copy(' · Independent ', ' · Tự điền ') +
            (score.correctCount - assisted) +
            copy(' · Assisted ', ' · Có gợi ý ') +
            assisted;
        line.title = copy('Close spellings earn half a point.', 'Từ gần đúng được tính nửa điểm.');
        line.textContent += ' · ' + copy('Score ', 'Điểm ') + score.accuracyScore + '%';
      }
      const diff = document.createElement('div');
      diff.className = 'diff-wrap';
      let missing: HTMLSpanElement | undefined;
      for (const token of score.tokens) {
        if (token.status !== 'missing') missing = undefined;
        if (token.status === 'correct') continue;
        if (token.status === 'missing' && missing) {
          missing.textContent += ' ' + token.expected;
          continue;
        }
        const chip = document.createElement('span');
        chip.className = 'diff-chip diff-' + token.status;
        if (token.status === 'missing') {
          missing = chip;
          chip.textContent = copy('Missing', 'Còn thiếu') + ' · ' + token.expected;
        } else if (token.status === 'extra') chip.textContent = copy('Extra', 'Thừa') + ' · ' + token.actual;
        else chip.textContent = token.actual + ' → ' + token.expected;
        diff.append(chip);
      }
      result.append(line);
      if (diff.children.length) result.append(diff);
    }
    if (dictation && !(checked && attemptScore?.accuracyScore === 100)) result.append(expected);
    if (cue.translation && !cue.translationError && cue.translation !== '…') {
      const meaning = document.createElement('div');
      meaning.className = 'cue-trans';
      meaning.textContent = cue.translation;
      result.append(meaning);
    }
  }
  function sync() {
    const done = checked || revealed;
    const target = nextLine();
    const phase = options.phase();
    const seeking = phase === 'search';
    const moreLines = continuous && phase !== 'end';
    const forward = (hasTarget: boolean) =>
      seeking
        ? copy('Stop searching', 'Dừng tìm')
        : !hasTarget && phase === 'end'
          ? copy('Finish', 'Hoàn tất')
          : hasTarget || moreLines
            ? copy('Next line', 'Câu tiếp theo')
            : copy('Continue watching', 'Xem tiếp');
    shortcuts();
    save.refresh();
    const state = {
      idle: '',
      sample: copy('Listen to the original', 'Đang phát mẫu'),
      turn: dictation ? copy('Your turn to type', 'Đến lượt bạn chép') : copy('Your turn to speak', 'Đến lượt bạn nói'),
      paused: copy('Paused', 'Đã tạm dừng'),
      limit: copy('Paused · uncertain ending', 'Đã dừng · chưa rõ cuối câu'),
      end: copy('End of video', 'Đã hết video'),
      search: copy('Listening for the next line…', 'Đang tìm câu tiếp theo…'),
      missing: copy('No new line. Try again or check CC.', 'Chưa có câu mới. Thử lại hoặc kiểm tra CC.'),
    }[phase];
    const message =
      done && (phase === 'paused' || phase === 'turn') ? copy('Ready to continue', 'Sẵn sàng sang câu tiếp') : state;
    const track = cue.fromTranscript ? options.timeline() : undefined;
    const position = track ? firstAfter(track, cue.time) : 0;
    const text =
      stamp(cue.time) +
      '   ·   ' +
      copy('Line ', 'Câu ') +
      (track?.[position - 1] === cue ? position : turnNumber) +
      (dictation ? copy(' · ' + wordCount + (wordCount === 1 ? ' word' : ' words'), ' · ' + wordCount + ' từ') : '') +
      '  ·  ' +
      message +
      (turnDelay ? copy(' · Next in ', ' · Chuyển sau ') + turnDelay + 's' : '');
    if (status.textContent !== text) status.textContent = text;
    status.setAttribute('data-phase', phase);
    auto.textContent = handsFree ? copy('Hands-free on · Stop', 'Đang rảnh tay · Tắt') : copy('Hands-free', 'Rảnh tay');
    auto.title = copy('Automatically advance after your speaking turn', 'Tự chuyển câu sau khi chờ bạn nói');
    auto.setAttribute('aria-pressed', String(handsFree));
    auto.hidden = !form.hidden || done || !continuous;
    more.hidden = phase !== 'limit';
    more.textContent = copy('Listen 5s more', 'Nghe thêm 5 giây');
    skip.hidden = done;
    skip.textContent = seeking ? copy('Stop searching', 'Dừng tìm') : copy('Skip', 'Bỏ qua');
    next.disabled = !done && isSelected(target);
    next.hidden = (!dictation && done) || (!done && (continuous || isSelected(target)));
    proceed.hidden = false;
    proceed.textContent = forward(!!(checked ? target : nextObserved()));
    next.textContent = done ? forward(!!target) : copy('Switch to live line', 'Chuyển sang câu đang phát');
    next.setAttribute('aria-keyshortcuts', done ? 'Enter' : '');
    next.title = done ? next.textContent + ' (Enter)' : next.textContent;
    next.className = 'hud-btn practice-next' + (done ? ' active' : ' switch-line');
    keys.textContent = copy('Ctrl / ⌘ + Enter to replay', 'Ctrl / ⌘ + Enter để nghe lại');
    check.hidden = done;
    body.setAttribute('data-done', String(done));
    prompt.hidden = dictation || hideOriginal;
    if (recorder) {
      translation.hidden = !showMeaning || !cue.translation || !!cue.translationError || cue.translation === '…';
      translation.textContent = translation.hidden ? '' : cue.translation;
      visibility.title = hideOriginal ? copy('Show original', 'Hiện câu gốc') : copy('Hide original', 'Ẩn câu gốc');
      meaning.title = showMeaning ? copy('Hide translation', 'Ẩn bản dịch') : copy('Show translation', 'Hiện bản dịch');
      visibility.setAttribute('aria-pressed', String(hideOriginal));
      meaning.setAttribute('aria-pressed', String(showMeaning));
      model.setAttribute('data-icon', phase === 'sample' ? 'pause' : 'volume');

      model.title = (phase === 'sample' ? copy('Pause', 'Tạm dừng') : copy('Play original', 'Nghe mẫu')) + ' (Space)';
      rate.textContent = options.speed() + '×';
      rate.title = copy('Playback speed', 'Tốc độ phát');
      proceed.title = proceed.textContent + ' (→)';
      for (const btn of [visibility, meaning, model, proceed]) btn.setAttribute('aria-label', btn.title);
      body.setAttribute('data-blind', String(hideOriginal));
    }
    input.readOnly = seeking;
    if (previous)
      previous.disabled =
        seeking ||
        (!(rangeStart === cue && rangeEnd) &&
          !(track ? position > 1 : options.history.some((line) => line.time < cue.time)));
    editor?.sync();
    if (editor) {
      translation.hidden =
        done ||
        !options.preferences().youtubeDictationTranslation ||
        !cue.translation ||
        !!cue.translationError ||
        cue.translation === '…';
      translation.textContent = translation.hidden ? '' : cue.translation;
      if (editor.boxes())
        keys.textContent =
          copy('Space to advance · Tab to skip · ', 'Cách để tiếp tục · Tab để bỏ qua · ') + keys.textContent;
    }
    check.disabled = !input.value?.trim() || done;
    if (editor) {
      rate.textContent = options.speed() + '×';
      rate.title = copy('Playback speed', 'Tốc độ phát');
      range.hidden = !cue.fromTranscript || !continuous;
      range.setAttribute('aria-pressed', String(!!rangeStart));
      range.textContent =
        rangeEnd && rangeStart
          ? stamp(rangeStart.time) + '–' + stamp(rangeEnd.time) + ' ×'
          : rangeStart
            ? copy('Select last line', 'Chọn câu cuối')
            : 'A–B';
      range.title = rangeStart ? copy('Cancel range', 'Hủy đoạn lặp') : copy('Repeat from this line', 'Lặp từ câu này');
      const submit = actions.querySelector?.<HTMLButtonElement>('.deck-check');
      if (submit) {
        submit.disabled = check.disabled;
        submit.hidden = done;
      }
      again.setAttribute('data-icon', phase === 'sample' ? 'replay' : 'play');
      for (const control of [previous!, skip, clue, answer]) {
        control.title = control.textContent || '';
        control.setAttribute('aria-label', control.title);
      }
    }
  }
  function update() {
    const activity = ui(dictation ? 'Dictation' : 'Shadowing');
    time.textContent = stamp(cue.time);
    setTitle(activity + ' · ' + time.textContent, activity);
    watch.title = copy('Resume watching', 'Tiếp tục xem');
    watch.setAttribute('aria-label', watch.title);
    recorder?.render(!form.hidden);
    back.title = copy('Back to lines', 'Về danh sách');
    back.setAttribute('aria-label', back.title);
    model.textContent = copy('Play original', 'Nghe mẫu');
    slow.textContent = copy('Play slower', 'Nghe chậm');
    slow.title = copy('Slow down for this replay only', 'Chỉ giảm tốc độ cho lần nghe này');
    const count = wordCount;
    if (dictation || !cue.fromTranscript)
      prompt.textContent = dictation
        ? copy('Listen and type · ' + count + (count === 1 ? ' word' : ' words'), 'Nghe và nhập lại · ' + count + ' từ')
        : cue.source;
    if (recorder && !checked && cue.fromTranscript) {
      options.guide.render(prompt, cue);
      options.guide.paint(prompt, cue, options.clock(), true);
    }
    prompt.className = dictation ? 'cue-orig dictation-prompt' : 'cue-orig';
    updateMask();
    const inputLabel = dictation
      ? ui('Type the sentence you hear…')
      : copy('Repeat aloud, then type what you said…', 'Nói theo, rồi nhập lại lời bạn vừa nói…');
    input.placeholder = dictation ? '' : inputLabel;
    input.setAttribute('aria-label', inputLabel);
    check.textContent = ui(dictation ? 'Check' : 'Evaluate') + ' ↵';
    again.hidden = !dictation;
    again.textContent = copy('Replay', 'Nghe lại');
    slow.title += ' (Ctrl / ⌘ + Shift + Enter)';
    slow.setAttribute('aria-keyshortcuts', 'Control+Shift+Enter Meta+Shift+Enter');
    again.title = ui('Replay practice caption') + ' (Ctrl / ⌘ + Enter)';
    clue.hidden = !dictation || checked || revealed;
    clue.textContent = copy('Hint', 'Gợi ý');
    clue.setAttribute('aria-pressed', String(hint));
    answer.hidden = !dictation && !checked;
    answer.textContent = checked || revealed ? ui('Try again') : ui('Show answer');
    sync();
    feedback();
  }
  function submit() {
    if (!input.value.trim() || checked || revealed || input.readOnly) return;
    options.pause();
    const evaluate = dictation ? evaluateDictationAttempt : evaluateShadowingAttempt;
    attemptScore = evaluate(cue.source, input.value.trim());
    if (recorder) {
      lastScore = cue.spokenScore;
      cue.spokenScore = attemptScore.accuracyScore;
    }
    cue.score = attemptScore.accuracyScore;
    checked = true;
    editor?.clearHint();
    revealed = false;
    remember();
    update();
    focusInput();
    showInDrawer(result);
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  function onEnter(event: KeyboardEvent) {
    if (
      event.keyCode !== 229 &&
      !event.altKey &&
      event.key === 'Enter' &&
      (!event.shiftKey || event.ctrlKey || event.metaKey) &&
      !event.isComposing
    ) {
      event.preventDefault();
      if (event.repeat) return;
      if (event.ctrlKey || event.metaKey) replayAttempt(event.shiftKey);
      else if (checked || revealed) advance();
      else submit();
    }
  }
  input.addEventListener('keydown', onEnter);
  input.addEventListener('input', () => {
    editor?.editingText();
    edited();
  });
  function edited() {
    hint = false;
    if (checked || revealed) {
      checked = revealed = false;
      update();
    } else {
      updateMask();
      sync();
    }
    remember();
  }
  update();
  return {
    body,
    chooseLine,
    speaking: !!recorder,
    masked: () => hideOriginal,
    translated: () => showMeaning,
    tick() {
      if (recorder && !checked && cue.fromTranscript) options.guide.paint(prompt, cue, options.clock(), true);
    },
    shortcut(event: KeyboardEvent) {
      if (!recorder || !event.isTrusted || event.isComposing || !form.hidden) return false;
      if (!event.composedPath?.().includes(body)) return false;
      const target = event.composedPath?.()[0] as HTMLElement | undefined;
      if (
        target?.tagName === 'BUTTON' &&
        target.matches?.(':focus-visible') &&
        (event.key === 'Enter' || event.key === ' ')
      )
        return false;
      if (event.key === 'Enter' && recorder.supported) void recorder.toggle(event);
      else if (event.key === ' ') toggleSample();
      else if (event.key === 'ArrowLeft') previousLine();
      else if (event.key === 'ArrowRight') proceed.click();
      else return false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    },
    switchTo,
    sync,
    update,
    canGrow: () => !input.value && !checked && !revealed && !cue.hints?.size && !hint,
    refreshPrompt: () => {
      if (dictation) wordCount = evaluateDictationAttempt(cue.source, '').totalCount;
      update();
    },
    onPhase: (phase: PracticePhase) => {
      cancelTimer();
      sync();
      if (phase !== 'turn' && phase !== 'limit' && phase !== 'end') return;
      if (compareAfter) {
        compareAfter = false;
        recorder?.playMine();
      } else if (handsFree && phase === 'turn' && form.hidden && !checked && !revealed) {
        const ms =
          options.preferences().youtubeSpeakingWait * 1000 ||
          Math.min(15000, Math.max(3000, ((cue.end ?? cue.time + 3) - cue.time) * 1250 + 800));
        status.style.setProperty('--turn-duration', ms + 'ms');
        status.classList.add('counting');
        turnDelay = Math.ceil(ms / 1000);
        sync();
        timer = setTimeout(() => {
          timer = undefined;
          if (handsFree && !document.hidden && options.phase() === 'turn') goForward(nextObserved());
        }, ms);
      }
    },
    interrupt: () => {
      cancelTimer();
      compareAfter = false;
      recorder?.interrupt();
    },
    suspend: () => {
      stopAuto();
      recorder?.interrupt();
      sync();
    },
    dispose: () => {
      editor?.dispose();
      resize?.disconnect();
      stopAuto();
      remember();
      recorder?.reset();
    },
    showInput: () => {
      if (!form.hidden) focusInput();
      else body.focus?.({ preventScroll: true });
    },
  };
}
