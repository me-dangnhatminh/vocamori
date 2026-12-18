import { evaluateDictationAttempt, type YoutubePreferences } from '@vocamori/shared';
import type { DrawerOptions, HistoryCue } from './drawers';

import { splitDraft } from './study-model';

type Copy = (en: string, vi: string) => string;

export function createDictation(
  options: DrawerOptions,
  copy: Copy,
  selected: () => HistoryCue,
  input: HTMLTextAreaElement,
  mask: HTMLElement,
  form: HTMLFormElement,
  body: HTMLElement,
  edit: () => void,
  enter: (event: KeyboardEvent) => void,
) {
  const slots = document.createElement('div');
  slots.className = 'dictation-boxes';
  form.append(slots);
  const help = document.createElement('div');
  help.className = 'word-hint';
  help.setAttribute('role', 'status');
  const settings = document.createElement('details');
  settings.className = 'dictation-settings';
  const summary = document.createElement('summary');
  const menu = document.createElement('div');
  menu.className = 'study-menu';
  settings.append(summary, menu);
  body.append(settings, help);
  const controls: Array<() => void> = [];
  let fields: HTMLInputElement[] = [];
  let words: string[] = [];
  let previous: HistoryCue | undefined;
  let source = '';
  let cursor = 0;
  let boxes = false;
  let context: AudioContext | undefined;
  function sound() {
    const p = options.preferences();
    if (!p.youtubeDictationSound || !p.youtubeDictationVolume || typeof AudioContext === 'undefined') return;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') void context.resume().catch(() => {});
      const tone = context.createOscillator(),
        gain = context.createGain(),
        time = context.currentTime;
      tone.frequency.setValueAtTime(1060, time);
      tone.frequency.exponentialRampToValueAtTime(310, time + 0.021);
      gain.gain.setValueAtTime(p.youtubeDictationVolume * 0.0016, time);
      gain.gain.exponentialRampToValueAtTime(0.00001, time + 0.026);
      tone.connect(gain).connect(context.destination);
      tone.start();
      tone.stop(time + 0.028);
    } catch {
      /* A blocked audio device must not interrupt typing. */
    }
  }
  function typing(event: Event) {
    const typed = event as InputEvent;
    if (typed?.inputType === 'insertText' && typed.data && !typed.isComposing) sound();
  }
  input.addEventListener('input', typing);
  function focus(index = cursor) {
    const element = boxes ? fields[index] : input;
    element?.focus?.({ preventScroll: true });
    return element ?? input;
  }
  function saveDraft(field: HTMLInputElement) {
    const cue = selected();
    const room = Math.max(
      0,
      input.maxLength -
        fields.length +
        1 -
        fields.reduce((sum, item) => sum + (item === field ? 0 : item.value.length), 0),
    );
    if (field.value.length > room) field.value = field.value.slice(0, room);
    cue.boxDraft = fields.map((item) => item.value);
    input.value = cue.boxDraft.join(' ').trimEnd();
    edit();
  }
  function build() {
    const cue = selected();
    words = evaluateDictationAttempt(cue.source, '').tokens.map((t) => t.expected);
    const values = cue.boxDraft?.length === words.length ? cue.boxDraft : splitDraft(input.value, words.length);
    const caret = input.selectionStart ?? input.value.length;
    const offset = input.value.slice(0, caret).split(/\s/u).length - 1;
    cursor = Math.max(0, Math.min(cue.boxCursor ?? offset, words.length - 1));
    fields = words.map((word, i) => {
      const field = document.createElement('input');
      field.className = 'dictation-box';
      field.value = values[i]!;
      field.maxLength = 2000;
      field.autocomplete = 'off';
      field.autocapitalize = 'off';
      field.spellcheck = false;
      field.style.width = Math.min(28, Math.max(2.2, Array.from(word).length * 0.7 + 1.25)) + 'em';
      field.setAttribute('aria-label', copy('Word ', 'Từ ') + (i + 1) + ' / ' + words.length);
      field.addEventListener('focus', () => {
        cursor = i;
        cue.boxCursor = i;
      });
      field.addEventListener('input', (e) => {
        field.removeAttribute?.('aria-invalid');
        help.textContent = '';
        typing(e);
        saveDraft(field);
      });
      field.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229 || e.altKey) return;
        if (e.key === 'Enter') return enter(e);
        if (e.ctrlKey || e.metaKey) return;
        if (e.key === 'Backspace' && !field.value && i > 0) {
          e.preventDefault();
          focus(i - 1);
        }
        if (e.key !== ' ') return;
        e.preventDefault();
        if (e.repeat) return;
        if (options.preferences().youtubeDictationStrict && !evaluateDictationAttempt(word, field.value).isExactMatch) {
          field.setAttribute('aria-invalid', 'true');
          help.textContent = copy('Try again or press Tab to skip.', 'Thử lại hoặc nhấn Tab để bỏ qua.');
          return;
        }
        if (i + 1 < words.length) focus(i + 1);
        else form.requestSubmit();
      });
      return field;
    });
    slots.replaceChildren(...fields);
  }
  function control(key: keyof YoutubePreferences, en: string, vi: string) {
    const row = document.createElement('label'),
      label = document.createElement('span'),
      toggle = document.createElement('input');
    const volume = key === 'youtubeDictationVolume';
    toggle.type = volume ? 'range' : 'checkbox';
    if (volume) {
      toggle.min = '0';
      toggle.max = '100';
    }
    row.append(label, toggle);
    menu.append(row);
    controls.push(() => {
      const p = options.preferences();
      label.textContent = copy(en, vi) + (volume ? ' ' + p.youtubeDictationVolume + '%' : '');
      if (volume) toggle.value = String(p.youtubeDictationVolume);
      else toggle.checked = !!p[key];
      if (key === 'youtubeDictationStrict') row.hidden = !boxes;
      if (volume) row.hidden = !p.youtubeDictationSound;
    });
    toggle.addEventListener('change', () => {
      options.setYoutube({ [key]: volume ? Number(toggle.value) : toggle.checked });
      sync();
      if (volume || key === 'youtubeDictationSound') sound();
      if (key === 'youtubeDictationBoxes') {
        settings.open = false;
        focus();
      }
    });
    return toggle;
  }
  control('youtubeDictationBoxes', 'Word boxes instead of dots', 'Ô từng từ thay dấu chấm');
  control('youtubeDictationStrict', 'Check each word on Space', 'Kiểm tra từ khi nhấn cách');
  control('youtubeDictationTranslation', 'Translation', 'Hiện bản dịch');
  control('youtubeDictationSound', 'Typing sounds', 'Âm gõ phím');
  control('youtubeDictationVolume', 'Volume', 'Âm lượng');
  settings.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      settings.open = false;
      focus();
    }
  });
  settings.addEventListener('focusout', (e) => {
    if (e.relatedTarget instanceof Node && !settings.contains(e.relatedTarget)) settings.open = false;
  });
  function sync() {
    const cue = selected();
    const changed = previous !== cue || source !== cue.source;
    const enabled = options.preferences().youtubeDictationBoxes;
    if (changed || enabled !== boxes) {
      if (!changed && boxes && !enabled) {
        const pos =
          fields.slice(0, cursor).reduce((sum, field) => sum + field.value.length + 1, 0) +
          (fields[cursor]?.selectionStart ?? 0);
        if (pos > input.value.length) input.value = input.value.padEnd(pos);
        input.setSelectionRange?.(pos, pos);
      }
      if (changed) {
        help.textContent = '';
        previous = cue;
        source = cue.source;
      }
      if (enabled) build();
      else if (changed) words = evaluateDictationAttempt(cue.source, '').tokens.map((t) => t.expected);
      boxes = enabled && fields.length > 0;
    }
    slots.hidden = !boxes;
    mask.hidden = input.hidden = boxes;
    summary.title = copy('Dictation settings', 'Cài đặt nghe chép');
    summary.setAttribute('aria-label', summary.title);
    summary.setAttribute('data-icon', 'sliders');
    controls.forEach((update) => update());
    for (const field of fields) field.readOnly = input.readOnly;
  }
  function hint() {
    const cue = selected();
    const typed = input.value.trimStart().split(/\s+/u);
    const idx = typed.length - 1;
    const i = boxes
      ? cursor
      : Math.min(words.length - 1, idx + Number(typed[idx]!.length >= (words[idx]?.length ?? Infinity)));
    const word = words[i];
    if (!word) return false;
    cue.hints ??= new Map();
    const level = cue.hints.has(i) ? 2 : 1;
    cue.hints.set(i, level);
    const value = level === 1 ? Array.from(word)[0] + '…' : word;
    help.textContent = copy('Word ', 'Từ ') + (i + 1) + ' · ' + value;
    if (boxes) fields[i]!.placeholder = value;
    return level === 1 && (!typed[idx] || idx < i);
  }
  return {
    sync,
    focus,
    hint,
    boxes: () => boxes,
    editingText() {
      delete selected().boxDraft;
      delete selected().boxCursor;
      help.textContent = '';
    },
    reset() {
      delete selected().boxDraft;
      delete selected().boxCursor;
      delete selected().hints;
      previous = undefined;
    },
    clearHint() {
      help.textContent = '';
      for (const field of fields) field.placeholder = '';
    },
    dispose() {
      void context?.close().catch(() => {});
    },
  };
}
