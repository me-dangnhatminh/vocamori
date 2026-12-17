import { CJK_CHAR, wordSegmenter } from './segments.ts';

/** An example of one use, kept separate from the selected text's own translation. */
export type PhraseGuide = {
  lemma: string;
  label: string;
  meaning: string;
  pattern: string;
  example: string;
  exampleTranslation: string;
};

const labels = {
  phrasal: ['Phrasal verb', 'Cụm động từ'],
  collocation: ['Collocation', 'Kết hợp từ'],
  noun: ['Noun phrase', 'Cụm danh từ'],
  expression: ['Expression', 'Cách diễn đạt'],
  idiom: ['Idiom', 'Thành ngữ'],
  verb: ['Verb phrase', 'Cụm động từ'],
} as const;

type Entry = {
  kind: keyof typeof labels;
  lemma: string;
  forms?: string[];
  meaning: [string, string];
  pattern: string;
  example: string;
  exampleTranslation: string;
};

// Only exact expressions and explicitly listed inflections receive a usage note.
// Do not infer a definition, a part of speech or a proficiency level from length.
const english: Entry[] = [
  {
    kind: 'phrasal',
    lemma: 'put off',
    forms: ['puts off', 'putting off'],
    meaning: ['postpone something', 'trì hoãn'],
    pattern: 'put something off · put off doing something',
    example: 'We put off the meeting until Monday.',
    exampleTranslation: 'Chúng tôi hoãn cuộc họp đến thứ Hai.',
  },
  {
    kind: 'phrasal',
    lemma: 'give up',
    forms: ['gives up', 'gave up', 'given up', 'giving up'],
    meaning: ['stop trying or doing something', 'từ bỏ'],
    pattern: 'give up doing something',
    example: 'She gave up drinking coffee at night.',
    exampleTranslation: 'Cô ấy bỏ thói quen uống cà phê vào buổi tối.',
  },
  {
    kind: 'phrasal',
    lemma: 'look up',
    forms: ['looks up', 'looked up', 'looking up'],
    meaning: ['find information in a reference', 'tra cứu'],
    pattern: 'look something up · look it up',
    example: 'I looked up the word in a dictionary.',
    exampleTranslation: 'Tôi tra từ đó trong từ điển.',
  },
  {
    kind: 'phrasal',
    lemma: 'get over',
    forms: ['gets over', 'got over', 'gotten over', 'getting over'],
    meaning: ['recover from something', 'hồi phục sau, vượt qua'],
    pattern: 'get over something',
    example: 'It took me a week to get over the flu.',
    exampleTranslation: 'Tôi mất một tuần mới khỏi cúm.',
  },
  {
    kind: 'phrasal',
    lemma: 'run out of',
    forms: ['runs out of', 'ran out of', 'running out of'],
    meaning: ['use all of something', 'dùng hết, cạn'],
    pattern: 'run out of something',
    example: 'We ran out of time.',
    exampleTranslation: 'Chúng tôi đã hết thời gian.',
  },
  {
    kind: 'phrasal',
    lemma: 'take off',
    forms: ['takes off', 'took off', 'taken off', 'taking off'],
    meaning: ['leave the ground', 'cất cánh'],
    pattern: 'a plane takes off',
    example: 'The plane took off at dawn.',
    exampleTranslation: 'Máy bay cất cánh lúc bình minh.',
  },
  {
    kind: 'phrasal',
    lemma: 'put up with',
    forms: ['puts up with', 'putting up with'],
    meaning: ['tolerate something unpleasant', 'chịu đựng'],
    pattern: 'put up with someone or something',
    example: 'How do you put up with the noise?',
    exampleTranslation: 'Sao bạn chịu được tiếng ồn ấy vậy?',
  },
  {
    kind: 'phrasal',
    lemma: 'figure out',
    forms: ['figures out', 'figured out', 'figuring out'],
    meaning: ['find the answer or understand', 'tìm ra, hiểu ra'],
    pattern: 'figure something out · figure out how to…',
    example: 'I figured out how to fix the tap.',
    exampleTranslation: 'Tôi đã tìm ra cách sửa vòi nước.',
  },
  {
    kind: 'verb',
    lemma: 'take care of',
    forms: ['takes care of', 'took care of', 'taken care of', 'taking care of'],
    meaning: ['look after someone or something', 'chăm sóc, trông nom'],
    pattern: 'take care of someone or something',
    example: 'I take care of my sister after school.',
    exampleTranslation: 'Tôi trông em gái sau giờ học.',
  },
  {
    kind: 'verb',
    lemma: 'take into account',
    forms: ['takes into account', 'took into account', 'taken into account', 'taking into account'],
    meaning: ['consider a factor', 'tính đến, cân nhắc'],
    pattern: 'take something into account',
    example: 'We must take travel time into account.',
    exampleTranslation: 'Chúng ta phải tính cả thời gian di chuyển.',
  },
  {
    kind: 'verb',
    lemma: 'get used to',
    forms: ['gets used to', 'got used to', 'gotten used to', 'getting used to'],
    meaning: ['become familiar with something', 'dần quen với'],
    pattern: 'get used to something · get used to doing something',
    example: 'I got used to waking up early.',
    exampleTranslation: 'Tôi đã quen với việc dậy sớm.',
  },
  {
    kind: 'collocation',
    lemma: 'make a decision',
    forms: ['makes a decision', 'made a decision', 'making a decision'],
    meaning: ['choose what to do', 'đưa ra quyết định'],
    pattern: 'make a decision about something',
    example: 'We made a decision about the trip.',
    exampleTranslation: 'Chúng tôi đã quyết định về chuyến đi.',
  },
  {
    kind: 'expression',
    lemma: 'as soon as possible',
    meaning: ['at the earliest opportunity', 'sớm nhất có thể'],
    pattern: 'do something as soon as possible',
    example: 'Please reply as soon as possible.',
    exampleTranslation: 'Vui lòng trả lời sớm nhất có thể.',
  },
  {
    kind: 'expression',
    lemma: 'as far as I know',
    meaning: ['to the best of my knowledge', 'theo như tôi biết'],
    pattern: 'As far as I know, …',
    example: 'As far as I know, the library is open.',
    exampleTranslation: 'Theo như tôi biết, thư viện đang mở cửa.',
  },
  {
    kind: 'idiom',
    lemma: 'break the ice',
    forms: ['breaks the ice', 'broke the ice', 'broken the ice', 'breaking the ice'],
    meaning: ['help people feel more relaxed together', 'phá tan sự ngượng ngùng'],
    pattern: 'break the ice with something',
    example: 'She broke the ice with a joke.',
    exampleTranslation: 'Cô ấy kể một câu chuyện cười để mọi người bớt ngượng.',
  },
  {
    kind: 'noun',
    lemma: 'river bank',
    forms: ['river banks'],
    meaning: ['the land beside a river', 'bờ sông'],
    pattern: 'on the river bank',
    example: 'We sat on the river bank.',
    exampleTranslation: 'Chúng tôi ngồi trên bờ sông.',
  },
  {
    kind: 'noun',
    lemma: 'bank account',
    forms: ['bank accounts'],
    meaning: ['an account for money held at a bank', 'tài khoản ngân hàng'],
    pattern: 'open a bank account',
    example: 'I opened a bank account yesterday.',
    exampleTranslation: 'Hôm qua tôi mở một tài khoản ngân hàng.',
  },

  {
    kind: 'phrasal',
    lemma: 'look forward to',
    forms: ['looks forward to', 'looked forward to', 'looking forward to'],
    meaning: ['feel pleased about something to come', 'mong chờ'],
    pattern: 'look forward to doing something',
    example: 'I look forward to seeing you.',
    exampleTranslation: 'Tôi mong sớm được gặp bạn.',
  },
  {
    kind: 'phrasal',
    lemma: 'carry out',
    forms: ['carries out', 'carrying out', 'carried out'],
    meaning: ['perform a planned task', 'thực hiện'],
    pattern: 'carry out a task',
    example: 'We carried out a survey.',
    exampleTranslation: 'Chúng tôi đã tiến hành một cuộc khảo sát.',
  },
  {
    kind: 'phrasal',
    lemma: 'call off',
    forms: ['calls off', 'called off', 'calling off'],
    meaning: ['cancel a planned event', 'hủy bỏ'],
    pattern: 'call something off',
    example: 'They called off the concert.',
    exampleTranslation: 'Họ đã hủy buổi hòa nhạc.',
  },
  {
    kind: 'phrasal',
    lemma: 'find out',
    forms: ['finds out', 'finding out', 'found out'],
    meaning: ['discover information', 'tìm hiểu, phát hiện'],
    pattern: 'find out why…',
    example: 'We found out why the train was late.',
    exampleTranslation: 'Chúng tôi đã biết vì sao tàu đến muộn.',
  },
  {
    kind: 'phrasal',
    lemma: 'come up with',
    forms: ['came up with', 'coming up with', 'comes up with'],
    meaning: ['think of a new idea', 'nghĩ ra'],
    pattern: 'come up with a plan',
    example: 'She came up with a better idea.',
    exampleTranslation: 'Cô ấy nghĩ ra một ý hay hơn.',
  },
  {
    kind: 'collocation',
    lemma: 'take part in',
    forms: ['took part in', 'takes part in', 'taken part in', 'taking part in'],
    meaning: ['participate in an activity', 'tham gia'],
    pattern: 'take part in an event',
    example: 'I took part in the race.',
    exampleTranslation: 'Tôi đã tham gia cuộc đua.',
  },
  {
    kind: 'noun',
    lemma: 'a difficult decision',
    meaning: ['a hard choice', 'một quyết định khó khăn'],
    pattern: 'make a difficult decision',
    example: 'Moving abroad was a difficult decision.',
    exampleTranslation: 'Chuyển ra nước ngoài sống là một quyết định khó khăn.',
  },
  {
    kind: 'expression',
    lemma: 'on the other hand',
    meaning: ['introduce a contrasting point', 'mặt khác'],
    pattern: 'On the other hand, …',
    example: 'On the other hand, the rent is low.',
    exampleTranslation: 'Mặt khác, giá thuê nhà lại thấp.',
  },
  {
    kind: 'idiom',
    lemma: 'a piece of cake',
    meaning: ['something very easy', 'việc dễ như chơi'],
    pattern: 'something is a piece of cake',
    example: 'After all that practice, the test was a piece of cake.',
    exampleTranslation: 'Sau bao công luyện tập, bài kiểm tra trở nên dễ như chơi.',
  },
];

