import {
  segmentCaptionTokens,
  t,
  translateFixedUi,
  type DataRecord,
  type UiLanguage,
  isRecord,
  MAX_SELECTION_TRANSLATION_CHARS,
} from '@vocamori/shared';
import { sendRuntimeMessageWithCallback as send } from '../../platform/messaging';
import { cardTabs } from './card-tabs';
import { cardButton, comparisonTools, type Lookup } from './card-tools';

type Reader = {
  lang: UiLanguage;
  close: () => void;
  speak: (button: HTMLButtonElement) => void;
  study: (translation: string) => HTMLElement;
  retry: () => void;
  follow: (term: string, trigger: HTMLElement) => void;
};

// Each token remains in the original sentence. One tab stop for the whole
// line, with arrow navigation, even for a 2,000-character passage.
function sourceLine(text: string, follow: Reader['follow'], vi: boolean) {
  const source = document.createElement('p');
  source.className = 'long-source';
  const terms: HTMLButtonElement[] = [];
  let offset = 0;
  let tabStop = 0;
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
    token.addEventListener('focus', () => {
      terms[tabStop]!.tabIndex = -1;
      token.tabIndex = 0;
      tabStop = index;
    });
    token.addEventListener('click', () => follow(part.text, token));
    token.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const next = event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1 : index;
      if (index === next || !terms[next]) return;
      event.preventDefault();
      terms[next]!.focus();
    });
    terms.push(token);
    source.append(token);
    offset += part.text.length;
  }
  source.append(document.createTextNode(text.slice(offset)));
  return { source, terms };
}

function studyRow(row: HTMLElement, title: string, description: string) {
  const heading = document.createElement('strong');
  heading.textContent = title;
  const body = document.createElement('span');
  body.textContent = description;
  row.append(heading, body);
}

function vocabularyPanel(
  analysis: DataRecord,
  text: string,
  { source, terms: tokens }: ReturnType<typeof sourceLine>,
  reader: Reader,
) {
  const vi = reader.lang === 'vi';
  const panel = document.createElement('div');
  panel.className = 'passage-vocabulary';
  const seen = new Set<string>();
  const ends = new Set(tokens.map((token) => Number(token.dataset.offset) + (token.textContent?.length ?? 0)));
  const roles: Record<string, string> = {
    Adverb: 'Trạng từ',
    Noun: 'Danh từ',
    Adjective: 'Tính từ',
    'Verb form': 'Dạng động từ',
    'Core term': 'Từ chính',
  };
  for (const entry of Array.isArray(analysis.keyTerms) ? analysis.keyTerms : []) {
    if (!isRecord(entry) || typeof entry.word !== 'string') continue;
    const term = entry.word;
    if (!term || term.length > 100 || seen.has(term) || !text.includes(term)) continue;
    seen.add(term);
    const role = typeof entry.role === 'string' ? entry.role : '';
    const lemma = typeof entry.lemma === 'string' && entry.lemma !== term.toLowerCase() ? entry.lemma : '';
    const description = [lemma, vi && Object.hasOwn(roles, role) ? roles[role] : role].filter(Boolean).join(' · ');
    const row = document.createElement('button');
    row.className = 'term-chip';
    row.type = 'button';
    studyRow(row, term, description);
    // Map suggestions to full tokens only. "light" must never highlight "slightly".
    const first = tokens.find(
      (token) =>
        text.startsWith(term, Number(token.dataset.offset)) && ends.has(Number(token.dataset.offset) + term.length),
    );
    if (first) {
      const start = Number(first.dataset.offset);
      row.dataset.offset = String(start);
      const matches = tokens.filter(
        (token) => Number(token.dataset.offset) >= start && Number(token.dataset.offset) < start + term.length,
      );
      const highlight = (active: boolean) => {
        for (const token of matches) token.classList.toggle('highlight', active);
        if (!active) return;
        const bounds = source.getBoundingClientRect();
        const { top } = first.getBoundingClientRect();
        const bottom = matches.at(-1)!.getBoundingClientRect().bottom;
        if (top < bounds.top || bottom > bounds.bottom)
          source.scrollTop += (top + bottom - bounds.top - bounds.bottom) / 2;
      };
      for (const token of matches) token.classList.add('related');
      row.addEventListener('pointerenter', () => highlight(true));
      row.addEventListener('focus', () => highlight(true));
      row.addEventListener('pointerleave', () => highlight(false));
      row.addEventListener('blur', () => highlight(false));
    }
    row.addEventListener('click', () => reader.follow(term, row));
    panel.append(row);
    if (seen.size === 6) break;
  }
  if (!seen.size)
    panel.textContent = vi
      ? 'Chọn một từ trong câu gốc để tra nghĩa.'
      : 'Select a word in the original text to look it up.';
  return panel;
}

