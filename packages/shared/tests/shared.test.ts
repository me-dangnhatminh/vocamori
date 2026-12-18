import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const sharedRoot = path.resolve(__dirname, '..');

function loadShared(subpath = 'src/index.ts') {
  const entry = path.join(sharedRoot, subpath);
  const bundled = buildSync({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
  }).outputFiles[0].text;
  const mod = createModuleShim();
  new Function('exports', 'require', 'module', '__filename', '__dirname', bundled)(
    mod.exports,
    require,
    mod,
    entry,
    path.dirname(entry),
  );
  return mod.exports;
}

const shared = loadShared('src/index.ts');

test('pagination cursors preserve database precision and require a valid PostgreSQL timestamp', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const savedAtIso = '2024-02-29T12:00:00.123456+05:30';
  assert.deepEqual(shared.parsePaginationCursor(shared.formatPaginationCursor(savedAtIso, id)), { savedAtIso, id });

  for (const date of ['2026-02-30T12:00:00.123456Z', '2026-02-28T12:00:00+16:00', '0000-01-01T00:00:00Z']) {
    assert.equal(shared.parsePaginationCursor(shared.formatPaginationCursor(date, id)), null, date);
  }
});

test('save destinations include the default and match existing Deck casing and normalization', () => {
  const decks = shared.libraryDecks(['MY WORDS', 'Café', 'Empty deck'], []);
  assert.deepEqual(decks, ['My words', 'Café', 'Empty deck']);
  assert.equal(shared.resolveSaveDeck(decks, ' CAFE\u0301 '), 'Café');
  assert.equal(shared.resolveSaveDeck(decks, 'removed Deck'), 'My words');
});

test('lookup parsing shares phonetic normalization and accent selection', () => {
  const entry = shared.parseDictionaryEntry(
    {
      word: 'colour',
      phonetic: '/kʌlə/',
      phonetics: [
        { text: '/kʌlər/', audio: 'colour-us.mp3' },
        { text: '/kʌlə/', audio: 'colour-uk.mp3' },
      ],
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'A hue.' }] }],
    },
    (audio) => `https://dictionary.test/${audio}`,
  );
  assert.equal(entry.lemma, 'colour');
  assert.deepEqual(entry.definitions, [{ partOfSpeech: 'noun', definition: 'A hue.', example: '' }]);
  assert.equal(shared.selectPronunciation(entry.pronunciations, 'UK').audio, 'https://dictionary.test/colour-uk.mp3');
  assert.equal(shared.formatPhonetic(entry.phonetic), '/kʌlə/');
});

test('recall preference patches validate each deck and permit explicit deletion', () => {
  const value = {
    order: 'priority',
    scope: 'dueNew',
    mode: 'flashcard',
    modes: ['flashcard', 'recall'],
    limit: 10,
    direction: 'envi',
  };
  assert.deepEqual(shared.sanitizePreferenceSettings({ recallSettings: { 'My words': value, Removed: null } }), {
    recallSettings: { 'My words': value, Removed: null },
  });
  assert.equal(shared.sanitizePreferenceSettings({ recallSettings: { 'My words': { ...value, limit: 501 } } }), null);
  assert.equal(
    shared.sanitizePreferenceSettings({ recallSettings: { 'My words': { ...value, modes: ['recall'] } } }),
    null,
  );
  assert.equal(
    shared.sanitizePreferenceSettings({ recallSettings: { 'My words': { ...value, unexpected: true } } }),
    null,
  );
  const special = shared.sanitizePreferenceSettings({
    recallSettings: JSON.parse('{"__proto__":null,"constructor":null,"prototype":null}'),
  });
  assert.deepEqual(Object.keys(special.recallSettings).sort(), ['__proto__', 'constructor', 'prototype'].sort());
  assert.equal(Object.getPrototypeOf(special.recallSettings), Object.prototype);
  assert.equal(special.recallSettings.__proto__, null);
});

test('1. Architecture & Subpath Exports: zero external dependencies, zero circular imports, all subpaths loadable', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(sharedRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.name, '@vocamori/shared');
  assert.equal(pkg.sideEffects, false);
  assert.equal(pkg.dependencies, undefined, 'Should have zero runtime dependencies');

  const subpaths = [
    'src/index.ts',
    'src/types/index.ts',
    'src/constants/index.ts',
    'src/utils/index.ts',
    'src/vocabulary/index.ts',
    'src/linguistics/index.ts',
    'src/practice/index.ts',
    'src/srs/index.ts',
    'src/preferences/index.ts',
  ];

  for (const sub of subpaths) {
    const full = path.join(sharedRoot, sub);
    assert.ok(fs.existsSync(full), `Missing module ${sub}`);
    const content = fs.readFileSync(full, 'utf8');
    assert.doesNotMatch(
      content,
      /\b(?:chrome|window|document|localStorage|React)\b/,
      `Platform global leaked in ${sub}`,
    );
    const loaded = loadShared(sub);
    assert.equal(typeof loaded, 'object');
  }
});

