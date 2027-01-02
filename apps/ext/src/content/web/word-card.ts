import { t, translateFixedUi, type UiLanguage } from '@vocamori/shared';
import { contextParts, wordTabLabels, senseLabel } from '@vocamori/learning-ui/card-model';
import {
  meaningGroup,
  senseFields,
  senseGroups,
  type DictionaryDefinition,
  type DictionarySense,
} from '@vocamori/shared/linguistics';
import { wordIcon, abbreviatePartOfSpeech } from './bubble-helpers';
import { cardTabs } from './card-tabs';
import { sendRuntimeMessageWithCallback as send } from '../../platform/messaging';
import type { Lookup } from './card-tools';

export function wordHeader(word: string, back?: HTMLButtonElement) {
  const header = document.createElement('div');
  header.className = 'hover-header';
  if (back) header.append(back);
  const title = document.createElement('div');
  const label = document.createElement('strong');
  label.className = 'hover-word';
  label.textContent = word;
  title.append(label);
  const actions = document.createElement('div');
  actions.className = 'hover-actions';
  header.append(title, actions);
  return { header, title, actions };
}

function posLabel(part: string, label = abbreviatePartOfSpeech(part)) {
  const pos = document.createElement('span');
  pos.className = 'vm-sense-label';
  pos.dataset.pos = meaningGroup(part);
  pos.textContent = label;
  return pos;
}

interface Meaning {
  translation?: string;
  partOfSpeech?: string;
  lemma?: string;
  senses?: DictionarySense[];
}

export function wordPeek(data: Meaning, vi: boolean, open: () => void) {
  const row = document.createElement('div');
  row.className = 'word-peek';
  const sense = data.senses?.find((s) => s.text === data.translation) ?? data.senses?.[0];
  const part = sense?.group ?? data.partOfSpeech;
  if (part && meaningGroup(part) !== 'web') row.append(posLabel(part, meaningGroup(part) + '.'));
  const text = document.createElement('strong');
  text.textContent = data.translation || sense?.text || (vi ? 'Chưa có nghĩa' : 'No translation');
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'word-detail-button';
  const count = data.senses && senseGroups(data.senses).reduce((total, [, items]) => total + items.length, 0);
  const label = count
    ? vi
      ? 'Xem ' + count + ' nghĩa'
      : 'View ' + count + (count === 1 ? ' meaning' : ' meanings')
    : vi
      ? 'Mở thẻ từ'
      : 'Open word card';
  more.innerHTML = wordIcon('arrow');
  more.prepend(document.createTextNode(label));
  more.addEventListener('click', open);
  row.append(text, more);
  return row;
}

export function renderMeanings(
  panel: HTMLElement,
  word: string,
  data: Meaning,
  language: string,
  choose: (sense: DictionarySense) => void,
) {
  panel.replaceChildren();
  const groups = senseGroups(data.senses ?? []);
  if (!groups.length || (data.senses?.length === 1 && data.senses[0]?.text === data.translation)) {
    const text = document.createElement('strong');
    text.className = 'hover-translation';
    text.lang = language;
    text.textContent = data.translation ?? '';
    panel.append(text);
    return;
  }
  for (const [label, items] of groups) {
    const group = document.createElement('div');
    group.className = 'vm-sense-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    const first = items[0]!;
    const short = senseLabel(word, label, first);
    const list = document.createElement('div');
    list.className = 'vm-sense-list';
    for (const sense of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'vm-sense-chip';
      button.textContent = sense.text;
      button.lang = language;
      button.title = sense.sources.join(', ');
      const fields = senseFields(sense, word);
      button.setAttribute(
        'aria-pressed',
        String(
          fields.translation === data.translation &&
            fields.lemma === data.lemma &&
            fields.partOfSpeech === data.partOfSpeech,
        ),
      );
      button.onclick = () => {
        choose(sense);
        panel.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', 'true');
      };
      list.append(button);
    }
    group.append(posLabel(first.group, short), list);
    panel.append(group);
  }
}