function grammarPanel(analysis: DataRecord, vi: boolean) {
  const panel = document.createElement('div');
  panel.className = 'passage-grammar';
  // The translation contract supplies explanations without source spans.
  for (const entry of Array.isArray(analysis.grammarPatterns) ? analysis.grammarPatterns : []) {
    if (!isRecord(entry) || typeof entry.pattern !== 'string' || typeof entry.explanation !== 'string') continue;
    const row = document.createElement('div');
    row.className = 'grammar-note';
    studyRow(row, entry.pattern, entry.explanation);
    panel.append(row);
  }
  if (!panel.children.length)
    panel.textContent = vi ? 'Chưa có ghi chú ngữ pháp cho đoạn này.' : 'No grammar notes for this passage.';
  return panel;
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
  retry.className = 'card-tool long-tool translate-tool';
  const speak = cardButton(ui('Read selected text'), 'speaker', () => reader.speak(speak));
  speak.setAttribute('aria-pressed', 'false');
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
  tools.append(retry, speak, copy, save, close);
  head.append(caption, tools);
  const content = document.createElement('div');
  content.className = 'long-content';
  // The plain source is readable while loading. Only settled lookups can be nested.
  const plain = document.createElement('p');
  plain.className = 'long-source';
  plain.lang = sourceLanguage;
  plain.textContent = text;
  card.replaceChildren(head, content, status);
  function loading() {
    content.replaceChildren(plain);
    status.textContent = ui('Translating selection…');
    save.disabled = copy.disabled = retry.hidden = true;
  }
  loading();
  function fail(message: string) {
    retry.hidden = false;
    retry.title = t(lang, 'tryAgain');
    retry.setAttribute('aria-label', retry.title);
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
    gloss.lang = language;
    const line = sourceLine(text, reader.follow, vi);
    const { source } = line;
    source.lang = sourceLanguage;
    const analysis = isRecord(result.analysis) ? result.analysis : {};
    const translation = document.createElement('div');
    translation.className = 'passage-translation';
    translation.append(gloss, comparisonTools(params, lang, String(result.engine || params.engine)));
    const vocabulary = vocabularyPanel(analysis, text, line, reader);
    const grammar = grammarPanel(analysis, vi);
    if (analysis.wordCount && analysis.estimatedLevel && sourceLanguage === 'en') {
      const level = document.createElement('small');
      level.textContent =
        (vi ? 'Ước tính theo độ dài · ' : 'Length estimate · ') +
        t(lang, 'wordLevel', { count: Number(analysis.wordCount), level: String(analysis.estimatedLevel) });
      vocabulary.append(level);
    }
    vocabulary.append(reader.study(translated));
    const positions: number[] = [];
    let active = 0;
    const tabs = cardTabs(
      vi ? 'Nội dung thẻ dịch' : 'Passage',
      [
        { label: vi ? 'Bản dịch' : 'Translation', panel: translation },
        { label: vi ? 'Từ vựng' : 'Vocabulary', panel: vocabulary },
        { label: vi ? 'Ngữ pháp' : 'Grammar', panel: grammar },
      ],
      (index) => {
        positions[active] = source.scrollTop;
        active = index;
        source.scrollTop = positions[index] ?? 0;
        source.classList.toggle('show-terms', index === 1);
      },
    );
    content.replaceChildren(source, tabs, translation, vocabulary, grammar);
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
