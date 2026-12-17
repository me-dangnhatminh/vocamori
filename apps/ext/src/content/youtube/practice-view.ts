import {
  evaluateDictationAttempt,
  evaluateShadowingAttempt,
  maskDictationPrompt,
  t,
  translateFixedUi,
} from '@vocamori/shared';
import {
  button,
  header,
  modeSwitch,
  stamp,
  lineSave,
  type DrawerOptions,
  type HistoryCue,
  type PracticeMode,
} from './drawers';
import { followingLine } from './lesson';
import type { PracticePhase } from './practice-playback';
import { createDictation } from './dictation';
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
  const setTitle = header(options);
  const dictation = mode === 'dictation';
  drawer.onscroll = null;
  const back = button('hud-btn back-lines', options.back);
  back.setAttribute('data-icon', 'back');
  drawer.children[0]!.append(back);
  const modes = modeSwitch(options, mode);
  const ui = (text: string) => translateFixedUi(text, language());
  const copy = (en: string, vi: string) => (language() === 'vi' ? vi : en);
  let cue = initial;
  const save = lineSave(options, () => cue);
  drawer.children[0]!.append(save.control);
  let hint = false;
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
    remaining.textContent = checked || revealed ? '' : remainingPrompt(cue.source, draft, hint);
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
    else (checked ? next : proceed).focus?.({ preventScroll: true });
  }
  const again = button('hud-btn practice-replay', () => replayAttempt());
  again.setAttribute('data-icon', 'volume');
  const slow = button('hud-btn practice-slow', () => replayAttempt(true));
  const model = button('hud-btn model-play', () => replayAttempt());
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
  const proceed = button('hud-btn active voice-next', () => goForward(nextObserved()));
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
    if (target) return switchTo(target);
    if (options.phase() === 'end') return options.back();
    if (!continuous) return options.resume();
    remember();
    cancelTimer();
    options.searchNext(cue, switchTo);
  }
  again.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
  function remainingLine() {
    if (continuous) return nextObserved();
    const pool = options.search.saved ? options.history.filter((line) => line.saved) : options.history;
    return followingLine(pool, cue, options.search.review);
  }
  function nextObserved() {
    // Follow chronological order even when replay has moved a row to the top of History.
    if (continuous && cue.fromTranscript && options.transcript().count) {
      // A seek may have left a much later line in history. Let the media clock
      // reveal the next segment before jumping to an unrelated retained line.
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
    if (!live && (checked || revealed)) {
      goForward(undefined);
      return;
    }
    if (!live || isSelected(live)) return;
    switchTo(live);
  }
  function switchTo(target: HistoryCue) {
    cancelTimer();
    compareAfter = false;
    turnNumber++;
    remember();
    recorder?.reset();
    cue = target;
    checked = revealed = hint = false;
    input.value = cue.drafts?.[mode] ?? '';
    form.hidden = !!recorder && !input.value;
    if (dictation) wordCount = evaluateDictationAttempt(cue.source, '').totalCount;
    select(target);
    update();
    drawer.scrollTop = 0;
    if (!form.hidden) focusInput();
    else proceed.focus?.({ preventScroll: true });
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
    const sample = document.createElement('div');
    sample.className = 'voice-sample';
    sample.append(model, slow);
    body.append(translation);
    body.append(sample, recorder.panel, proceed, auto);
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
  if (dictation) {
    previous = button('hud-btn practice-prev', () => {
      const lines = cue.fromTranscript ? options.timeline() : options.history;
      const prior = lines.reduce<HistoryCue | undefined>(
        (last, line) => (line.time < cue.time && (!last || line.time > last.time) ? line : last),
        undefined,
      );
      if (prior) switchTo(prior);
    });
    previous.textContent = copy('Previous', 'Câu trước');
    actions.append(previous);
    body.append(translation, keys);
  }
  body.append(status);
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
    modes();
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
    const text =
      stamp(cue.time) +
      '   ·   ' +
      copy('Line ', 'Câu ') +
      (cue.fromTranscript ? options.timeline().indexOf(cue) + 1 || turnNumber : turnNumber) +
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
    next.hidden = !done && (continuous || isSelected(target));
    proceed.hidden = done || !form.hidden;
    proceed.textContent = forward(!!nextObserved()) + (form.hidden ? ' ↵' : '');
    next.textContent = done ? forward(!!target) : copy('Switch to live line', 'Chuyển sang câu đang phát');
    next.setAttribute('aria-keyshortcuts', done ? 'Enter' : '');
    next.title = done ? next.textContent + ' (Enter)' : next.textContent;
    next.className = 'hud-btn practice-next' + (done ? ' active' : ' switch-line');
    keys.textContent = copy('Ctrl / ⌘ + Enter to replay', 'Ctrl / ⌘ + Enter để nghe lại');
    check.hidden = done;
    body.setAttribute('data-done', String(done));
    prompt.hidden = dictation;
    input.readOnly = seeking;
    if (previous)
      previous.disabled =
        seeking || !(cue.fromTranscript ? options.timeline() : options.history).some((line) => line.time < cue.time);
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
  }
  function update() {
    setTitle(ui(dictation ? 'Dictation' : 'Shadowing') + ' · ' + stamp(cue.time));
    recorder?.render(!form.hidden);
    back.title = copy('Back to lines', 'Về danh sách');
    back.setAttribute('aria-label', back.title);
    model.textContent = copy('Play original', 'Nghe mẫu');
    slow.textContent = copy('Play slower', 'Nghe chậm');
    slow.title = copy('Slow down for this replay only', 'Chỉ giảm tốc độ cho lần nghe này');
    const count = wordCount;
    prompt.textContent = dictation
      ? copy('Listen and type · ' + count + (count === 1 ? ' word' : ' words'), 'Nghe và nhập lại · ' + count + ' từ')
      : cue.source;
    translation.hidden = !cue.translation || cue.translationError === true || cue.translation === '…' || checked;
    translation.textContent = translation.hidden ? '' : cue.translation;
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
        const ms = Math.min(15000, Math.max(3000, ((cue.end ?? cue.time + 3) - cue.time) * 1250 + 800));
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
      else proceed.focus?.({ preventScroll: true });
    },
  };
}