export function wordContext(params: Lookup, vi: boolean) {
  const { text, context } = params;
  const box = document.createElement('div');
  box.className = 'word-context';
  const line = document.createElement('div');
  line.lang = params.sourceLanguage;
  const [before, hit, after] = contextParts(context, text);
  line.append(document.createTextNode(before));
  if (hit) {
    const mark = document.createElement('mark');
    mark.textContent = hit;
    line.append(mark, document.createTextNode(after));
  }
  const translate = document.createElement('button');
  translate.type = 'button';
  translate.className = 'context-translate';
  translate.innerHTML = wordIcon('languages');
  translate.append(document.createTextNode(vi ? 'Dịch câu' : 'Translate sentence'));
  const result = document.createElement('div');
  result.setAttribute('role', 'status');
  translate.addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    translate.disabled = true;
    result.textContent = vi ? 'Đang dịch…' : 'Translating…';
    send({ type: 'translate-selection', ...params, text: context, context: '' }, (response) => {
      if (!box.isConnected) return;
      if (typeof response.translation === 'string' && response.translation) {
        result.lang = params.language;
        result.textContent = response.translation;
        translate.hidden = true;
      } else {
        result.textContent = vi ? 'Không thể dịch câu.' : 'Translation unavailable.';
        translate.disabled = false;
      }
    });
  });
  box.append(line, translate, result);
  return box;
}

export function wordPanels(vi: boolean, showNotes: (panel: HTMLElement) => void) {
  const panels = wordTabLabels(vi).map((label) => ({ label, panel: document.createElement('div') }));
  const tabs = cardTabs(vi ? 'Thẻ từ' : 'Word card', panels, (index, event) => {
    if (index === 2 && event.isTrusted) showNotes(panels[2]!.panel);
  });
  return {
    translation: panels[0]!.panel,
    definitions: panels[1]!.panel,
    elements: [tabs, ...panels.map((p) => p.panel)],
  };
}

export function renderDefinitions(
  definitionsPanel: HTMLElement,
  word: string,
  result: {
    lemma?: string;
    synonyms?: string[];
    definitions?: DictionaryDefinition[];
    dictionarySource?: string;
    dictionaryUnavailable?: boolean;
  },
  lang: UiLanguage,
) {
  const vi = lang === 'vi';
  const definitions = result.definitions ?? [];
  if (result.lemma || result.synonyms?.length) {
    const morphRow = document.createElement('div');
    morphRow.className = 'word-morphology';
    if (result.lemma && result.lemma.toLocaleLowerCase() !== word.toLocaleLowerCase()) {
      const lemmaTag = document.createElement('span');
      lemmaTag.className = 'morph-tag';
      lemmaTag.textContent = t(lang, 'wordRoot', { word: result.lemma });
      morphRow.append(lemmaTag);
    }
    for (const syn of (result.synonyms || []).slice(0, 3)) {
      const synTag = document.createElement('span');
      synTag.className = 'morph-tag';
      synTag.textContent = `≈ ${syn}`;
      morphRow.append(synTag);
    }
    if (morphRow.children.length) definitionsPanel.append(morphRow);
  }

  if (!definitions.length) {
    const empty = document.createElement('p');
    empty.className = 'word-detail-empty';
    empty.textContent = result?.dictionaryUnavailable
      ? vi
        ? 'Tạm thời không kết nối được từ điển.'
        : 'Dictionary temporarily unavailable.'
      : t(lang, 'noDefinitions');
    definitionsPanel.append(empty);
  }
  for (const definition of definitions) {
    const sense = document.createElement('div');
    sense.className = 'hover-sense';
    if (definition.partOfSpeech) sense.append(posLabel(definition.partOfSpeech));
    const meaning = document.createElement('span');
    meaning.textContent = definition.definition;
    meaning.className = 'hover-definition';
    sense.append(meaning);
    definitionsPanel.append(sense);
    if (definition.example) {
      const example = document.createElement('p');
      example.className = 'word-detail-example';
      example.textContent = `“${definition.example}”`;
      definitionsPanel.append(example);
    }
  }
  if (definitions.length) {
    const source = document.createElement('small');
    source.className = 'hover-source';
    source.textContent =
      result?.dictionarySource === 'google'
        ? translateFixedUi('Definitions · Google Translate', lang)
        : translateFixedUi('Definitions · Free Dictionary API', lang);
    definitionsPanel.append(source);
  }
}
