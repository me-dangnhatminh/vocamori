import { pronunciation } from '../dictionary/local-ipa';
import {
  isRecord,
  readingForms,
  isSupportedLanguageCode,
  vocabularyIdentity,
  type DataRecord,
  type PendingUndoDeletion,
  type SavedWord,
} from '@vocamori/shared';
import {
  readLocal,
  STORAGE_KEYS,
  withSessionMutation,
  writeLocal,
  type LocalStorageShape,
} from '../../platform/storage';
import { isTopLevelOrigin } from '../../platform/messaging/sender';
import { checkLookupSite } from './selection-requests';

export interface ReadingTerm {
  word: string;
  sourceLanguage: string;
  targetLanguage: string;
}
export interface ReadingItem extends ReadingTerm {
  translation: string;
  context: string;
  lemma?: string;
  partOfSpeech?: string;
  saved?: boolean;
}
export interface ReadingEntry extends ReadingItem {
  url: string;
  savedAt: number;
  kind: 'lookup' | 'sense' | 'example';
  count: number;
}
export interface ReadingState {
  enabled: boolean;
  items: ReadingEntry[];
  notes: ReadingEntry[];
}

const HISTORY_LIMIT = 50;
const NOTES_LIMIT = 100;
const empty = (): ReadingState => ({ enabled: false, items: [], notes: [] });
const normalize = (text: string) => text.trim().normalize('NFC').replace(/\s+/gu, ' ');
const fold = (text: string) => normalize(text).toLowerCase();
const invalid = () => new Error('Invalid reading item');

function termFrom(raw: unknown): ReadingTerm {
  if (!isRecord(raw) || typeof raw.word !== 'string') throw invalid();
  const word = normalize(raw.word);
  const { sourceLanguage, targetLanguage } = raw;
  if (
    !word ||
    word.length > 2000 ||
    !isSupportedLanguageCode(sourceLanguage) ||
    !isSupportedLanguageCode(targetLanguage)
  )
    throw invalid();
  return { word, sourceLanguage, targetLanguage };
}

function entryFrom(raw: unknown, url: string, kind: ReadingEntry['kind']): ReadingEntry {
  const term = termFrom(raw);
  if (!isRecord(raw) || typeof raw.translation !== 'string') throw invalid();
  const translation = normalize(raw.translation);
  if (!translation || translation.length > 2000) throw invalid();
  const context = typeof raw.context === 'string' ? normalize(raw.context).slice(0, 400) : '';
  if (kind === 'example' && !context) throw invalid();
  return {
    ...term,
    translation,
    context,
    url,
    kind,
    savedAt: Date.now(),
    count: 1,
    ...(raw.saved === true ? { saved: true } : {}),
    ...(typeof raw.lemma === 'string' && raw.lemma.length <= 100 ? { lemma: normalize(raw.lemma) } : {}),
    ...(typeof raw.partOfSpeech === 'string' && raw.partOfSpeech.length <= 50
      ? { partOfSpeech: normalize(raw.partOfSpeech) }
      : {}),
  };
}

function sameTerm(entry: ReadingEntry, other: ReadingTerm) {
  return (
    fold(entry.word) === fold(other.word) &&
    entry.sourceLanguage === other.sourceLanguage &&
    entry.targetLanguage === other.targetLanguage
  );
}

interface StoredEntry extends ReadingEntry {
  articleId?: string;
}
interface StoredState extends ReadingState {
  articleKey?: string;
  items: StoredEntry[];
  notes: StoredEntry[];
}

// Keep query strings out of storage and return only the display URL. Legacy
// entries lack an article id so only the Popup can safely display them.
async function articleId(state: StoredState, address: string) {
  const encoder = new TextEncoder();
  state.articleKey ??= crypto.randomUUID();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(state.articleKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(address));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('');
}

function update(state: StoredState, entry: StoredEntry) {
  const history = entry.kind === 'lookup';
  const rows = history ? state.items : state.notes;
  const existing = rows.find(
    (row) =>
      row.kind === entry.kind &&
      row.articleId === entry.articleId &&
      sameTerm(row, entry) &&
      (history || (row.translation === entry.translation && row.context === entry.context)),
  );
  if (history && entry.saved && !existing) return;
  if (existing && history) {
    if (entry.saved) {
      existing.saved = true;
      existing.translation = entry.translation;
      return;
    }
    entry.count += existing.count;
    if (existing.saved) entry.saved = true;
  }
  const next = [entry, ...rows.filter((row) => row !== existing)];
  if (history) state.items = next.slice(0, HISTORY_LIMIT);
  else state.notes = next.slice(0, NOTES_LIMIT);
}

interface CachedWords extends LocalStorageShape {
  pendingUndoDeletions?: PendingUndoDeletion[];
  pendingWordEdits?: { ownerId: string; id: string; editedAt: number; translation: string }[];
}

