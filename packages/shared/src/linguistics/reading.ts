import { classifySelection, contextualPhrase, phraseGuide, phrasesInContext, readingSurface } from './phrases.ts';

export type ReadingLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type ReadingInsight = {
  level?: ReadingLevel;
  partOfSpeech?: string;
  lemma?: string;
  meaning?: string;
  rationale?: string;
  examples: { text: string; translation: string }[];
  synonyms: string[];
  alternatives: string[];
  structures: { pattern: string; explanation: string }[];
  suggestions: string[];
};

const markers = {
  vi: new Set(
    'tôi chúng anh ấy và là với mình không ngày xin chào bạn họ có thì nhưng một cái tiếng việt học ngân hàng đã này cảm ơn'.split(
      ' ',
    ),
  ),
  en: new Set(
    'i the our he she they an and my it we you is are to was be have would will could should has that this these what on of your morning today every for with hello english time flies run runs running ran bank company program out money'.split(
      ' ',
    ),
  ),
};

/** Conservative local hints only. A lone ambiguous Latin word preserves the reader's language. */
export function detectReadingLanguage(text: string): 'en' | 'vi' | 'ja' | 'zh' | 'ko' | undefined {
  const lower = text.normalize('NFC').trim().toLowerCase();
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(lower)) return 'ja';
  if (/\p{Script=Hangul}/u.test(lower)) return 'ko';
  if (/\p{Script=Han}/u.test(lower)) return 'zh';
  if (/[ăđơưạ-ỹ]/u.test(lower)) return 'vi';
  const words = new Set(lower.match(/[\p{L}]+/gu) || []);
  const score = (list: Set<string>) => [...words].filter((w) => list.has(w)).length;
  const vi = score(markers.vi),
    en = score(markers.en);
  if (vi >= 2 && !en) return 'vi';
  if ((en >= 2 || phraseGuide(lower)) && !vi) return 'en';
  return undefined;
}

type Gloss = [en: string, vi: string];
type Sense = {
  // Match only immediately adjacent evidence. Do not let another word elsewhere in the text determine the meaning.
  before?: RegExp;
  after?: RegExp;
  meaning: Gloss;
  reason: Gloss;
  pattern: string;
  example: Gloss;
  synonyms: string[];
  level: ReadingLevel;
};
type Headword = { lemma: string; forms: string[]; pos: string; senses: Sense[] };