test('2. Constants & Speech Locales: language catalog, translation engine normalization, UK/US accent resolution', () => {
  assert.equal(shared.DEFAULT_DECK_NAME, 'My words');
  assert.equal(shared.SUPPORTED_LANGUAGES.length, 11);
  assert.equal(shared.isSupportedLanguageCode('vi'), true);
  assert.equal(shared.isSupportedLanguageCode('JA'), true);
  assert.equal(shared.isSupportedLanguageCode('xx'), false);
  assert.deepEqual(
    shared.SELECTABLE_LANGUAGES.map(({ code }) => code),
    ['vi', 'en'],
  );
  assert.equal(shared.isSelectableLanguageCode('ja'), false);
  assert.deepEqual(
    shared.getLanguageOptions('fr').map(({ code }) => code),
    ['fr', 'vi', 'en'],
  );
  assert.deepEqual(
    shared.getLanguageOptions('en').map(({ code }) => code),
    ['vi', 'en'],
  );
  assert.deepEqual(
    shared.getLanguageOptions('xx').map(({ code }) => code),
    ['vi', 'en'],
  );

  for (const lang of shared.SUPPORTED_LANGUAGES) {
    assert.match(shared.resolveSpeechLocale(lang.code), new RegExp(`^${lang.code}-`, 'i'));
  }
  assert.equal(shared.resolveSpeechLocale('en', 'UK'), 'en-GB');
  assert.equal(shared.resolveSpeechLocale('en', 'US'), 'en-US');
  assert.equal(shared.resolveSpeechLocale(undefined), 'en-US');

  assert.equal(shared.normalizeTranslationEngine('SILICONFLOW'), 'siliconflow');
  assert.equal(shared.normalizeTranslationEngine('Microsoft'), 'microsoft');
  assert.equal(shared.normalizeTranslationEngine('invalid-engine'), 'google');
});

test('3. Utilities: isRecord, errorMessage, escapeRegExp, normalizeText', () => {
  assert.equal(shared.isRecord({ a: 1 }), true);
  assert.equal(shared.isRecord(null), false);
  assert.equal(shared.isRecord([1, 2]), false);
  assert.equal(shared.isRecord('str'), false);

  assert.equal(shared.errorMessage(new Error('Boom')), 'Boom');
  assert.equal(shared.errorMessage({ message: 'From object' }), 'From object');
  assert.equal(shared.errorMessage(null, 'Fallback'), 'Fallback');

  assert.equal(shared.escapeRegExp('C++ (v1.0)?'), 'C\\+\\+ \\(v1\\.0\\)\\?');
  assert.equal(shared.normalizeText('  E\u0301cole  '), 'École');
});

test('4. Vocabulary & Decks: wordKey, deckOf, libraryDecks, and legacy book/desk migrations', () => {
  assert.equal(shared.wordKey('E\u0301cole'), shared.wordKey('école'));
  assert.equal(shared.deckOf({ deck: '' }), 'My words');
  assert.equal(shared.deckOf({ deck: '  TOEIC  ' }), 'TOEIC');
  assert.equal(shared.deckOf(null), 'My words');

  const decks = shared.libraryDecks(
    ['My words', 'Travel', 'travel'],
    [{ deck: 'Academic' }, { deck: 'Travel' }, { deck: '' }],
  );
  assert.deepEqual(decks, ['My words', 'Travel', 'Academic']);

  assert.deepEqual(shared.normalizeLegacyDeckSettings({ vocabularyBooks: ['A'], activeDesk: 'B' }), {
    vocabularyDecks: ['A'],
    activeDeck: 'B',
  });

  const migratedWords = shared.migrateLegacyWords([
    { word: 'one', book: 'Book 1' },
    { word: 'two', desk: 'Desk 2' },
    { word: 'three', deck: 'Deck 3', book: 'Ignored' },
  ]);
  assert.deepEqual(migratedWords, [
    { word: 'one', deck: 'Book 1' },
    { word: 'two', deck: 'Desk 2' },
    { word: 'three', deck: 'Deck 3' },
  ]);
});

test('5. Linguistics & CJK Support: lemmatization, page term matching, CJK caption segmentation, and text analysis', () => {
  assert.deepEqual(shared.deriveLemmaCandidates('running'), ['running', 'runn', 'runne', 'run']);
  assert.equal(shared.lemmatizeEnglishWord('running'), 'run');
  assert.equal(shared.lemmatizeEnglishWord('studies'), 'study');
  assert.equal(shared.lemmatizeEnglishWord('wolves'), 'wolf');

  // Page terms (Latin + Symbols + CJK)
  assert.deepEqual(shared.wordsOnPage(['minute', 'minutes', 'C++', '猫'], 'The minutes, C++ and 猫 appear here.'), [
    'minutes',
    'C++',
    '猫',
  ]);
  assert.deepEqual(shared.wordsOnPage(['日本語', '勉強', '本'], '私は日本語を勉強しています'), ['日本語', '勉強']);
  assert.deepEqual(shared.wordsOnPage(['花', 'book', '本', '花'], '本。 Book. 花。'), ['花', 'book', '本', '花']);
  assert.deepEqual(shared.wordsOnPage(['book', '本'], 'A book about reading.'), ['book']);
  assert.deepEqual(shared.wordsOnPage(['C++', 'e-mail'], 'XC++ or C++builder; ée-mail or e-mail42.'), []);
  assert.deepEqual(shared.wordsOnPage(['C++', 'e-mail'], 'I use C++ and e-mail.'), ['C++', 'e-mail']);

  // Caption segmentation (Latin vs CJK)
  const enSegments = shared.segmentCaptionTokens('Hello, world!', 'en');
  assert.deepEqual(
    enSegments.filter((t) => t.isWord).map((t) => t.text),
    ['Hello', 'world'],
  );

  const jaSegments = shared.segmentCaptionTokens('私は日本語を勉強しています。', 'ja');
  const jaWords = jaSegments.filter((t) => t.isWord).map((t) => t.text);
  assert.ok(jaWords.length >= 4, 'Should segment Japanese sentence into multiple word tokens');
  assert.ok(jaWords.includes('日本語') || jaWords.includes('勉強'));

  // Text analysis
  const analysis = shared.analyzeSourceText('Although we have studied hard, there is still more to learn.');
  assert.ok(analysis.wordCount >= 10);
  assert.ok(analysis.grammarPatterns.some((p) => p.pattern.includes('Contrastive')));
  assert.ok(analysis.grammarPatterns.some((p) => p.pattern.includes('Perfect')));
});