// Read only. In particular, a lookup must never trigger a remote sync or a vocabulary mutation.
async function offline(term: ReadingTerm, owner: string | null) {
  if (term.word.length > 100) return null;
  const {
    wordCache,
    savedWords = [],
    pendingDeletions = [],
    pendingUndoDeletions = [],
    pendingWordEdits = [],
  } = await readLocal<CachedWords>([
    STORAGE_KEYS.wordCache,
    STORAGE_KEYS.savedWords,
    STORAGE_KEYS.pendingDeletions,
    STORAGE_KEYS.pendingUndoDeletions,
    STORAGE_KEYS.pendingWordEdits,
  ]);
  const synced = owner && wordCache?.userId === owner && Array.isArray(wordCache.words) ? wordCache.words : [];
  const forms = new Set(readingForms(term.word, term.sourceLanguage));
  const candidates = new Map<string, SavedWord>();
  for (const item of [...synced, ...savedWords.filter((w) => (w.ownerId ?? null) === owner)]) {
    if (item.ownerId && item.ownerId !== owner) continue;
    if ((item.sourceLanguage || 'en') !== term.sourceLanguage || (item.targetLanguage || 'vi') !== term.targetLanguage)
      continue;
    if (typeof item.word !== 'string' || !forms.has(fold(item.word))) continue;
    const key = vocabularyIdentity(item);
    const previous = candidates.get(key);
    if (previous && previous.savedAt > item.savedAt) continue;
    candidates.set(key, { ...item, id: item.id || previous?.id });
  }
  const matches: SavedWord[] = [];
  for (const [identity, item] of candidates) {
    const deleted = (id?: string, key?: string, word?: string, language?: string) =>
      id && item.id
        ? id === item.id
        : key
          ? key === identity
          : !!word && fold(word) === fold(item.word) && (!language || language === term.targetLanguage);
    if (
      pendingUndoDeletions.some(
        (d) => d.ownerId === owner && deleted(d.wordId, d.wordIdentity, d.word, d.targetLanguage),
      )
    )
      continue;
    if (
      pendingDeletions.some(
        (d) =>
          d.ownerId === owner && d.deletedAt >= item.savedAt && deleted(d.id, d.wordIdentity, d.word, d.targetLanguage),
      )
    )
      continue;
    const edit = pendingWordEdits
      .filter((e) => e.ownerId === owner && e.id === item.id && e.editedAt >= item.savedAt)
      .sort((a, b) => b.editedAt - a.editedAt)[0];
    matches.push(edit ? { ...item, translation: edit.translation } : item);
  }
  const found = matches[0];
  // A surface form can have multiple distinct senses. Do not choose one on the user's behalf.
  if (matches.length !== 1 || !found?.translation?.trim()) return null;
  return {
    translation: found.translation,
    lemma: found.lemma,
    partOfSpeech: found.partOfSpeech,
    ...(found.phonetic ? { phonetic: found.phonetic } : await pronunciation(null, term.word, term.sourceLanguage)),
    offline: true,
    engine: 'saved',
  };
}

export async function handleReading(message: DataRecord, sender: ChromeMessageSender): Promise<DataRecord> {
  if (!sender.id || sender.id !== chrome.runtime.id) throw new Error('Unsupported page');
  const { action } = message;
  const library =
    (sender.url === chrome.runtime.getURL('popup.html') || sender.url === chrome.runtime.getURL('vocabulary.html')) &&
    !sender.frameId;
  if (library) {
    if (typeof action !== 'string' || !['history', 'clear', 'clear-notes', 'enable', 'disable'].includes(action))
      throw invalid();
  } else if (action === 'history' || action === 'clear-notes') throw new Error('Unsupported page');
  if ((sender.tab as { incognito?: boolean } | undefined)?.incognito)
    return { ...empty(), private: true, result: null };
  const currentOwner = async () => (await readLocal(STORAGE_KEYS.session)).session?.userId || null;
  const owner = await currentOwner();
  let page = '',
    search = '';
  if (!library) {
    if (!sender.tab?.url || !sender.url) throw new Error('Unsupported page');
    const url = new URL(sender.tab.url);
    const source = new URL(sender.url);
    if (!isTopLevelOrigin(sender, url.origin) || source.pathname !== url.pathname || source.search !== url.search)
      throw new Error('Unsupported page');
    await checkLookupSite(sender);
    page = url.origin + url.pathname;
    search = url.search;
    if (page.length > 2048) throw invalid();
  }
  if (message.expectedOwnerId !== undefined && message.expectedOwnerId !== owner) throw new Error('Account changed');
  const key = owner ? 'readingTools:owner:' + owner : 'readingTools:guest';
  return withSessionMutation(async () => {
    if ((await currentOwner()) !== owner) throw new Error('Account changed');
    if (action === 'offline') {
      const result = await offline(termFrom(message.item), owner);
      if ((await currentOwner()) !== owner) throw new Error('Account changed');
      return { result };
    }
    const state: StoredState = (await readLocal<Record<string, StoredState>>([key]))[key] || empty();
    if (action === 'record' && !state.enabled) return { enabled: false };
    const id = library ? undefined : await articleId(state, page + search);
    const inArticle = (item: StoredEntry) => item.articleId === id && item.url === page;
    switch (action) {
      case 'enable':
        state.enabled = true;
        break;
      case 'disable':
        state.enabled = false;
        break;
      case 'clear':
        state.items = library ? [] : state.items.filter((item) => !inArticle(item));
        break;
      case 'clear-notes':
        state.notes = [];
        break;
      case 'record':
        update(state, { ...entryFrom(message.item, page, 'lookup'), articleId: id });
        break;
      case 'sense':
      case 'example':
        update(state, { ...entryFrom(message.item, page, action), articleId: id });
        break;
      case 'history':
      case 'load':
        break;
      default:
        throw invalid();
    }
    if ((await currentOwner()) !== owner) throw new Error('Account changed');
    if (action !== 'load' && action !== 'history') await writeLocal({ [key]: state });
    if (action === 'record') return { enabled: state.enabled };
    const visible = (entries: StoredEntry[]) =>
      (library ? entries : entries.filter(inArticle)).map(({ articleId: _, ...entry }) => entry);
    return {
      enabled: state.enabled,
      ownerId: owner,
      items: visible(state.items),
      notes: visible(state.notes),
    };
  });
}