const words: Headword[] = [
  {
    lemma: 'run',
    forms: ['runs', 'running', 'ran'],
    pos: 'verb',
    senses: [
      {
        after: /^out of\b/,
        meaning: ['use up a supply', 'dùng hết, cạn'],
        reason: ['“Out of” points to a supply that is gone.', '“Out of” cho biết thứ gì đó đã cạn.'],
        pattern: 'run out of + noun',
        example: ['We ran out of milk.', 'Chúng tôi đã hết sữa.'],
        synonyms: ['use up'],
        level: 'B1',
      },
      {
        after:
          /^(?:(?:a|an|the|my|your|his|her|our|their|this|that) )?(?:(?:small|large|family|own|local) ){0,2}(?:company|business|shop|store|team|restaurant|organization|organisation|school|department|project)\b/,
        meaning: ['manage', 'điều hành'],
        reason: ['A business or team follows the verb.', 'Tân ngữ là một tổ chức hoặc nhóm người.'],
        pattern: 'run + a business / team',
        example: ['She runs a small company.', 'Cô ấy điều hành một công ty nhỏ.'],
        synonyms: ['manage', 'direct'],
        level: 'B1',
      },
      {
        before:
          /\b(?:program|programme|computer|app|application|server|software|machine|engine|system|device) (?:(?:is|was|has been|keeps|started|still|already|now) )*$/,
        meaning: ['operate', 'hoạt động'],
        reason: ['The subject is a device or program.', 'Chủ ngữ là máy móc hoặc chương trình.'],
        pattern: 'a program + runs / is running',
        example: ['The engine is running.', 'Động cơ đang hoạt động.'],
        synonyms: ['operate', 'function'],
        level: 'B1',
      },
      {
        before:
          /\b(?:i|you|she|he|they|we|runners?|athletes?|children|kids|people|dogs?) (?:(?:am|was|were|are|is|usually|often|like to|can|always) )*$/,
        after:
          /^(?:every (?:day|morning|evening)|to school|in the park|for exercise|a marathon|\d+ (?:miles?|kilomet(?:er|re)s?|km)|fast|home)\b/,
        meaning: ['run on foot', 'chạy bộ'],
        reason: [
          'The person and the time or distance suggest exercise.',
          'Người thực hiện và thời gian hoặc quãng đường gợi ý hoạt động chạy.',
        ],
        pattern: 'run + distance / time',
        example: ['I run every morning.', 'Tôi chạy bộ mỗi sáng.'],
        synonyms: ['jog'],
        level: 'A1',
      },
    ],
  },
  {
    lemma: 'interpreter',
    forms: ['interpreters'],
    pos: 'noun',
    senses: [
      {
        before: /\b(?:python|ruby|javascript|command[- ]line|output from the) $/,
        meaning: ['program that executes code', 'trình thông dịch'],
        reason: [
          'The surrounding words describe a program or its output.',
          'Cụm từ liền trước nói về chương trình hoặc kết quả chương trình xuất ra.',
        ],
        pattern: 'the Python interpreter',
        example: ['Start the Python interpreter.', 'Khởi động trình thông dịch Python.'],
        synonyms: [],
        level: 'B2',
      },
    ],
  },
  {
    lemma: 'bank',
    forms: ['banks'],
    pos: 'noun',
    senses: [
      {
        before: /\b(?:river|stream|canal) $/,
        meaning: ['land beside water', 'bờ sông'],
        reason: ['The preceding word names a body of water.', 'Từ đứng trước chỉ dòng nước.'],
        pattern: 'on the river bank',
        example: ['They sat on the river bank.', 'Họ ngồi bên bờ sông.'],
        synonyms: ['riverside'],
        level: 'B1',
      },
      {
        after: /^(?:accounts?|loans?|cards?|managers?|branches?|transfers?)\b/,
        meaning: ['financial institution', 'ngân hàng'],
        reason: [
          'The following noun names a banking service or role.',
          'Danh từ theo sau chỉ dịch vụ hoặc vị trí trong ngân hàng.',
        ],
        pattern: 'bank + account / loan',
        example: ['We opened a bank account.', 'Chúng tôi đã mở tài khoản ngân hàng.'],
        synonyms: ['financial institution'],
        level: 'A2',
      },
    ],
  },
  {
    lemma: 'decision',
    forms: ['decisions'],
    pos: 'noun',
    senses: [
      {
        before:
          /\b(?:make|made|makes|making) (?:(?:a|an|the|my|your|their|his|her|our) )?(?:(?:difficult|tough|hard|big|final|important|informed|quick|wise) )?$/,
        meaning: ['choice', 'quyết định'],
        reason: [
          '“Make” and “decision” form a common word pair.',
          '“Make” kết hợp với “decision” để diễn tả việc đưa ra lựa chọn.',
        ],
        pattern: 'make a decision',
        example: ['I made a decision yesterday.', 'Hôm qua tôi đã đưa ra quyết định.'],
        synonyms: ['choice'],
        level: 'B1',
      },
    ],
  },
  {
    lemma: 'reluctant',
    forms: [],
    pos: 'adjective',
    senses: [
      {
        after: /^to [a-z]+\b/,
        meaning: ['unwilling or hesitant', 'miễn cưỡng, ngần ngại'],
        reason: [
          'The verb after “to” tells you what the person hesitates to do.',
          'Động từ sau “to” cho biết người đó ngần ngại làm gì.',
        ],
        pattern: 'reluctant to + verb',
        example: ['She was reluctant to speak.', 'Cô ấy ngần ngại phát biểu.'],
        synonyms: ['hesitant', 'unwilling'],
        level: 'B2',
      },
    ],
  },
  {
    lemma: 'charge',
    forms: ['charges', 'charged', 'charging'],
    pos: 'verb',
    senses: [
      {
        after: /^(?:(?:a|the|my|his|her|your|their|this) )?(?:phone|battery|laptop|device|tablet)\b/,
        meaning: ['supply power', 'sạc điện'],
        reason: ['The object is a battery-powered device.', 'Tân ngữ chỉ một thiết bị dùng pin.'],
        pattern: 'charge a device',
        example: ['Charge your phone first.', 'Hãy sạc điện thoại trước.'],
        synonyms: ['recharge'],
        level: 'A2',
      },
      {
        after: /^(?:(?:me|you|us|them|her|him) )?(?:[$€£]\d|\d+ (?:dollars?|euros?)|a fee)\b/,
        meaning: ['ask for payment', 'tính phí'],
        reason: ['The amount follows the verb.', 'Sau động từ là số tiền.'],
        pattern: 'charge someone a fee',
        example: ['They charged us a fee.', 'Họ tính phí chúng tôi.'],
        synonyms: ['bill'],
        level: 'B1',
      },
    ],
  },
];
const byForm = new Map<string, Headword>();
for (const word of words) for (const form of [word.lemma, ...word.forms]) byForm.set(form, word);