test('6. Practice & Masking: Shadowing, Dictation, and Active Recall masking for both Latin and CJK', () => {
  // Latin whole-word boundary check
  assert.equal(shared.maskWordInContext('learn', 'We learn, then relearn.'), 'We _____, then relearn.');
  assert.equal(shared.maskWordInContext('learn', 'We relearn daily.'), null);

  // CJK word masking inside unspaced sentence (fixes ISS-303!)
  assert.equal(shared.maskWordInContext('勉強', '私は日本語を勉強しています。'), '私は日本語を_____しています。');
  assert.equal(shared.maskWordInContext('日本語', '私は日本語を勉強しています。'), '私は_____を勉強しています。');

  // Dictation prompt masking
  assert.equal(shared.maskDictationPrompt('Hello, world!', false), '•••••, •••••!');
  assert.equal(shared.maskDictationPrompt('Hello, world!', true), 'H••••, •••••!');

  // Dictation & Shadowing scoring
  const exact = shared.evaluateDictationAttempt('Listen carefully.', 'listen carefully');
  assert.equal(exact.isExactMatch, true);
  assert.equal(exact.accuracyScore, 100);

  const insertion = shared.evaluateDictationAttempt('I like apples', 'I really like apples');
  assert.equal(insertion.isExactMatch, false);
  assert.equal(insertion.correctCount, 3);

  const shadowing = shared.evaluateShadowingAttempt('The quick brown fox', 'The quick brown');
  assert.ok(shadowing.accuracyScore < 100);
  assert.deepEqual(shadowing.wordsToPractice, ['fox']);
});

test('dictionary lookup candidates prefer known base forms without changing stored lemmatization', () => {
  const making = shared.deriveLemmaCandidates('making');
  assert.ok(making.indexOf('make') > -1 && making.indexOf('make') < making.indexOf('mak'));
  assert.ok(shared.deriveLemmaCandidates('went').includes('go'));
  assert.equal(shared.lemmatizeEnglishWord('making'), 'mak');
  assert.equal(
    shared.analyzeSourceText('A bottle sits on the table.').keyTerms.find((term) => term.word === 'bottle').role,
    'Core term',
  );
});

test('CJK practice scores individual words and handles missing segmenter', () => {
  for (const [expected, attempt] of [
    ['私は日本語を勉強しています。', '私は日本語を勉強しています'],
    ['我喜欢学习中文。', '我喜欢学习中文'],
  ]) {
    const exact = shared.evaluateDictationAttempt(expected, attempt);
    assert.equal(exact.accuracyScore, 100);
    assert.ok(exact.totalCount > 1);
    assert.equal(shared.evaluateShadowingAttempt(expected, attempt).accuracyScore, 100);
    assert.ok(shared.evaluateShadowingAttempt(expected, '').accuracyScore < 100);
  }

  const segmenter = Intl.Segmenter;
  try {
    Object.defineProperty(Intl, 'Segmenter', { value: undefined });
    const result = shared.evaluateDictationAttempt('我喜欢中文', '我喜欢英文');
    assert.ok(result.totalCount > 1);
    assert.ok(result.accuracyScore > 0 && result.accuracyScore < 100);
    assert.equal(shared.evaluateDictationAttempt('我喜欢中文', '我喜欢中文').accuracyScore, 100);
  } finally {
    Object.defineProperty(Intl, 'Segmenter', { value: segmenter });
  }
});

test('active recall masks every matching whole word and CJK occurrence', () => {
  assert.equal(
    shared.maskWordInContext('application', 'Application, application; applications and application!'),
    '_____, _____; applications and _____!',
  );
  assert.equal(shared.maskWordInContext('勉強', '勉強して、また勉強します。'), '_____して、また_____します。');
  assert.equal(shared.maskWordInContext('école', 'Une E\u0301COLE, une école.', '[?]'), 'Une [?], une [?].');
});

test('default deck keeps its canonical name when legacy casing varies', () => {
  assert.deepEqual(shared.libraryDecks(['my words', 'Travel'], [{ deck: 'MY WORDS' }]), ['My words', 'Travel']);
  assert.equal(shared.deckOf({ deck: ' my WORDS ' }), 'My words');
});

