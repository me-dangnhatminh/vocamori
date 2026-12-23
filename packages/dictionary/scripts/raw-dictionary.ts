import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { meaningGroup } from '@vocamori/shared';
import { normalizeKey, type Direction } from '../src/snapshot.ts';
import type { FormEntry, Source } from './build-dictionary.ts';

type Form = { form: string; tags?: string[]; raw_tags?: string[] };
type Link = { word: string; gloss: string };
type Example = { text: string; translation: string };
type RawSense = {
  glosses?: string[];
  tags?: string[];
  form_of?: { word: string; extra?: string }[];
  alt_of?: { word: string; extra?: string }[];
  examples?: Example[];
};
type Raw = {
  word: string;
  pos: string;
  lang_code: string;
  edition: 'en' | 'vi';
  supplement?: boolean;
  forms?: Form[];
  senses?: RawSense[];
  related?: Link[];
  derived?: Link[];
  synonyms?: Link[];
};

const inflections = new Set([
  'past',
  'plural',
  'participle',
  'third-person',
  'first-person',
  'second-person',
  'present',
  'comparative',
  'superlative',
  'phân từ hiện tại',
  'hiện tại đơn ở ngôi thứ ba số ít',
  'quá khứ đơn và phân từ quá khứ',
  'quá khứ đơn',
  'phân từ quá khứ',
  'so sánh hơn',
  'so sánh nhất',
]);
const noisyFormTags = new Set([
  'archaic',
  'obsolete',
  'rare',
  'dated',
  'historical',
  'dialectal',
  'nonstandard',
  'proscribed',
  'eye-dialect',
  'misspelling',
  'uncommon',
  'error-unknown-tag',
  'table-tags',
  'inflection-template',
  'canonical',
  'suppletive',
]);
const deprecated = new Set(['archaic', 'obsolete', 'rare', 'dated', 'historical']);
const excludedPos = new Set([
  'character',
  'symbol',
  'punct',
  'suffix',
  'infix',
  'interfix',
  'affix',
  'combining_form',
  'romanization',
  'syllable',
  'counter',
]);
const latinWord = /^[\p{Script=Latin}\p{M}][\p{Script=Latin}\p{M}'’–-]*(?: +[\p{Script=Latin}\p{M}'’–-]+)*$/u;
const enClitic = /^['’][a-z]{1,2}$/u;
const validKey = (lang: string, key: string) =>
  key.length > 0 && key.length <= 100 && (latinWord.test(key) || (lang === 'en' && enClitic.test(key)));

// Structured Vietnamese inflection/reference templates emitted as plain text in vi.wiktionary.
const viInflectionMarker =
  /^(?:(?:dạng )?(?:động từ |đồng từ )?(?:chia ở ngôi thứ ba số ít|quá khứ(?: đơn| hoàn thành)?(?: và (?:quá khứ )?phân từ(?: quá khứ)?)?|phân từ (?:hiện tại|quá khứ)|hiện tại đơn(?: ở ngôi thứ ba số ít)?|số nhiều|so sánh (?:hơn|nhất))|ngôi (?:thứ )?[123] (?:số (?:ít|nhiều) )?(?:thời |thì )?(?:hiện tại|quá khứ)(?: đơn)?) của ([a-z][a-z'’-]*)(?:\s*\([^)]*\)|\s*,.*|\s*biến thể.*)?\.?$/iu;
const viCrossRef = /^(?:xem|\(như\)|như)\s+([a-z][a-z'’-]*)\.?$/iu;
const viAltForm =
  /^(?:(?:dạng|cách) (?:viết khác|đánh vần|rút gọn|chính tả(?:\s+[^.;:]*?)?)|viết tắt)(?: của| *:)\s*([a-z][a-z'’ -]*?)\.?$/iu;
const viArchaicMeta =
  /^(?:\([^)]*\)\s*)?(?:cách viết cổ xưa|dạng không còn dùng|viết theo cách phát âm|biến thể hình thái|từ viết tắt từ chữ đầu với cách đọc|được sử dụng khác với nghĩa bóng hoặc thành ngữ)/iu;
const contraction = /^Cách viết tắt của (?:từ )?([a-z]+(?: [a-z]+)+), nghĩa là ([^.;]+)\.?$/iu;

// English meta-glosses in en.wiktionary Vietnamese entries.
const enViAltMarker =
  /^(?:traditional tone placement spelling|alternative (?:spelling|form|letter-case form)|(?:northern|southern|central) vietnam(?:ese)? form) of ([^\s(.“]+(?:\s+[^\s(.“]+)*)\.?$/iu;
const enViSynonymMarker = /^synonym of ([^\s(“]+(?:\s+[^\s(“]+)*)(?:\s*\(“([^”]+)”\))?\.?$/iu;
const enViJunkGloss =
  /^(?:sino-vietnamese reading of |chữ (?:nôm|hán) form of |reduplicant of |only used in |the \w+ letter of the vietnamese alphabet|derived terms$|variations of )/iu;
const cjkRe = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

function mapPos(pos: string) {
  if (pos === 'intj') return 'int';
  if (pos === 'prep_phrase' || pos === 'proverb') return 'phr';
  return meaningGroup(pos);
}

export function cleanGloss(raw: string): string {
  let text = raw
    .normalize('NFC')
    .replace(/Biến thể hình thái.*$/u, '')
    .replace(/\s+/gu, ' ')
    .replace(/\(\s+/gu, '(')
    .replace(/\s+\)/gu, ')')
    .replace(/\s+,/gu, ',')
    .replace(/\s+;/gu, ';')
    .trim();
  // Repair Wiktextract glosses that lost their opening parenthesis, e.g. "Số nhiều) người quen".
  const closeIdx = text.indexOf(')');
  const openIdx = text.indexOf('(');
  if (closeIdx > 0 && (openIdx === -1 || closeIdx < openIdx) && closeIdx < 48) {
    text = '(' + text;
  }
  // Remove redundant sentence-final period while preserving abbreviations and ellipses.
  if (
    text.endsWith('.') &&
    !text.endsWith('...') &&
    !/(?:^|[\s(])(?:etc|e\.g|i\.e|vs|dr|mr|mrs|ms|jr|sr|st|ltd|inc|u\.s|a\.m|p\.m|no)\.$/iu.test(text)
  ) {
    text = text.slice(0, -1).trim();
  }
  return text;
}

function isCleanPhraseExample(lang: string, phrase: string, translation: string) {
  if (/[.!?;:"()[\]\d/\\,]/u.test(phrase)) return false;
  const words = phrase.split(' ');
  if (words.length < 2 || words.length > 4) return false;
  if (lang === 'en') {
    if (
      /^(?:i|you|he|she|it|we|they|this|that|these|those|my|your|his|her|our|their|there|here|what|who|why|how|when|where|please|let's|don't|do|does|did|is|are|was|were|can|could|will|would|should)\b/iu.test(
        phrase,
      )
    ) {
      return false;
    }
  } else {
    if (/^(?:tôi|tao|mình|anh|chị|em|ông|bà|nó|họ|chúng|bạn|cậu|này|kia|đây|đó|hãy|đừng|xin)\b/iu.test(phrase)) {
      return false;
    }
  }
  const clean = cleanGloss(translation);
  if (!clean || clean.length > 140 || !/\p{L}/u.test(clean) || cjkRe.test(clean)) return false;
  if (lang === 'vi' && !/[a-zA-Z]/u.test(clean)) return false;
  return true;
}

type FormCandidate = { target: string; tier: number; kind: 'inflection' | 'alt' | 'comp' };

export async function readProjection(direction: Direction, path: string) {
  const lang = direction.slice(0, 2);
  const counts = { invalid: 0, empty: 0, unresolved: 0, ambiguous: 0 };
  const entries: Source['entries'] = [];
  const supplements: Source['entries'] = [];
  const properNames: Source['entries'] = [];
  const phrases: Source['entries'] = [];
  const lowerPriority: Source['entries'] = [];
  const primaryComparisons = new Map<string, Set<string>>();
  const candidatesByForm = new Map<string, FormCandidate[]>();
  const reasons = new Map<string, 'filteredEntry' | 'unresolvedForm' | 'noUsableGloss'>();
  const lemmas = new Set<string>();
  const primarySenseCount = new Map<string, number>();
  const glossTokens = new Map<string, Set<string>>();
  const origins = new Map<string, Set<string>>();

  const provenance = (key: string, item: Raw) => {
    const pages = origins.get(key) ?? new Set<string>();
    pages.add('https://' + item.edition + '.wiktionary.org/wiki/' + encodeURIComponent(item.word.replaceAll(' ', '_')));
    origins.set(key, pages);
  };

  function addEntry(bucket: Source['entries'], key: string, pos: string, text: string, item: Raw, isPrimary: boolean) {
    bucket.push([key, pos, text]);
    lemmas.add(key);
    if (isPrimary) primarySenseCount.set(key, (primarySenseCount.get(key) ?? 0) + 1);
    if (lang === 'en' && !key.includes(' ')) {
      let tokens = glossTokens.get(key);
      if (!tokens) glossTokens.set(key, (tokens = new Set()));
      for (const tok of text.toLowerCase().match(/[\p{L}]{2,}/gu) ?? []) tokens.add(tok);
    }
    provenance(key, item);
  }

  function addForm(from: string, to: string, tier: number, kind: FormCandidate['kind'] = 'inflection') {
    if (!validKey(lang, from) || !validKey(lang, to) || from === to) return;
    if (enClitic.test(to)) return;
    const list = candidatesByForm.get(from) ?? [];
    if (!list.some((c) => c.target === to && c.tier <= tier && c.kind === kind)) {
      list.push({ target: to, tier, kind });
      candidatesByForm.set(from, list);
    }
  }

  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    const item: Raw = JSON.parse(line);
    if (item.lang_code !== lang || (item.supplement ? item.edition !== lang : item.edition !== direction.slice(-2)))
      throw Error('Wrong projection direction');
    const key = normalizeKey(item.word);
    if (!reasons.has(key)) reasons.set(key, 'filteredEntry');
    const disallowPrefix = item.pos === 'prefix' && (lang !== 'vi' || item.word.includes('-'));
    if (!validKey(lang, key) || excludedPos.has(item.pos) || disallowPrefix) {
      counts.invalid++;
      continue;
    }
    if (reasons.get(key) === 'filteredEntry') reasons.set(key, 'noUsableGloss');
    const pos = mapPos(item.pos);

    for (const sense of item.senses ?? []) {
      const rawGloss = sense.glosses?.at(-1)?.trim().normalize('NFC');
      const expansion =
        lang === 'en' && item.edition === 'vi' && key.includes("'") && rawGloss ? contraction.exec(rawGloss) : null;
      if (expansion) {
        const expanded = normalizeKey(expansion[1]);
        const meaning = cleanGloss(expansion[2]);
        if (validKey(lang, expanded) && meaning && /\p{L}/u.test(meaning)) {
          addEntry(entries, expanded, pos, meaning, item, true);
          provenance(key, item);
          addForm(key, expanded, 1);
          continue;
        }
      }

      // Handle structured form_of / alt_of links.
      const formOfWord = sense.form_of?.[0]?.word;
      const altOfObj = sense.alt_of?.[0];
      const altOfWord = altOfObj?.word;
      if (formOfWord) {
        const target = normalizeKey(formOfWord);
        const tags = sense.tags ?? [];
        const isShortPlural = lang === 'en' && target.length <= 2 && tags.includes('plural');
        const isComp = tags.some((t) => t === 'comparative' || t === 'superlative');
        if (!tags.some((t) => noisyFormTags.has(t)) && !isShortPlural) {
          reasons.set(key, 'unresolvedForm');
          addForm(key, target, item.supplement ? 2 : 1, isComp ? 'comp' : 'inflection');
          provenance(key, item);
        }
        continue;
      }
      if (altOfWord) {
        const target = normalizeKey(altOfWord);
        if (!sense.tags?.some((t) => noisyFormTags.has(t))) {
          reasons.set(key, 'unresolvedForm');
          addForm(key, target, item.supplement ? 5 : 4, 'alt');
          provenance(key, item);
        }
        // In en.wiktionary vi entries, initialisms/short forms often carry an explicit English gloss in `extra`.
        if (lang === 'vi' && !item.supplement && typeof altOfObj?.extra === 'string') {
          const extra = cleanGloss(altOfObj.extra.replace(/^\(=?\s*([^)]+)\).*$/u, '$1'));
          if (
            extra &&
            extra.length <= 160 &&
            /[a-zA-Z]/u.test(extra) &&
            !cjkRe.test(extra) &&
            !enViJunkGloss.test(extra)
          ) {
            addEntry(supplements, key, pos, extra, item, false);
          }
        }
        continue;
      }

      // Handle plain-text meta-glosses in vi.wiktionary (en-vi) and en.wiktionary (vi-en).
      if (rawGloss && !item.supplement) {
        if (lang === 'en' && item.edition === 'vi') {
          const infMatch = viInflectionMarker.exec(rawGloss);
          if (infMatch) {
            reasons.set(key, 'unresolvedForm');
            addForm(key, normalizeKey(infMatch[1]), 1, 'inflection');
            provenance(key, item);
            continue;
          }
          const refMatch = viCrossRef.exec(rawGloss);
          if (refMatch) {
            reasons.set(key, 'unresolvedForm');
            // Cross-references on articles/verbs/adverbs (e.g. is->be, an->a, n't->not) act as inflections;
            // on other POS (e.g. foot->footlights, mister->sir) treat as alt so they never hijack lemmas.
            const isGrammarRef = ['verb', 'article', 'adv', 'pron', 'det'].includes(item.pos);
            addForm(key, normalizeKey(refMatch[1]), isGrammarRef ? 2 : 4, isGrammarRef ? 'inflection' : 'alt');
            provenance(key, item);
            continue;
          }
          const altMatch = viAltForm.exec(rawGloss);
          if (altMatch) {
            const target = normalizeKey(altMatch[1]);
            // Do not fabricate expanded phrases for contractions lacking an explicit meaning (e.g. can't -> can not).
            if (!key.includes("'") || !target.includes(' ')) {
              reasons.set(key, 'unresolvedForm');
              addForm(key, target, 4, 'alt');
              provenance(key, item);
            }
            continue;
          }
          if (viArchaicMeta.test(rawGloss)) {
            counts.empty++;
            continue;
          }
        } else if (lang === 'vi' && item.edition === 'en') {
          const altMatch = enViAltMarker.exec(rawGloss);
          if (altMatch) {
            reasons.set(key, 'unresolvedForm');
            addForm(key, normalizeKey(altMatch[1]), 2, 'alt');
            provenance(key, item);
            continue;
          }
          const synMatch = enViSynonymMarker.exec(rawGloss);
          if (synMatch) {
            if (synMatch[2]) {
              const cleaned = cleanGloss(synMatch[2]);
              if (cleaned && /[a-zA-Z]/u.test(cleaned) && !cjkRe.test(cleaned)) {
                addEntry(supplements, key, pos, cleaned, item, false);
                continue;
              }
            }
            reasons.set(key, 'unresolvedForm');
            addForm(key, normalizeKey(synMatch[1]), 4, 'alt');
            provenance(key, item);
            continue;
          }
          if (enViJunkGloss.test(rawGloss)) {
            counts.empty++;
            continue;
          }
        }
      }

      const gloss = rawGloss ? cleanGloss(rawGloss) : '';
      if (
        !gloss ||
        gloss.length > 500 ||
        !/[\p{L}]/u.test(gloss) ||
        (lang === 'vi' && !/[a-zA-Z]/u.test(gloss)) ||
        sense.tags?.some((t) => ['form-of', 'alt-of', 'no-gloss'].includes(t))
      ) {
        counts.empty++;
        continue;
      }

      const isDeprecated = sense.tags?.some((t) => deprecated.has(t));
      const isName = item.pos === 'name';
      const rows = isDeprecated ? lowerPriority : isName ? properNames : item.supplement ? supplements : entries;
      addEntry(rows, key, pos, gloss, item, !isDeprecated && !item.supplement && !isName);

      // Extract clean short bilingual phrase collocations from primary examples.
      if (!item.supplement && !isDeprecated && Array.isArray(sense.examples)) {
        for (const ex of sense.examples) {
          const phraseKey = normalizeKey(ex.text);
          if (!validKey(lang, phraseKey) || phraseKey === key) continue;
          if (!isCleanPhraseExample(lang, phraseKey, ex.translation)) continue;
          const cleanTr = cleanGloss(ex.translation);
          phrases.push([phraseKey, 'phr', cleanTr]);
          provenance(phraseKey, item);
        }
      }
    }

    // Extract direct idioms / derived terms / synonym glosses from primary edition links.
    if (!item.supplement) {
      for (const link of item.related ?? []) {
        const targetKey = normalizeKey(link.word);
        if (!validKey(lang, targetKey) || targetKey === key) continue;
        if (lang === 'en' && (viCrossRef.test(link.gloss) || viInflectionMarker.test(link.gloss))) continue;
        if (
          lang === 'vi' &&
          (cjkRe.test(link.gloss) || !/[a-zA-Z]/u.test(link.gloss) || enViJunkGloss.test(link.gloss))
        )
          continue;
        const cleaned = cleanGloss(link.gloss);
        if (!cleaned || cleaned.length > 240 || !/\p{L}/u.test(cleaned)) continue;
        phrases.push([targetKey, targetKey.includes(' ') ? 'phr' : 'web', cleaned]);
        provenance(targetKey, item);
      }
      if (lang === 'vi') {
        for (const link of [...(item.derived ?? []), ...(item.synonyms ?? [])]) {
          const targetKey = normalizeKey(link.word);
          if (!validKey(lang, targetKey) || targetKey === key) continue;
          if (cjkRe.test(link.gloss) || !/[a-zA-Z]/u.test(link.gloss) || enViJunkGloss.test(link.gloss)) continue;
          const cleaned = cleanGloss(link.gloss);
          if (!cleaned || cleaned.length > 180) continue;
          phrases.push([targetKey, targetKey.includes(' ') ? 'phr' : 'web', cleaned]);
          provenance(targetKey, item);
        }
      }
    }

    if (lang !== 'en') continue;
    for (const form of item.forms ?? []) {
      const tags = [...(form.tags ?? []), ...(form.raw_tags ?? [])];
      if (typeof form.form !== 'string' || tags.some((t) => noisyFormTags.has(t))) continue;
      // Reflexive-of points FROM surface word (e.g. himself) TO base pronoun (e.g. he).
      if (tags.includes('reflexive-of')) {
        const basePron = normalizeKey(form.form);
        addForm(key, basePron, 2);
        provenance(key, item);
        continue;
      }
      if (!lemmas.has(key) || !tags.some((t) => inflections.has(t))) continue;
      // Prevent 1-2 letter nouns (u->us, hi->his, l->ls) from stealing common pronouns/words via plural.
      if (key.length <= 2 && tags.includes('plural') && pos === 'n') continue;
      const from = normalizeKey(form.form);
      const isComp = tags.some((t) => ['so sánh hơn', 'so sánh nhất', 'comparative', 'superlative'].includes(t));
      if (item.edition === 'vi' && pos === 'adj' && isComp) {
        const candidates = primaryComparisons.get(from) ?? new Set<string>();
        candidates.add(key);
        primaryComparisons.set(from, candidates);
      }
      addForm(from, key, item.edition === 'vi' ? 3 : 4, isComp ? 'comp' : 'inflection');
      provenance(from, item);
      provenance(key, item);
    }
  }

  // Only add phrase/example supplements for keys that don't already have primary senses, or as supplementary phr senses.
  const primarySet = new Set(primarySenseCount.keys());
  const acceptedPhrases: Source['entries'] = [];
  for (const row of phrases) {
    if (!primarySet.has(row[0])) {
      acceptedPhrases.push(row);
      lemmas.add(row[0]);
    }
  }

  // Data-driven British -our -> US -or spelling bridge: link only when both headwords
  // exist independently and share at least one gloss token (e.g. colour/color share "màu",
  // while unrelated flour/flor share none).
  if (lang === 'en') {
    for (const surface of lemmas) {
      if (!surface.endsWith('our') || surface.length < 5 || candidatesByForm.has(surface)) continue;
      const target = surface.slice(0, -3) + 'or';
      if (!lemmas.has(target) || candidatesByForm.has(target)) continue;
      const a = glossTokens.get(surface);
      const b = glossTokens.get(target);
      if (!a || !b) continue;
      let shared = false;
      for (const tok of a) {
        if (b.has(tok)) {
          shared = true;
          break;
        }
      }
      if (shared) addForm(surface, target, 3, 'alt');
    }
  }

  // First collect pure alt/spelling redirects for keys lacking their own entry
  // so 2-hop inflections like neighbors -> neighbor -> neighbour resolve cleanly.
  const pureRedirect = new Map<string, string>();
  for (const [from, list] of candidatesByForm) {
    if (lemmas.has(from)) continue;
    const targets = [...new Set(list.filter((c) => lemmas.has(c.target)).map((c) => c.target))];
    if (targets.length === 1) pureRedirect.set(from, targets[0]!);
  }

  function resolveTarget(rawTarget: string): string | undefined {
    if (lemmas.has(rawTarget)) return rawTarget;
    let cur: string | undefined = rawTarget;
    const seen = new Set<string>([rawTarget]);
    while (cur && !lemmas.has(cur)) {
      const next = pureRedirect.get(cur);
      if (!next || seen.has(next) || seen.size >= 8) return undefined;
      seen.add(next);
      cur = next;
    }
    return cur && lemmas.has(cur) ? cur : undefined;
  }

  // Resolve each form to a single best verified lemma with data-driven priority & POS mask.
  const selected = new Map<string, FormEntry>();
  for (const [from, list] of candidatesByForm) {
    const hasOwnEntry = lemmas.has(from);
    const ownPrimary = primarySenseCount.get(from) ?? 0;

    // Explicit primary adjective comparison overrides conflicting comparative claims (e.g. better -> good).
    const comp = primaryComparisons.get(from);
    if (comp?.size === 1) {
      const only = resolveTarget([...comp][0]!);
      if (only) {
        selected.set(from, { target: only, priority: hasOwnEntry ? 1 : 0, posMask: ['adj', 'adv'] });
        continue;
      }
    }

    const validCandidates: (FormCandidate & { resolvedTarget: string })[] = [];
    for (const c of list) {
      const resolvedTarget = resolveTarget(c.target);
      if (!resolvedTarget || resolvedTarget === from) continue;
      // Spelling alt links with shared glosses (tier 3) may bridge independent headwords;
      // lower-priority alt/abbrev/cross-ref links (tier >= 4) never hijack an existing entry.
      if (c.kind === 'alt' && hasOwnEntry && c.tier >= 4) continue;
      // Never let a regular comparative/superlative hijack an established multi-sense headword.
      if (c.kind === 'comp' && ownPrimary >= 2) continue;
      // Never let a low-priority supplemental forms table hijack an established multi-sense headword.
      if (c.tier >= 4 && ownPrimary >= 2) continue;
      validCandidates.push({ ...c, resolvedTarget });
    }
    if (!validCandidates.length) {
      if (!hasOwnEntry) counts.unresolved++;
      continue;
    }
    const minTier = Math.min(...validCandidates.map((c) => c.tier));
    const best = validCandidates.filter((c) => c.tier === minTier);
    const topTargets = [...new Set(best.map((c) => c.resolvedTarget))];
    let chosenTarget: string | undefined;
    if (topTargets.length === 1) {
      chosenTarget = topTargets[0]!;
    } else {
      // Disambiguate using dictionary-internal primary sense counts (e.g. foot >> fut, come >> cum, fight >> archaic).
      const ranked = topTargets
        .map((t) => ({ target: t, score: primarySenseCount.get(t) ?? 0 }))
        .sort((a, b) => b.score - a.score);
      if (ranked[0]!.score > ranked[1]!.score) chosenTarget = ranked[0]!.target;
      else counts.ambiguous++;
    }
    if (!chosenTarget) continue;

    const chosenKinds = new Set(best.filter((c) => c.resolvedTarget === chosenTarget).map((c) => c.kind));
    const isAlt = chosenKinds.has('alt') && !chosenKinds.has('inflection');
    const isComp = chosenKinds.has('comp') && !chosenKinds.has('inflection');
    const priority: 0 | 1 = hasOwnEntry && (isAlt || isComp || (minTier >= 3 && ownPrimary >= 1)) ? 1 : 0;
    const posMask = isComp ? (['adj', 'adv'] as const) : undefined;
    selected.set(
      from,
      priority === 0 && !posMask ? chosenTarget : { target: chosenTarget, priority, ...(posMask ? { posMask } : {}) },
    );
  }

  // Keep every verified link whose target exists in `lemmas` (including `thoughts -> thought`
  // when `thought` is itself a valid noun lemma). Lookup performs a single non-recursive hop.
  const resolved: Record<string, FormEntry> = {};
  for (const [key, entry] of selected) {
    const target = typeof entry === 'string' ? entry : entry.target;
    if (!lemmas.has(target) || key === target) {
      counts.unresolved++;
      continue;
    }
    resolved[key] = entry;
  }

  const source: Source = {
    entries: entries.concat(supplements, properNames, acceptedPhrases, lowerPriority),
    forms: resolved,
  };
  return { source, counts, origins, lemmas, reasons };
}