type Grammar = { match: RegExp; pattern: string; simple: Gloss; standard: Gloss; advanced: Gloss; level: ReadingLevel };
const grammar: Grammar[] = [
  {
    match: /\b(?:am|is|are|was|were) (?:not )?\w+ing\b/,
    pattern: 'be + V-ing',
    level: 'A2',
    simple: ['An action is in progress.', 'Hành động đang diễn ra.'],
    standard: [
      'The form of “be” tells you whether the action is happening now or was happening earlier.',
      'Dạng của “be” cho biết hành động đang diễn ra ở hiện tại hay quá khứ.',
    ],
    advanced: [
      'The progressive highlights an ongoing process and leaves its endpoint open.',
      'Thể tiếp diễn nhấn mạnh quá trình đang xảy ra và để ngỏ thời điểm kết thúc.',
    ],
  },
  {
    match: /\b(?:have|has|had) (?:not )?(?:been|done|gone|seen|run|made|taken|\w+ed)\b/,
    pattern: 'have + past participle',
    level: 'B1',
    simple: ['Look for what happened earlier.', 'Tìm việc đã xảy ra trước đó.'],
    standard: [
      '“Have” or “has” connects an earlier event to now. “Had” connects it to a past moment.',
      '“Have” hoặc “has” nối việc trước đó với hiện tại. “Had” nối với một mốc trong quá khứ.',
    ],
    advanced: [
      'The perfect locates an event before a reference point, which can itself be in the past.',
      'Thể hoàn thành đặt sự việc trước một mốc tham chiếu có thể thuộc về quá khứ.',
    ],
  },
  {
    match: /\b(?:although|though|whereas)\b/,
    pattern: 'although / though / whereas + clause',
    level: 'B2',
    simple: ['The two ideas are different.', 'Hai ý trái ngược nhau.'],
    standard: [
      'Find the contrast between the main idea and the clause introduced by the connector.',
      'Tìm điểm tương phản giữa ý chính và mệnh đề đi sau từ nối.',
    ],
    advanced: [
      '“Although” introduces a concession, while “whereas” juxtaposes two contrasting facts.',
      '“Although” mở đầu mệnh đề nhượng bộ, còn “whereas” đối chiếu hai sự việc tương phản.',
    ],
  },
  {
    match:
      /\b(?:had (?:i|she|he|we|you|they) (?:known|seen|been|\w+ed)|were (?:i|she|he|we|you|they) to [a-z]+)\b.*\b(?:would|could|might)\b/,
    pattern: 'Had + subject + participle / Were + subject + to…',
    level: 'C1',
    simple: ['Imagine a different situation.', 'Hãy hình dung một tình huống khác.'],
    standard: [
      'Here “had” or “were” at the start can replace “if”.',
      '“Had” hoặc “were” ở đầu câu có thể thay cho “if”.',
    ],
    advanced: [
      'Conditional inversion omits “if” and places the auxiliary before the subject.',
      'Đảo ngữ điều kiện lược bỏ “if” và đưa trợ động từ lên trước chủ ngữ.',
    ],
  },
];