test('first vocabulary review matches the SQL fixture for all four grades', () => {
  const cases: [string, string, number, number, number, number][] = [
    ['again', 'learning', 0, 2.3, 0, 1],
    ['hard', 'review', 1, 2.35, 1, 0],
    ['good', 'review', 1, 2.5, 1, 0],
    ['easy', 'review', 4, 2.65, 1, 0],
  ];
  for (const [grade, stage, intervalDays, easeFactor, reps, lapses] of cases) {
    const result = shared.computeSm2Review(undefined, grade, 1_700_000_000_000);
    assert.deepEqual(
      [result.stage, result.intervalDays, result.easeFactor, result.reps, result.lapses],
      [stage, intervalDays, easeFactor, reps, lapses],
      grade,
    );
  }
});

test('7. SRS & Recall Queue: SM-2 grade progression, due checks, CJK recall eligibility, and queue ordering', () => {
  const now = 1_700_000_000_000;

  // SM-2 progression
  const firstGood = shared.computeSm2Review(undefined, 'good', now);
  assert.equal(firstGood.stage, 'review');
  assert.equal(firstGood.intervalDays, 1);
  assert.equal(firstGood.reps, 1);

  const secondGood = shared.computeSm2Review(firstGood, 'good', now + 86400000);
  assert.equal(secondGood.intervalDays, 3);
  assert.equal(secondGood.reps, 2);

  const lapse = shared.computeSm2Review(secondGood, 'again', now + 2 * 86400000);
  assert.equal(lapse.stage, 'learning');
  assert.equal(lapse.intervalDays, 0);
  assert.equal(lapse.lapses, 1);

  const easyMastered = shared.computeSm2Review(
    { stage: 'review', intervalDays: 8, easeFactor: 2.5, reps: 3, lapses: 0, dueAt: now, lastReviewedAt: now },
    'easy',
    now,
  );
  assert.equal(easyMastered.stage, 'mastered');
  assert.ok(easyMastered.intervalDays >= 10);

  // Recall Queue with CJK word included in "recall" mode
  const words = [
    {
      id: 'cjk-due',
      word: '勉強',
      context: '毎日日本語を勉強します。',
      savedAt: 1,
      deck: 'My words',
      url: '',
      srs: { stage: 'review', dueAt: now - 1000 },
    },
    {
      id: 'en-learning',
      word: 'listen',
      context: 'Please listen.',
      savedAt: 1,
      deck: 'My words',
      url: '',
      srs: { stage: 'learning', dueAt: now - 500 },
    },
    {
      id: 'en-new',
      word: 'learn',
      context: 'We learn daily.',
      savedAt: 1,
      deck: 'My words',
      url: '',
      srs: { stage: 'new', dueAt: now },
    },
  ];

  const recallItems = shared.recallQueue(
    words,
    { ...shared.DEFAULT_RECALL_SETTINGS, mode: 'recall', scope: 'dueNew' },
    now,
  );
  assert.deepEqual(
    recallItems.map((w) => w.id),
    ['cjk-due', 'en-learning', 'en-new'],
  );
});

test('SRS parity with SQL for Easy, decimal rounding and ease cap', () => {
  const base = { stage: 'review', intervalDays: 1, easeFactor: 2.5, reps: 1, lapses: 0 };
  const now = 1000000;
  const easy = shared.computeSm2Review(base, 'easy', now);
  assert.equal(easy.intervalDays, 7);
  assert.equal(easy.dueAt, now + 7 * 86400000);
  assert.equal(
    shared.computeSm2Review({ ...base, intervalDays: 25, easeFactor: 2.3, reps: 2 }, 'good', now).intervalDays,
    58,
  );
  assert.equal(
    shared.computeSm2Review({ ...base, intervalDays: 175, easeFactor: 8.2 }, 'easy', now).intervalDays,
    1866,
  );
  assert.equal(shared.computeSm2Review({ ...base, easeFactor: 9.99 }, 'easy', now).easeFactor, 9.99);
  assert.equal(shared.computeSm2Review(base, 'again', now).dueAt, now + 600000);
});

test('priority queues order due dates within each rank while preserving rank precedence', () => {
  const now = 10_000;
  const word = (id, stage, dueAt) => ({
    id,
    word: id,
    context: '',
    deck: 'A',
    url: '',
    savedAt: 0,
    srs: { stage, dueAt },
  });
  const words = [
    word('review-recent', 'review', 9000),
    word('learning-old', 'learning', 100),
    word('new', 'new', 0),
    word('review-old', 'review', 500),
    word('learning-recent', 'learning', 8000),
  ];
  assert.deepEqual(
    shared.recallQueue(words, { ...shared.DEFAULT_RECALL_SETTINGS, limit: 'all' }, now).map((item) => item.id),
    ['review-old', 'review-recent', 'learning-old', 'learning-recent', 'new'],
  );
});