const vietnamese: Entry[] = [
  {
    kind: 'noun',
    lemma: 'bờ sông',
    meaning: ['river bank', 'phần đất ven sông'],
    pattern: 'ngồi bên bờ sông',
    example: 'Chúng tôi ngồi bên bờ sông.',
    exampleTranslation: 'We sat on the river bank.',
  },
  {
    kind: 'noun',
    lemma: 'tài khoản ngân hàng',
    meaning: ['bank account', 'tài khoản để giao dịch tại ngân hàng'],
    pattern: 'mở tài khoản ngân hàng',
    example: 'Tôi vừa mở tài khoản ngân hàng.',
    exampleTranslation: 'I just opened a bank account.',
  },
  {
    kind: 'verb',
    lemma: 'đưa ra quyết định',
    meaning: ['make a decision', 'chọn một phương án'],
    pattern: 'đưa ra quyết định về…',
    example: 'Cô ấy đã đưa ra quyết định.',
    exampleTranslation: 'She has made a decision.',
  },
  {
    kind: 'expression',
    lemma: 'theo như tôi biết',
    meaning: ['as far as I know', 'dựa trên những gì tôi biết'],
    pattern: 'Theo như tôi biết, …',
    example: 'Theo như tôi biết, anh ấy vẫn ở đây.',
    exampleTranslation: 'As far as I know, he is still here.',
  },
];