/** Learn only from the selected occurrence. With repeated words, keep possible senses unranked. */
function wordInsight(result: ReadingInsight, surface: string, context: string, language: 0 | 1, level: ReadingLevel) {
  const word = byForm.get(surface);
  if (!word) return;
  const matches = [...context.matchAll(/[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu)].filter(
    (match) => match[0] === surface,
  );
  if (matches.length !== 1) return;
  const position = matches[0]!.index!;
  const before = context.slice(0, position),
    after = context.slice(position + surface.length).trimStart();
  const applicable = word.senses.filter(
    (s) => (!s.before || s.before.test(before)) && (!s.after || s.after.test(after)),
  );
  const chosen = applicable.length === 1 ? applicable[0] : undefined;
  result.alternatives = word.senses.filter((s) => s !== chosen).map((s) => s.meaning[language]);
  if (!chosen) return;
  result.partOfSpeech = word.pos;
  result.lemma = word.lemma;
  result.level = chosen.level;
  result.meaning = chosen.meaning[language];
  result.rationale = chosen.reason[language];
  result.synonyms = chosen.synonyms.slice();
  result.structures.push({
    pattern: chosen.pattern,
    explanation: level.startsWith('A') ? result.meaning : result.rationale,
  });
  result.examples.push({ text: chosen.example[0], translation: chosen.example[1] });
  if (word.lemma === 'decision') {
    result.suggestions.push('make a decision');
    const modifier = before.match(/\b(?:a|an) (?:difficult|tough|hard|big|final|important|informed|quick|wise) $/);
    if (modifier && surface === 'decision') result.suggestions.push(modifier[0] + surface);
  }
}

/** Rule-based reading suggestions, separate from the provider's translation and from Deck identity. */
export function readingInsight(
  text: string,
  context: string,
  sourceLanguage = 'en',
  uiLanguage = 'en',
  learnerLevel: ReadingLevel = 'B1',
): ReadingInsight {
  const result: ReadingInsight = { examples: [], synonyms: [], alternatives: [], structures: [], suggestions: [] };
  const surface = readingSurface(text, sourceLanguage);
  const kind = classifySelection(surface, sourceLanguage);
  const language = uiLanguage === 'vi' ? 1 : 0;
  const phrase = kind === 'phrase' ? phraseGuide(surface, uiLanguage, sourceLanguage, context) : undefined;
  if (phrase) {
    result.lemma = phrase.lemma;
    result.partOfSpeech = 'phrase';
    result.meaning = phrase.meaning;
    result.examples.push({ text: phrase.example, translation: phrase.exampleTranslation });
    result.structures.push({ pattern: phrase.pattern, explanation: phrase.meaning });
    if (surface.toLowerCase() !== phrase.lemma.toLowerCase()) {
      result.suggestions.push(phrase.lemma);
    }
    return result;
  }
  if (kind === 'word') {
    if (sourceLanguage === 'en')
      wordInsight(
        result,
        surface.toLowerCase(),
        context.normalize('NFC').toLowerCase().replace(/\s+/gu, ' '),
        language,
        learnerLevel,
      );
    const related = contextualPhrase(surface, context, sourceLanguage);
    if (related) {
      const base = phraseGuide(related, uiLanguage, sourceLanguage)?.lemma;
      if (!base || !result.suggestions.includes(base)) result.suggestions.push(related);
    }
    return result;
  }
  result.suggestions = phrasesInContext(surface, sourceLanguage);
  if (sourceLanguage === 'en') {
    const lower = surface.toLowerCase();
    for (const rule of grammar) {
      if (!rule.match.test(lower)) continue;
      result.level = rule.level;
      const description = learnerLevel.startsWith('A')
        ? rule.simple
        : learnerLevel.startsWith('C')
          ? rule.advanced
          : rule.standard;
      result.structures.push({ pattern: rule.pattern, explanation: description[language] });
    }
  }
  return result;
}