test('recall settings accept custom lengths and assign eligible modes per word', () => {
  assert.equal(shared.parseRecallSettings({ limit: '50', mode: 'recall' }).limit, 50);
  for (const limit of [0, 501, 1.5, 'NaN']) assert.equal(shared.parseRecallSettings({ limit }).limit, 10);
  const settings = shared.parseRecallSettings({
    mode: 'recall',
    modes: ['recall', 'dictation', 'recall', 'invalid'],
    limit: 50,
    scope: 'all',
    order: 'sequential',
  });
  assert.deepEqual(settings.modes, ['recall', 'dictation']);
  const words = [
    { id: '1', word: 'learn', context: 'learn now', savedAt: 0, deck: 'My words', url: '' },
    { id: '2', word: 'read', context: 'no match', savedAt: 0, deck: 'My words', url: '' },
    { id: '3', word: 'write', context: 'write now', savedAt: 0, deck: 'My words', url: '' },
  ];
  const queue = shared.recallQueue(words, settings);
  assert.deepEqual(
    queue.map((word) => word.id),
    ['1', '2', '3'],
  );
  assert.deepEqual(shared.assignSessionModes(queue, words, settings), ['recall', 'dictation', 'recall']);
  assert.deepEqual(
    shared.recallQueue(words, { ...settings, modes: ['recall'] }).map((word) => word.id),
    ['1', '3'],
  );
  assert.deepEqual(shared.parseRecallSettings({ modes: [] }).modes, ['flashcard']);
});

test('quiz eligibility requires a different saved word in the same deck and target language', () => {
  const base = { context: '', savedAt: 0, deck: 'A', url: '', targetLanguage: 'vi' };
  const words = [
    { ...base, id: '1', word: 'lead' },
    { ...base, id: '2', word: 'LEAD' },
    { ...base, id: '3', deck: 'B', word: 'follow' },
    { ...base, id: '4', targetLanguage: 'en', word: 'follow' },
  ];
  const quiz = { ...shared.DEFAULT_RECALL_SETTINGS, scope: 'all', mode: 'quiz' };
  assert.deepEqual(shared.recallQueue(words, quiz), []);
  const mixed = { ...quiz, modes: ['flashcard', 'quiz'] };
  const queue = shared.recallQueue(words, mixed);
  assert.deepEqual(shared.assignSessionModes(queue, words, mixed), [
    'flashcard',
    'flashcard',
    'flashcard',
    'flashcard',
  ]);
  const withDistractor = [...words, { ...base, id: '5', word: 'follow' }];
  assert.deepEqual(
    shared.recallQueue(withDistractor, quiz).map((word) => word.id),
    ['1', '2', '5'],
  );
});

test('8. Preferences Validation, Highlight Style & Site Rules', () => {
  assert.equal(shared.resolveUiLanguage(undefined, 'vi-VN'), 'vi');
  assert.equal(shared.resolveUiLanguage(undefined, 'fr-FR'), 'en');
  assert.equal(shared.resolveUiLanguage('en', 'vi-VN'), 'en');
  assert.equal(shared.t('vi', 'reviewAllDue', { count: 3 }), 'Ôn tất cả từ đến hạn (3)');
  assert.equal(shared.t('en', 'reviewHistoryLoading'), 'Loading review history…');
  assert.equal(shared.t('vi', 'reviewHistoryError'), 'Không thể tải lịch sử ôn tập.');
  assert.equal(shared.t('vi', 'reviewHistoryEmpty'), 'Chưa có lượt ôn trong bộ từ này.');
  assert.equal(shared.t('en', 'chooseReviewDeck'), 'Choose a deck to view review activity.');
  for (const [english, vietnamese] of [
    ['Word', 'Từ'],
    ['Words', 'Các từ'],
    ['Sentence', 'Câu'],
    ['Sentences', 'Các câu'],
    ['Cue', 'Câu phụ đề'],
  ]) {
    assert.equal(shared.translateFixedUi(english, 'vi'), vietnamese);
    assert.equal(shared.translateFixedUi(vietnamese, 'en'), english);
  }
  assert.equal(shared.translateFixedUi('Song ngữ (2 dòng)', 'en'), 'Bilingual (2 lines)');
  assert.equal(shared.translateFixedUi('user-written content', 'vi'), 'user-written content');
  assert.deepEqual(shared.sanitizePreferenceSettings({ uiLanguage: 'vi' }), { uiLanguage: 'vi' });
  assert.equal(shared.sanitizePreferenceSettings({ uiLanguage: 'fr' }), null);
  assert.equal(shared.normalizeHighlightStyle('underline'), 'underline');
  assert.equal(shared.normalizeHighlightStyle('invalid'), 'text-color');
  assert.equal(shared.normalizeHighlightColor('#12abef'), '#12abef');
  assert.equal(shared.normalizeHighlightColor('not-a-hex'), shared.DEFAULT_HIGHLIGHT_COLOR);

  assert.equal(shared.normalizeDomain('https://Sub.Example.com/path'), 'sub.example.com');
  assert.equal(shared.siteAllowed('sub.example.com', 'blacklist', { blacklist: ['example.com'] }), false);
  assert.equal(shared.siteAllowed('sub.example.com', 'whitelist', { whitelist: ['example.com'] }), true);

  const validPrefs = shared.sanitizePreferenceSettings({
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    subtitleMode: 'bilingual',
    subtitleSpeed: 1.25,
    subtitleFontSize: 'lg',
    vocabularyBooks: ['Legacy Deck'],
    unknownField: 'ignored',
  });
  assert.deepEqual(validPrefs, {
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    subtitleMode: 'bilingual',
    subtitleSpeed: 1.25,
    subtitleFontSize: 'lg',
    vocabularyDecks: ['Legacy Deck'],
  });

  assert.equal(shared.sanitizePreferenceSettings({ subtitleSpeed: 99 }), null);
  assert.equal(shared.sanitizePreferenceSettings({ subtitleMode: 'invalid' }), null);
  for (const key of [
    'enabled',
    'autoTranslateSelection',
    'instantWordSelection',
    'savedWordHoverTranslation',
    'newWordsEnabled',
    'autoPauseSubtitle',
    'bilingualParagraphMode',
  ]) {
    assert.deepEqual(shared.sanitizePreferenceSettings({ [key]: false }), { [key]: false });
    assert.equal(shared.sanitizePreferenceSettings({ [key]: 'yes', targetLanguage: 'vi' }), null);
  }
  assert.equal(shared.sanitizePreferenceSettings({ translationEngine: true }), null);
  assert.equal(shared.sanitizePreferenceSettings('not-an-object'), null);
});