// Only license gaps for expressions which allow an object in this position.
// Requiring a bounded noun phrase avoids joining unrelated clauses and particles.
const objectPhrase =
  /^(?:it|them|me|us|him|her|you|(?:the|a|an|my|your|our|their|his|her|its|this|that) (?:[a-z-]+ ){0,2}[a-z-]+|(?:travel |extra )?(?:time|costs?|money|risks?|expenses?|weather|plans?|details?|words?|information))$/u;
const separable = new Set([
  'put off',
  'give up',
  'look up',
  'figure out',
  'take into account',
  'carry out',
  'call off',
  'find out',
]);

function indexEntries(entries: Entry[]) {
  const byForm = new Map<string, Entry>();
  const split = new Map<string, { tail: string; entry: Entry }[]>();
  let maxWords = 0;
  for (const entry of entries) {
    for (const form of [entry.lemma, ...(entry.forms || [])]) {
      byForm.set(form.toLowerCase(), entry);
      const [first, ...rest] = form.toLowerCase().split(' ');
      const gap = separable.has(entry.lemma);
      if (entry.lemma === 'take off') maxWords = Math.max(maxWords, 4);
      if (gap && first) {
        const items = split.get(first) || [];
        items.push({ tail: rest.join(' '), entry });
        split.set(first, items);
      }
      maxWords = Math.max(maxWords, rest.length + 1 + (gap ? 4 : 0));
    }
  }
  return { byForm, split, maxWords };
}

