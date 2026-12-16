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

function indexEntries(entries: Entry[]) {
  const byForm = new Map<string, Entry>();
  let maxWords = 0;
  for (const entry of entries) {
    for (const form of [entry.lemma, ...(entry.forms || [])]) {
      byForm.set(form.toLowerCase(), entry);
      maxWords = Math.max(maxWords, form.split(' ').length);
    }
  }
  return { byForm, maxWords };
}

const guides = new Map([
  ['en', indexEntries(english)],
  ['vi', indexEntries(vietnamese)],
]);
const clean = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ');

export function phraseGuide(text: string, uiLanguage = 'en', sourceLanguage = 'en'): PhraseGuide | undefined {
  const entry = guides.get(sourceLanguage)?.byForm.get(clean(text).toLowerCase());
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
  const words = text.match(token);
  if (words?.length !== 1 || !/^[\s\p{P}]*$/u.test(text.replace(token, ''))) return null;
  return words[0]!;
}

export function classifySelection(text: string, sourceLanguage = 'en'): 'word' | 'phrase' | 'sentence' {
  const value = clean(text);
  // Only the passage path can save more than 100 characters.
  if (value.length > 100) return 'sentence';
  if (selectedWordToken(value)) return 'word';
  const words = value.match(token) || [];
  if (words.length < 2 || words.length > 6 || words.join(' ') !== value) return 'sentence';
  const lower = value.toLowerCase();
  if (guides.get(sourceLanguage)?.byForm.has(lower)) return 'phrase';
  if (sourceLanguage === 'en') {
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
      const entry = index.byForm.get(surface.toLowerCase());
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
  return phrasesInContext(context, sourceLanguage).find((phrase) => phrase.toLowerCase().split(' ').includes(selected));
}
