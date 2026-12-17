import {
  phrasesInContext,
  readingInsight,
  segmentCaptionTokens,
  type ReadingLevel,
  t,
  translateFixedUi,
  type DataRecord,
  type UiLanguage,
  isRecord,
  MAX_SELECTION_TRANSLATION_CHARS,
} from '@vocamori/shared';
import { sendRuntimeMessageWithCallback as send } from '../../platform/messaging';
import { cardButton, comparisonTools, pinButton, type Lookup } from './card-tools';

type Reader = {
  lang: UiLanguage;
  pinned: boolean;
  pin: (value: boolean) => void;
  close: () => void;
  speak: (button: HTMLButtonElement) => void;
  level: ReadingLevel;
  study: (translation: string) => HTMLElement;
  retry: () => void;
  follow: (term: string, trigger: HTMLElement) => void;
};

function section(label: string) {
  const block = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = label;
  block.append(summary);
  return block;
}

function readingNotes(text: string, vi: boolean) {
  const notes: string[] = [];
  if (/\bthere\s+(?:is|are|was|were)\b/i.test(text))
    notes.push(
      vi
        ? 'There + be giới thiệu sự vật hoặc sự việc đang được nói đến.'
        : 'There + be introduces something that exists or happens.',
    );
  if (/\b(?:although|though|whereas|however|despite)\b/i.test(text))
    notes.push(
      vi
        ? 'Tìm hai ý tương phản ở hai phía của từ nối.'
        : 'Look for the two contrasting ideas linked by the connector.',
    );
  if (/\b(?:have|has|had)\s+(?:been|done|gone|seen|\w+ed)\b/i.test(text))
    notes.push(
      vi
        ? 'Have/has/had + phân từ có thể diễn tả hành động xảy ra trước mốc thời gian đang nói đến.'
        : 'Have/has/had + a past participle can place an action before the time being discussed.',
    );
  if (/\bto\s+(?:put|get|make|take|do|go|learn|use|be|have)\b/i.test(text))
    notes.push(
      vi
        ? 'To + động từ nguyên mẫu thường diễn tả mục đích hoặc bổ sung ý cho động từ đứng trước.'
        : 'To + a base verb often gives a purpose or completes the meaning of an earlier verb.',
    );
  return notes;
}

// Each token remains in the original sentence. One tab stop for the whole
// line, with arrow navigation, even for a 2,000-character passage.
function sourceLine(text: string, follow: Reader['follow'], vi: boolean) {
  const source = document.createElement('p');
  source.className = 'long-source';
  const terms: HTMLButtonElement[] = [];
  let offset = 0;
  for (const part of segmentCaptionTokens(text)) {
    if (!part.isWord) {
      source.append(document.createTextNode(part.text));
      offset += part.text.length;
      continue;
    }
    const token = document.createElement('button');
    token.type = 'button';
    token.className = 'source-token';
    token.dataset.offset = String(offset);
    token.textContent = part.text;
    token.title = (vi ? 'Tra từ ' : 'Look up ') + part.text;
    token.tabIndex = terms.length === 0 ? 0 : -1;
    const index = terms.length;
    token.addEventListener('click', () => follow(part.text, token));
    token.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const next = event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1 : index;
      if (index === next || !terms[next]) return;
      event.preventDefault();
      token.tabIndex = -1;
      terms[next]!.tabIndex = 0;
      terms[next]!.focus();
    });
    terms.push(token);
    source.append(token);
    offset += part.text.length;
  }
  source.append(document.createTextNode(text.slice(offset)));
  return source;
}