const guides = new Map([
  ['en', indexEntries(english)],
  ['vi', indexEntries(vietnamese)],
]);
const clean = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ');

const trimPunctuation = (value: string) => value.replace(/^[“"‘'(«「『【]+|[”"’')»」』】,，、;:]+$/gu, '').trim();

function matchEntry(index: ReturnType<typeof indexEntries>, lower: string) {
  const exact = index.byForm.get(lower);
  if (exact) return exact;
  if (
    /^(?:make|made|makes|making) (?:a|an) (?:difficult|tough|hard|big|final|important|informed|quick|wise) decision$/u.test(
      lower,
    )
  ) {
    return index.byForm.get('make a decision');
  }
  if (
    /^(?:take|takes|taking|took|taken) (?:my|your|his|her|their|our|the|a) (?:coat|hat|shoes|boots|glasses|jacket|shirt|socks|gloves|scarf) off$/u.test(
      lower,
    )
  )
    return index.byForm.get('take off');
  const space = lower.indexOf(' ');
  if (space < 0) return;
  for (const { tail, entry } of index.split.get(lower.slice(0, space)) || []) {
    if (!lower.endsWith(' ' + tail)) continue;
    const object = lower.slice(space + 1, -tail.length - 1);
    if (objectPhrase.test(object) && !/\b(?:and|but|when|because|if|then|is|was|are|were|will|not)\b/u.test(object))
      return entry;
  }
}

export function phraseGuide(
  text: string,
  uiLanguage = 'en',
  sourceLanguage = 'en',
  context = '',
): PhraseGuide | undefined {
  const index = guides.get(sourceLanguage);
  const surface = trimPunctuation(clean(text)).toLowerCase();
  let entry = index && matchEntry(index, surface);
  if (entry?.lemma === 'take off') {
    const sentence = clean(context).toLowerCase();
    const offset = sentence.indexOf(surface);
    const after =
      offset >= 0 && sentence.indexOf(surface, offset + surface.length) < 0
        ? sentence.slice(offset + surface.length)
        : '';
    if (
      surface.split(' ').length > 2 ||
      /^ (?:my|your|his|her|their|our|the|a) (?:coat|hat|shoes|boots|glasses|jacket|shirt|socks|gloves|scarf)\b/u.test(
        after,
      )
    ) {
      entry = {
        ...entry,
        meaning: ['remove clothing', 'cởi, tháo ra'],
        pattern: 'take off a coat · take a coat off',
        example: 'I took my coat off.',
        exampleTranslation: 'Tôi đã cởi áo khoác.',
      };
    }
  }
  if (!entry) return;
  const languageIndex = uiLanguage === 'vi' ? 1 : 0;
  return {
    lemma: entry.lemma,
    label: labels[entry.kind][languageIndex],
    meaning: entry.meaning[languageIndex],
    pattern: entry.pattern,
    example: entry.example,
    exampleTranslation: entry.exampleTranslation,
  };
}

const token = /[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu;

export function selectedWordToken(text: string): string | null {
  if (/[。！？]/u.test(text)) return null;
  const words = text.match(token);
  if (words?.length !== 1 || !/^[\s\p{P}]*$/u.test(text.replace(token, ''))) return null;
  if (CJK_CHAR.test(text)) {
    const segments = wordSegmenter(text)?.segment(text);
    if (!segments && words[0]!.length > 1) return null;
    if (segments && Array.from(segments).filter((item) => item.isWordLike).length !== 1) return null;
  }
  return words[0]!;
}

export function classifySelection(text: string, sourceLanguage = 'en'): 'word' | 'phrase' | 'sentence' {
  const value = trimPunctuation(clean(text));
  // Only the passage path can save more than 100 characters.
  if (clean(text).length > 100 || /[。！？]/u.test(value)) return 'sentence';
  if (selectedWordToken(value)) return 'word';
  if (CJK_CHAR.test(value)) return 'sentence';
  const words = value.match(token) || [];
  const lower = value.toLowerCase();
  const index = guides.get(sourceLanguage);
  if (index && matchEntry(index, lower)) return 'phrase';
  if (words.length < 2 || words.length > 6 || words.join(' ') !== value) return 'sentence';
  if (sourceLanguage === 'en') {
    if (
      /^(?:time flies|birds fly|it rains|life goes on|practice makes perfect|money talks|things change|people change)$/u.test(
        lower,
      )
    )
      return 'sentence';
    if (/^(?:please|let['’]s|do|did|does|don['’]t|is|are|can|could|will|would|should) /u.test(lower)) return 'sentence';
    if (/^(?:i|we|you|he|she|they|it|who|where|when|why|how|what)(?:['’]\w+)? /u.test(lower)) return 'sentence';
    if (/(?:^| )(?:am|is|are|was|were|has|have|had|did|does|can|could|will|would|should|must) /u.test(lower))
      return 'sentence';
  } else if (sourceLanguage === 'vi') {
    if (/^(?:tôi|chúng tôi|chúng ta|họ|bạn|anh ấy|cô ấy|nó) /u.test(lower)) return 'sentence';
  }
  return 'phrase';
}

/** Surface forms in reading order. Never join across punctuation or match inside a word. */
export function phrasesInContext(context: string, sourceLanguage = 'en'): string[] {
  const index = guides.get(sourceLanguage);
  if (!index) return [];
  const parts = clean(context).split(' ');
  const found = new Map<string, string>();
  for (let start = 0; start < parts.length && found.size < 5; start++) {
    for (let end = Math.min(start + index.maxWords, parts.length); end > start + 1; end--) {
      const surface = parts
        .slice(start, end)
        .join(' ')
        .replace(/^\p{P}+|\p{P}+$/gu, '');
      const entry = matchEntry(index, surface.toLowerCase());
      if (!entry) continue;
      if (!found.has(entry.lemma)) found.set(entry.lemma, surface);
      start = end - 1;
      break;
    }
  }
  return [...found.values()];
}

export function contextualPhrase(word: string, context: string, sourceLanguage = 'en'): string | undefined {
  const selected = clean(word).toLowerCase();
  // A surface-only selection cannot disambiguate two occurrences of the same word.
  const occurrences = clean(context)
    .toLowerCase()
    .match(token)
    ?.filter((part) => part === selected);
  if (occurrences?.length !== 1) return;
  return phrasesInContext(context, sourceLanguage).find((phrase) => {
    const parts = phrase.toLowerCase().split(' ');
    if (!parts.includes(selected)) return false;
    const guide = phraseGuide(phrase, 'en', sourceLanguage);
    // The object in “look the word up” is not a component of “look up”.
    return (
      !guide ||
      (!separable.has(guide.lemma) && guide.lemma !== 'take off') ||
      parts[0] === selected ||
      guide.lemma.split(' ').slice(1).includes(selected)
    );
  });
}

export function readingSurface(text: string, sourceLanguage = 'en') {
  const value = clean(text);
  switch (classifySelection(value, sourceLanguage)) {
    case 'word':
      return selectedWordToken(value)!;
    case 'phrase':
      return trimPunctuation(value);
    case 'sentence':
      return value;
  }
}

const variants = [
  'run ran running runs',
  'bank banks',
  'decide decided decides deciding',
  'decision decisions',
  'company companies',
  'book books booked booking',
  'charge charges charged charging',
  'fly flew flown flying flies',
  'interest interests',
  'make makes made making',
  'look looks looked looking',
  'put puts putting',
  'give gives gave given giving',
  'take takes took taken taking',
  'break breaks broke broken breaking',
  'go goes went gone going',
  'study studies studied studying',
  'learn learns learned learning learnt',
  'walk walks walked walking',
  'work works worked working',
].map((set) => set.split(' '));

/** Search candidates only. Keep the exact surface first and never derive a saved identity. */
export function readingForms(word: string, sourceLanguage = 'en'): string[] {
  const surface = readingSurface(word, sourceLanguage).toLowerCase();
  if (!surface) return [];
  const index = guides.get(sourceLanguage);
  const guide = index && matchEntry(index, surface);
  const forms = guide
    ? [guide.lemma, ...(guide.forms || [])]
    : sourceLanguage === 'en'
      ? variants.find((set) => set.includes(surface))
      : [];
  return [...new Set([surface, ...(forms || []).map((item) => item.toLowerCase())])];
}