test('preference reads retain valid legacy fields and use shared defaults for invalid values', () => {
  const stored = {
    activeDesk: '  Travel  ',
    vocabularyBooks: ['Travel'],
    translationEngine: ' GOOGLE ',
    captionEngine: 'legacy-provider',
    pronunciationAccent: 'UK',
    targetLanguage: ' JA ',
    subtitleMode: 'multilingual',
    subtitleSpeed: 7,
    uiLanguage: 'vi',
  };
  const resolved = shared.resolvePreferences(stored);
  assert.equal(resolved.activeDeck, 'Travel');
  assert.deepEqual(resolved.vocabularyDecks, ['Travel']);
  assert.equal(resolved.translationEngine, 'google');
  assert.equal(resolved.captionEngine, shared.DEFAULT_PREFERENCES.captionEngine);
  assert.equal(resolved.pronunciationAccent, 'UK');
  assert.equal(resolved.targetLanguage, 'ja');
  assert.equal(resolved.subtitleMode, 'multilingual');
  assert.equal(resolved.subtitleSpeed, shared.DEFAULT_PREFERENCES.subtitleSpeed);
  assert.equal(resolved.uiLanguage, 'vi');
  assert.equal(shared.sanitizePreferenceSettings(stored), null);
  assert.equal(shared.resolvePreferences({ activeDeck: ' my WORDS ', activeDesk: 'Travel' }).activeDeck, 'My words');
});

test('a configured translation model is used only for SiliconFlow', () => {
  assert.equal(shared.translationModel('siliconflow', '  model/name  ').model, 'model/name');
  assert.equal(shared.translationModel('siliconflow', ' ').model, undefined);
  assert.equal(shared.translationModel('google', 'model/name').model, undefined);
});

test('UUID v4 works without randomUUID and uses proper version and variant bits', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: (bytes) => {
          bytes.fill(255);
          return bytes;
        },
      },
    });
    assert.equal(shared.createUuidV4(), 'ffffffff-ffff-4fff-bfff-ffffffffffff');
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
    assert.match(shared.createUuidV4(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    else delete globalThis.crypto;
  }
});

test('Undo uses the staged deadline across reload and rejects cancellation at expiry', () => {
  const operation = JSON.parse(JSON.stringify({ id: 'delete-1', deadline: shared.undoDeadline(1000) }));
  assert.equal(shared.undoSecondsRemaining(operation, 1000), 5);
  assert.equal(shared.undoSecondsRemaining(operation, 5999), 1);
  assert.equal(shared.canUndo(operation, 5999), true);
  assert.equal(shared.canUndo(operation, 6000), false);
  assert.equal(shared.undoSecondsRemaining(operation, 6500), 0);
});

test('web reading separates words, short vocabulary phrases and clauses within the save limit', () => {
  assert.equal(shared.selectedWordToken(' “don’t!” '), 'don’t');
  assert.equal(shared.selectedWordToken('bờ sông'), null);
  assert.equal(shared.selectedWordToken('C++'), null);
  assert.equal(shared.selectedWordToken('bank2'), null);
  for (const word of ['“bank”', 'well-known', 'don’t', 'thành']) {
    assert.equal(shared.classifySelection(word), 'word', word);
  }
  for (const phrase of ['take care of', 'as far as I know', 'a subtle difference', 'put off', 'well-known writer']) {
    assert.equal(shared.classifySelection(phrase), 'phrase', phrase);
  }
  assert.equal(shared.classifySelection('đưa ra quyết định', 'vi'), 'phrase');
  for (const text of [
    'I love you',
    'I am tired',
    'She’s home',
    'How are you',
    'Time is money',
    'Birds fly.',
    'We, too',
  ]) {
    assert.equal(shared.classifySelection(text), 'sentence', text);
  }
  assert.equal(shared.classifySelection('Tôi đang học', 'vi'), 'sentence');
  assert.equal(shared.classifySelection('a '.repeat(6) + 'test'), 'sentence');
  assert.equal(shared.classifySelection('x'.repeat(98) + ' y'), 'phrase');
  assert.equal(shared.classifySelection('x'.repeat(99) + ' y'), 'sentence');
  assert.equal(shared.classifySelection('x'.repeat(101)), 'sentence');
});