export function passageCard(card: HTMLElement, params: Lookup, reader: Reader) {
  const { text, sourceLanguage, language } = params;
  const { lang } = reader,
    vi = lang === 'vi';
  const ui = (s: string) => translateFixedUi(s, lang);
  const head = document.createElement('div');
  head.className = 'long-head';
  head.title = ui('Drag to move this card');
  const caption = document.createElement('strong');
  caption.textContent = sourceLanguage.toUpperCase() + ' → ' + language.toUpperCase();
  const tools = document.createElement('div');
  tools.className = 'long-tools';
  const status = document.createElement('p');
  status.className = 'long-status';
  status.setAttribute('role', 'status');
  const retry = cardButton(ui('Translate selected text'), 'languages', reader.retry);
  retry.className = 'long-tool translate-tool';
  const speak = cardButton(ui('Read selected text'), 'speaker', () => reader.speak(speak));
  const copy = cardButton(ui('Copy translation'), 'copy', async () => {
    const translation = card.querySelector('.long-translation')?.textContent;
    if (!translation) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(translation);
      status.textContent = ui('Translation copied.');
    } catch {
      status.textContent = ui('Copy failed. Check clipboard permissions.');
    }
  });
  copy.classList.add('long-tool');
  const save = cardButton(t(lang, 'saveSentenceLabel'), 'heart', () => {});
  save.classList.add('sentence-save');
  save.setAttribute('aria-pressed', 'false');
  const close = cardButton(ui('Close'), 'close', reader.close);
  tools.append(retry, speak, copy, save, pinButton(lang, reader.pinned, reader.pin), close);
  head.append(caption, tools);
  const content = document.createElement('div');
  content.className = 'long-content';
  // The plain source is readable while loading. Only settled lookups can be nested.
  const plain = document.createElement('p');
  plain.className = 'long-source';
  plain.textContent = text;
  content.append(plain, status);
  card.replaceChildren(head, content);
  function loading() {
    status.textContent = ui('Translating selection…');
    save.disabled = copy.disabled = retry.hidden = true;
  }
  loading();
  function fail(message: string) {
    retry.hidden = false;
    retry.title = t(lang, 'tryAgain');
    status.textContent = ui(message);
  }
  function ready(result: DataRecord) {
    const translated = String(result.translation || '');
    if (!translated) {
      fail('Translation unavailable. Check your connection and try again.');
      return;
    }
    status.textContent = '';
    const gloss = document.createElement('p');
    gloss.className = 'long-translation';
    gloss.textContent = translated;
    content.replaceChildren(sourceLine(text, reader.follow, vi), gloss, status);
    const analysis = isRecord(result.analysis) ? result.analysis : {};
    const phrases = phrasesInContext(text, sourceLanguage);
    const terms = Array.isArray(analysis.keyTerms)
      ? analysis.keyTerms.filter(isRecord).map((item) => String(item.word))
      : [];
    const examples = [...new Set([...phrases, ...terms])]
      .filter((term) => term.length <= 100 && text.includes(term))
      .slice(0, 6);
    if (examples.length) {
      const learn = section(vi ? 'Từ và cụm từ đáng học' : 'Words and phrases');
      const chips = document.createElement('div');
      chips.className = 'term-chips';
      for (const term of examples) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'term-chip';
        chip.textContent = term;
        chip.addEventListener('click', () => reader.follow(term, chip));
        chips.append(chip);
      }
      learn.append(chips);
      content.append(learn);
    }
    const note = readingInsight(text, text, sourceLanguage, lang, reader.level);
    const notes = sourceLanguage === 'en' ? readingNotes(text, vi) : [];
    const info = section(
      notes.length
        ? vi
          ? 'Cách dùng và bản dịch'
          : 'Usage and translations'
        : vi
          ? 'Thông tin bản dịch'
          : 'Translation details',
    );
    if (analysis.wordCount && analysis.estimatedLevel && sourceLanguage === 'en') {
      const level = document.createElement('small');
      level.textContent =
        (vi ? 'Ước tính theo độ dài · ' : 'Length estimate · ') +
        t(lang, 'wordLevel', { count: Number(analysis.wordCount), level: String(analysis.estimatedLevel) });
      info.append(level);
    }
    for (const item of note.structures) {
      const line = document.createElement('p');
      const name = document.createElement('strong');
      name.textContent = item.pattern;
      line.append(name, document.createTextNode(' · ' + item.explanation));
      info.append(line);
    }
    for (const note of notes) {
      const line = document.createElement('p');
      line.textContent = note;
      info.append(line);
    }
    info.append(comparisonTools(params, lang, String(result.engine || params.engine)));
    content.append(reader.study(translated), info);
    copy.disabled = false;
    save.disabled = translated.length > MAX_SELECTION_TRANSLATION_CHARS;
    if (save.disabled)
      status.textContent = vi
        ? 'Bản dịch quá dài để lưu. Hãy chọn đoạn ngắn hơn.'
        : 'Translation too long to save. Select a shorter passage.';
    save.onclick = () => {
      if (save.disabled) return;
      save.disabled = true;
      save.setAttribute('aria-busy', 'true');
      status.textContent = t(lang, 'saving');
      send(
        {
          type: 'save-selection-sentence',
          sourceText: text,
          translatedText: translated,
          sourceLanguage,
          targetLanguage: language,
        },
        (response) => {
          save.setAttribute('aria-busy', 'false');
          if (response.saved !== true) {
            save.disabled = false;
            status.textContent = ui(String(response.error || 'Try again'));
            return;
          }
          save.classList.add('active');
          save.setAttribute('aria-pressed', 'true');
          save.title = t(lang, 'savedSentence');
          save.setAttribute('aria-label', save.title);
          status.textContent = response.pending ? t(lang, 'willSync') : ui('Sentence saved to Learning Center');
        },
      );
    };
  }
  return { loading, ready, fail };
}