test('curated reading examples match inflections, retain the selected surface and respect both languages', () => {
  const context = 'I gave up, then she figured out how to put off the meeting. Never give up!';
  assert.deepEqual(shared.phrasesInContext(context), ['gave up', 'figured out', 'put off']);
  const guide = shared.phraseGuide('GAVE  UP', 'vi');
  assert.equal(guide.lemma, 'give up');
  assert.equal(guide.label, 'Cụm động từ');
  assert.match(guide.meaning, /từ bỏ/);
  assert.match(guide.example, /gave up/);
  assert.match(guide.exampleTranslation, /bỏ/);
  assert.equal(shared.phraseGuide('bờ sông'.normalize('NFD'), 'en', 'vi').meaning, 'river bank');
  assert.equal(shared.phraseGuide('put off', 'vi', 'vi'), undefined);
  assert.equal(shared.phraseGuide('unknown expression'), undefined);
  assert.deepEqual(shared.phrasesInContext('output off, give, up and put offside'), []);
  assert.equal(shared.contextualPhrase('bank', 'On the river bank.'), 'river bank');
  assert.equal(shared.contextualPhrase('bank', 'Check your bank account.'), 'bank account');
  assert.equal(shared.contextualPhrase('bank', 'I left the bank and sat by the river bank.'), undefined);
  assert.equal(shared.contextualPhrase('bờ', 'Trên bờ sông.', 'vi'), 'bờ sông');
});

test('a phrase is one searchable lexical identity and one recall prompt', () => {
  const item = {
    id: '1',
    deck: 'Phrases',
    word: 'gave up',
    lemma: 'give up',
    partOfSpeech: 'phrase',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    context: 'She gave up but I never gave up.',
  };
  assert.equal(shared.vocabularyIdentity(item), shared.vocabularyIdentity({ ...item, word: 'give up' }));
  assert.deepEqual(shared.wordsOnPage(['give up', 'gave up'], item.context), ['gave up']);
  assert.equal(shared.maskWordInContext(item.word, item.context), 'She _____ but I never _____.');
  assert.deepEqual(shared.assignSessionModes([item], [item], { mode: 'flashcard', modes: ['recall', 'flashcard'] }), [
    'recall',
  ]);
});

test('selection boundaries preserve sentences and remove incidental punctuation only for vocabulary', () => {
  assert.equal(shared.readingSurface(' “put off,”  '), 'put off');
  assert.equal(shared.readingSurface(' “Time flies!” '), '“Time flies!”');
  assert.equal(shared.classifySelection('Time flies'), 'sentence');
  for (const full of ['今日はいい天気です。', '今日はいい天気です', '明天见！']) {
    assert.equal(shared.classifySelection(full), 'sentence', full);
    assert.equal(shared.selectedWordToken(full), null);
  }
  assert.equal(shared.classifySelection('東京', 'ja'), 'word');
  assert.equal(shared.readingSurface('thành'.normalize('NFD'), 'vi'), 'thành');
  assert.equal(shared.readingSurface('put off the meeting.'), 'put off the meeting.');
});

test('phrase matches include separated particles and bound the gap to an object', () => {
  assert.equal(shared.phraseGuide('put it off,', 'vi').meaning, 'trì hoãn');
  assert.equal(shared.phraseGuide('looked the word up').lemma, 'look up');
  assert.equal(shared.contextualPhrase('word', 'I looked the word up.'), undefined);
  assert.equal(shared.contextualPhrase('up', 'I looked the word up.'), 'looked the word up');
  assert.equal(shared.phraseGuide('put the dog and ran off'), undefined);
  assert.equal(shared.phraseGuide('look, it up'), undefined);
  assert.deepEqual(shared.phrasesInContext('She put it off and looked the word up.'), [
    'put it off',
    'looked the word up',
  ]);
  assert.equal(shared.phraseGuide('take off', 'vi', 'en', 'Please take off your coat.').meaning, 'cởi, tháo ra');
  assert.equal(shared.phraseGuide('took off', 'vi', 'en', 'The plane took off.').meaning, 'cất cánh');
  assert.equal(shared.phraseGuide('took her coat off', 'vi').meaning, 'cởi, tháo ra');
  assert.deepEqual(shared.readingInsight('decision', 'She made a difficult decision yesterday.').suggestions, [
    'make a decision',
    'a difficult decision',
  ]);
});

test('context evidence ranks a single supported meaning and leaves ambiguous occurrences undecided', () => {
  for (const [word, context, meaning] of [
    ['run', 'I run every morning.', 'chạy bộ'],
    ['runs', 'She runs a company.', 'điều hành'],
    ['running', 'The program is running.', 'hoạt động'],
    ['ran', 'We ran out of money.', 'dùng hết, cạn'],
    ['bank', 'Sit on the river bank.', 'bờ sông'],
    ['bank', 'Open a bank account.', 'ngân hàng'],
    ['interpreter', 'These lines are output from the interpreter.', 'trình thông dịch'],
    ['interpreter', 'Start the Python interpreter.', 'trình thông dịch'],
    ['reluctant', 'She was reluctant to speak.', 'miễn cưỡng, ngần ngại'],
    ['charge', 'Please charge your phone.', 'sạc điện'],
  ]) {
    const result = shared.readingInsight(word, context, 'en', 'vi');
    assert.equal(result.meaning, meaning);
    assert.ok(result.rationale && result.examples[0].translation && result.structures[0].pattern);
    assert.ok(!result.alternatives.includes(meaning));
  }
  for (const sentence of [
    'The bank is near the river bank.',
    'Bank holiday.',
    'He opened a bank account and walked to the bank.',
  ]) {
    assert.equal(shared.readingInsight('bank', sentence).meaning, undefined);
  }
  assert.equal(shared.readingInsight('interpreter', 'An interpreter helped the visitors.').meaning, undefined);
  assert.equal(shared.readingInsight('run', 'I run every morning.', 'vi').partOfSpeech, undefined);
  assert.equal(shared.readingInsight('running', 'The app is running.').lemma, 'run');
  assert.ok(shared.readingInsight('run', 'run').alternatives.includes('manage'));
  assert.deepEqual(shared.readingForms('Running'), ['running', 'run', 'ran', 'runs']);
  assert.deepEqual(shared.readingForms('Running', 'vi'), ['running']);
  assert.ok(shared.readingForms('put it off').includes('put off'));
  assert.deepEqual(shared.readingForms('unknowns'), ['unknowns']);
});

test('reading language hints keep ambiguous words undecided and adapt grammar depth', () => {
  for (const [text, expected] of [
    ['Xin chào', 'vi'],
    ['I run every morning.', 'en'],
    ['こんにちは', 'ja'],
    ['你好', 'zh'],
    ['감사합니다', 'ko'],
    ['bank', undefined],
    ['123', undefined],
  ]) {
    assert.equal(shared.detectReadingLanguage(text), expected);
  }
  const grammar = (level: string) =>
    shared.readingInsight('The engine is running.', '', 'en', 'vi', level).structures[0];
  assert.equal(grammar('A1').pattern, grammar('C2').pattern);
  assert.notEqual(grammar('A1').explanation, grammar('B1').explanation);
  assert.notEqual(grammar('C2').explanation, grammar('B1').explanation);
  assert.equal(shared.readingInsight('Had I known, I would have called.', '', 'en', 'en', 'C2').level, 'C1');
});

test('reading settings validate boolean and CEFR level as one patch', async () => {
  const { sanitizePreferenceSettings, resolvePreferences } = await import('../src/preferences/index.ts');
  const settings = { readingLevel: 'C1', detectReadingSource: true };
  assert.deepEqual(sanitizePreferenceSettings(settings), settings);
  assert.equal(sanitizePreferenceSettings({ ...settings, readingLevel: 'C4' }), null);
  assert.equal(sanitizePreferenceSettings({ ...settings, detectReadingSource: 'yes' }), null);
  assert.equal(resolvePreferences({ readingLevel: 0 }).readingLevel, 'B1');
  assert.equal(resolvePreferences({}).detectReadingSource, false);
});

test('review confirmation needs a complete schedule for the graded word', () => {
  const schedule = shared.computeSm2Review(undefined, 'again', 1760000000000);
  const response = {
    ...schedule,
    wordId: 'first',
    dueAt: new Date(schedule.dueAt).toISOString(),
    lastReviewedAt: new Date(schedule.lastReviewedAt).toISOString(),
  };
  assert.deepEqual(shared.parseReviewSchedule(response, 'first'), schedule);
  assert.equal(shared.parseReviewSchedule(response, 'other'), null);
  for (const invalid of [{ reps: -1 }, { dueAt: '' }, { stage: 'new' }, { easeFactor: 0 }, { intervalDays: null }]) {
    assert.equal(shared.parseReviewSchedule({ ...response, ...invalid }, 'first'), null);
  }
});

test('dictation settings validate atomically and do not accept arbitrary audio levels', () => {
  const patch = {
    youtubeDictationBoxes: true,
    youtubeDictationStrict: true,
    youtubeDictationSound: true,
    youtubeDictationTranslation: false,
    youtubeDictationVolume: 0,
    youtubeGuide: 'word',
  };
  assert.deepEqual(shared.sanitizePreferenceSettings(patch), patch);
  for (const value of [-1, 101, 3.2, '50', true])
    assert.equal(shared.sanitizePreferenceSettings({ ...patch, youtubeDictationVolume: value }), null);
  assert.equal(shared.sanitizePreferenceSettings({ ...patch, youtubeGuide: 'fast' }), null);
  assert.equal(shared.sanitizePreferenceSettings({ ...patch, youtubeDictationBoxes: 1 }), null);
});

test('only known lesson display choices and safe speaking intervals are synced', () => {
  const patch = {
    youtubeGuide: 'off',
    youtubeAnchor: 'center',
    youtubeTheme: 'dark',
    youtubeOverlay: true,
    youtubeSpeakingWait: 8,
  };
  assert.deepEqual(shared.sanitizePreferenceSettings(patch), patch);
  for (const invalid of [
    { youtubeGuide: 'raw' },
    { youtubeAnchor: 2 },
    { youtubeTheme: 'system' },
    { youtubeOverlay: 1 },
    { youtubeSpeakingWait: 20 },
    { youtubeSpeakingWait: '3' },
  ])
    assert.equal(shared.sanitizePreferenceSettings(invalid), null);
});
