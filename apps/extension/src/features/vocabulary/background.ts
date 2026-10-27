import { apiRequest } from "../../shared/api";
import { computeSm2Review } from "./srs";
import { STORAGE_KEYS, readLocal, writeLocal, type SrsRecord } from "../../shared/storage";
import type { DataRecord, PendingDeletion, PendingReview, SavedWord, Session, WordCache } from "../../shared/types";
import { isRecord } from "../../shared/types";
import { syncPreferences } from "../preferences/background";

type Sender = { url?: string; tab?: { id?: number; url?: string } };
type Message = DataRecord & {
  type?: string;
  item?: unknown;
  word?: unknown;
  deck?: unknown;
  id?: unknown;
  grade?: unknown;
};
type AuthHandler = { handle(message: DataRecord): Promise<DataRecord | null> };

const WORD_ID = /^[0-9a-f-]{36}$/i;
const SINGLE_WORD = /^\p{L}[\p{L}\p{M}'’\-]*$/u;

async function attachSrsToWords(words: SavedWord[]): Promise<SavedWord[]> {
  try {
    const { wordSrsMap = {}, session, pendingReviews = [] } = await readLocal<{
      wordSrsMap?: Record<string, SrsRecord>; session?: Session; pendingReviews?: PendingReview[];
    }>([STORAGE_KEYS.wordSrsMap, STORAGE_KEYS.session, STORAGE_KEYS.pendingReviews]);
    if (!wordSrsMap || typeof wordSrsMap !== "object") return words;
    let changed = false;
    const merged = words.map(item => {
      const key = session && item.id ? `${session.userId}:${item.id}` : `anonymous:${item.word.toLocaleLowerCase()}`;
      const local = wordSrsMap[key];
      const remote = item.srs;
      if (local && session && pendingReviews.some(review =>
        review.ownerId === session.userId && review.wordId === item.id)) return { ...item, srs: local };
      if (remote && (!local || (remote.lastReviewedAt || 0) >= (local.lastReviewedAt || 0))) {
        if (!local || (remote.lastReviewedAt || 0) > (local.lastReviewedAt || 0)) {
          wordSrsMap[key] = remote as SrsRecord;
          changed = true;
        }
        return item;
      }
      return local ? { ...item, srs: local } : item;
    });
    if (changed) await writeLocal({ [STORAGE_KEYS.wordSrsMap]: wordSrsMap });
    return merged;
  } catch {
    return words;
  }
}

async function pendingWords(): Promise<SavedWord[]> {
  const { savedWords = [] } = await readLocal<{ savedWords?: SavedWord[] }>(STORAGE_KEYS.savedWords);
  const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
  return Array.isArray(savedWords)
    ? savedWords.filter(item => !item.ownerId || item.ownerId === session?.userId)
    : [];
}

async function queueWord(item: SavedWord, ownerId?: string): Promise<void> {
  const { savedWords = [] } = await readLocal<{ savedWords?: SavedWord[] }>({ [STORAGE_KEYS.savedWords]: [] });
  const entries = Array.isArray(savedWords) ? savedWords : [];
  item.ownerId = ownerId || null;
  const other = entries.filter(
    entry =>
      (entry.ownerId || null) !== item.ownerId ||
      entry.word?.toLocaleLowerCase() !== item.word.toLocaleLowerCase(),
  );
  await writeLocal({ [STORAGE_KEYS.savedWords]: [item, ...other] });
}

export async function fetchAllWordsFromApi(): Promise<SavedWord[]> {
  const words: SavedWord[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const result: DataRecord = await apiRequest(`/api/words?offset=${offset}`, {}, true);
    if (!Array.isArray(result.words)) throw new Error("Invalid vocabulary response");
    words.push(...result.words as SavedWord[]);
    const next = result.nextOffset;
    if (next !== null && next !== undefined && (!Number.isSafeInteger(next) || Number(next) <= offset)) {
      throw new Error("Invalid vocabulary cursor");
    }
    offset = typeof next === "number" ? next : null;
  }
  return words;
}

async function removeQueued<T extends SavedWord | PendingDeletion | PendingReview>(key: string, entry: T, matches: (a: T, b: T) => boolean): Promise<void> {
  const data = await readLocal<Record<string, T[]>>({ [key]: [] });
  await writeLocal({ [key]: (data[key] || []).filter(item => !matches(item, entry)) });
}

export async function syncPendingReviews(): Promise<void> {
  const { session, pendingReviews = [] } = await readLocal<{ session?: Session; pendingReviews?: PendingReview[] }>(
    [STORAGE_KEYS.session, STORAGE_KEYS.pendingReviews]);
  if (!session) return;
  for (const review of pendingReviews.filter(item => item.ownerId === session.userId).sort((a, b) => a.reviewedAt - b.reviewedAt)) {
    let result: DataRecord;
    try {
      result = await apiRequest<DataRecord>("/api/reviews", { method: "POST", body: JSON.stringify({
        wordId: review.wordId, grade: review.grade, clientMutationId: review.clientMutationId,
      }) }, true, undefined, session.userId);
    } catch (error) {
      if (error instanceof Error && error.message === "Word not found") {
        await removeQueued<PendingReview>(STORAGE_KEYS.pendingReviews, review,
          (a, b) => a.clientMutationId === b.clientMutationId);
        continue;
      }
      throw error;
    }
    const remote = result.review as Record<string, unknown> | undefined;
    if (remote) {
      const key = `${session.userId}:${review.wordId}`;
      const { wordSrsMap = {} } = await readLocal<{ wordSrsMap?: Record<string, SrsRecord> }>({ [STORAGE_KEYS.wordSrsMap]: {} });
      const lastReviewedAt = typeof remote.lastReviewedAt === "string" ? Date.parse(remote.lastReviewedAt) : Number(remote.lastReviewedAt || 0);
      const dueAt = typeof remote.dueAt === "string" ? Date.parse(remote.dueAt) : Number(remote.dueAt || 0);
      const confirmed: SrsRecord = { stage: remote.stage as SrsRecord["stage"], intervalDays: Number(remote.intervalDays),
        easeFactor: Number(remote.easeFactor), reps: Number(remote.reps), lapses: Number(remote.lapses), dueAt, lastReviewedAt };
      const remaining = (await readLocal<{ pendingReviews?: PendingReview[] }>(STORAGE_KEYS.pendingReviews)).pendingReviews || [];
      if (!remaining.some(item => item.ownerId === session.userId && item.wordId === review.wordId &&
        item.clientMutationId !== review.clientMutationId)) {
        wordSrsMap[key] = confirmed;
        await writeLocal({ [STORAGE_KEYS.wordSrsMap]: wordSrsMap });
      }
    }
    await removeQueued<PendingReview>(STORAGE_KEYS.pendingReviews, review, (a, b) => a.clientMutationId === b.clientMutationId);
  }
}

async function overlayPendingWords(remote: SavedWord[], ownerId: string): Promise<SavedWord[]> {
  const { savedWords = [], pendingDeletions = [] } = await readLocal<{
    savedWords?: SavedWord[]; pendingDeletions?: PendingDeletion[];
  }>({ [STORAGE_KEYS.savedWords]: [], [STORAGE_KEYS.pendingDeletions]: [] });
  const visible = new Map(remote.map(item => [item.word.toLocaleLowerCase(), item]));
  const actions = [
    ...savedWords.filter(item => item.ownerId === ownerId).map(item => ({ kind: "save" as const, at: item.savedAt, item })),
    ...pendingDeletions.filter(item => item.ownerId === ownerId).map(item => ({ kind: "delete" as const, at: item.deletedAt, item })),
  ].sort((a, b) => a.at - b.at);
  for (const action of actions) {
    const key = action.item.word.toLocaleLowerCase();
    if (action.kind === "save") visible.set(key, action.item);
    else visible.delete(key);
  }
  return [...visible.values()];
}

export async function syncPending(): Promise<void> {
  const { session, savedWords = [], pendingDeletions = [] } = await readLocal<{
    session?: Session; savedWords?: SavedWord[]; pendingDeletions?: PendingDeletion[];
  }>({ [STORAGE_KEYS.session]: undefined, [STORAGE_KEYS.savedWords]: [], [STORAGE_KEYS.pendingDeletions]: [] });
  if (!session) return;
  // Legacy ownerless saves belong to the first account that signs in after migration.
  const claimed = savedWords.map(item => item.ownerId ? item : { ...item, ownerId: session.userId });
  if (claimed.some((item, index) => item !== savedWords[index])) await writeLocal({ [STORAGE_KEYS.savedWords]: claimed });
  const actions = [
    ...claimed.filter(item => item.ownerId === session.userId).map(item => ({ kind: "save" as const, at: item.savedAt, item })),
    ...pendingDeletions.filter(item => item.ownerId === session.userId).map(item => ({ kind: "delete" as const, at: item.deletedAt, item })),
  ].sort((a, b) => a.at - b.at);
  for (let index = 0; index < actions.length;) {
    const action = actions[index]!;
    const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
    if (current?.userId !== session.userId) return;
    if (action.kind === "save") {
      const batch: SavedWord[] = [];
      while (index < actions.length && actions[index]!.kind === "save" && batch.length < 500) {
        batch.push(actions[index]!.item as SavedWord);
        index++;
      }
      await apiRequest("/api/words", { method: "POST", body: JSON.stringify({ words: batch }) }, true, undefined, session.userId);
      for (const item of batch) await removeQueued<SavedWord>(STORAGE_KEYS.savedWords, item,
        (a, b) => a.word === b.word && a.savedAt === b.savedAt && a.ownerId === b.ownerId);
    } else {
      const path = action.item.id ? `/api/words/${action.item.id}` : "/api/words";
      await apiRequest(path, { method: "DELETE", ...(action.item.id ? {} : { body: JSON.stringify({ word: action.item.word }) }) }, true, undefined, session.userId);
      await removeQueued<PendingDeletion>(STORAGE_KEYS.pendingDeletions, action.item,
        (a, b) => a.word === b.word && a.deletedAt === b.deletedAt && a.ownerId === b.ownerId);
      index++;
    }
  }
  await syncPendingReviews();
}

function uniqueTerms(groups: string[][]): string[] {
  const unique = new Map<string, string>();
  for (const term of groups.flat()) {
    const key = typeof term === "string" ? term.trim().toLocaleLowerCase() : "";
    if (key && !unique.has(key)) unique.set(key, term);
  }
  return [...unique.values()];
}

async function visibleTerms(terms: string[], pending: SavedWord[], ownerId: string | null): Promise<string[]> {
  const { pendingDeletions = [] } = await readLocal<{ pendingDeletions?: PendingDeletion[] }>({
    [STORAGE_KEYS.pendingDeletions]: [],
  });
  return uniqueTerms([terms, pending.map(item => item.word)]).filter(term => {
    const key = term.toLocaleLowerCase();
    const latestSave = Math.max(0, ...pending.filter(item => item.word.toLocaleLowerCase() === key).map(item => item.savedAt));
    return !pendingDeletions.some(item => item.ownerId === ownerId && item.word.toLocaleLowerCase() === key &&
      item.deletedAt >= latestSave);
  });
}

let activeTermsRequest: Promise<string[]> | null = null;
let activeTermsUserId = "";
async function remoteTerms(userId: string): Promise<string[]> {
  if (activeTermsRequest && activeTermsUserId === userId) return activeTermsRequest;
  activeTermsUserId = userId;
  const request = (async () => {
    await syncPending();
    const result = await apiRequest<DataRecord>("/api/words?view=terms", {}, true, undefined, userId);
    return Array.isArray(result.words)
      ? result.words.filter((word): word is string => typeof word === "string")
      : [];
  })();
  activeTermsRequest = request;
  try {
    return await request;
  } finally {
    if (activeTermsRequest === request) activeTermsRequest = null;
  }
}

export async function highlightVocabulary(sender: Sender): Promise<{ words: string[] }> {
  if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
  const pending = await pendingWords();
  const { session, wordCache } = await readLocal<{
    session?: Session;
    wordCache?: WordCache;
  }>([STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
  if (!session) return { words: await visibleTerms([], pending, null) };
  if (
    wordCache?.userId === session.userId &&
    Array.isArray(wordCache.terms) &&
    Date.now() - (wordCache.termsCachedAt || 0) < 300000
  ) {
    return { words: await visibleTerms(wordCache.terms, pending, session.userId) };
  }
  try {
    const terms = await remoteTerms(session.userId);
    const { wordCache: latestCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
    const currentCache = latestCache?.userId === session.userId ? latestCache : null;
    await writeLocal({
      [STORAGE_KEYS.wordCache]: {
        userId: session.userId,
        words: currentCache?.words || [],
        cachedAt: currentCache?.cachedAt || 0,
        terms,
        termsCachedAt: Date.now(),
      },
    });
    return { words: await visibleTerms(terms, pending, session.userId) };
  } catch {
    const { session: currentSession, wordCache: currentCache } = await readLocal<{
      session?: Session;
      wordCache?: WordCache;
    }>([STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
    if (currentSession?.userId !== session.userId) return { words: [] };
    const cached =
      currentSession?.userId === session.userId &&
      currentCache?.userId === session.userId &&
      Array.isArray(currentCache.terms) &&
      Date.now() - (currentCache.termsCachedAt || 0) < 86400000
        ? currentCache.terms
        : [];
    return { words: await visibleTerms(cached, await pendingWords(), session.userId) };
  }
}

async function updateWordCache(action: "save" | "remove", word: string, patch: Partial<SavedWord> = {}): Promise<void> {
  const { session, wordCache } = await readLocal<{ session?: Session; wordCache?: WordCache }>([
    STORAGE_KEYS.session,
    STORAGE_KEYS.wordCache,
  ]);
  if (!session) return;
  const words = wordCache?.userId === session.userId && Array.isArray(wordCache.words) ? wordCache.words : [];
  const key = word.toLocaleLowerCase();
  const next =
    action === "remove"
      ? words.filter(item => item.word?.toLocaleLowerCase() !== key)
      : [
          {
            ...(words.find(item => item.word?.toLocaleLowerCase() === key) || {
              word,
              context: "",
              url: "",
              savedAt: Date.now(),
              deck: "My words",
            }),
            ...patch,
          },
          ...words.filter(item => item.word?.toLocaleLowerCase() !== key),
        ];
  const terms =
    wordCache?.userId === session.userId && Array.isArray(wordCache.terms)
      ? uniqueTerms([
          wordCache.terms.filter(item => item.toLocaleLowerCase() !== key),
          ...(action === "save" ? [[word]] : []),
        ])
      : undefined;
  await writeLocal({
    [STORAGE_KEYS.wordCache]: {
      userId: session.userId,
      words: next,
      cachedAt: Date.now(),
      terms,
      termsCachedAt: terms ? wordCache?.termsCachedAt : undefined,
    },
  });
}

export async function broadcastHighlights(): Promise<void> {
  if (!chrome.tabs?.query) return;
  const pending = await pendingWords();
  const { session, wordCache } = await readLocal<{ session?: Session; wordCache?: WordCache }>([
    STORAGE_KEYS.session,
    STORAGE_KEYS.wordCache,
  ]);
  const cached =
    session && wordCache?.userId === session.userId
      ? Array.isArray(wordCache.terms)
        ? wordCache.terms
        : (wordCache.words || []).map(item => item.word)
      : [];
  const words = await visibleTerms(cached, pending, session?.userId || null);
  chrome.tabs.query({ url: ["http://*/*", "https://*/*"] }, tabs => {
    for (const tab of tabs || []) {
      if (typeof tab.id !== "number") continue;
      chrome.tabs.sendMessage(tab.id, { type: "refresh-highlights", words }, () => void chrome.runtime.lastError);
    }
  });
}

export async function recordWordLookup(message: Message, sender: Sender): Promise<{ count: number }> {
  if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
  const word = normalizeWord(message.word);
  if (!SINGLE_WORD.test(word) || word.length > 100) throw new Error("Invalid word");
  const { wordLookupCounts = {} } = await readLocal<{ wordLookupCounts?: Record<string, number> }>({
    [STORAGE_KEYS.wordLookupCounts]: {},
  });
  const key = word.toLocaleLowerCase();
  const counts = { ...wordLookupCounts, [key]: (wordLookupCounts[key] || 0) + 1 };
  while (Object.keys(counts).length > 500) {
    const oldest = Object.keys(counts)[0];
    if (oldest === undefined) break;
    delete counts[oldest];
  }
  await writeLocal({ [STORAGE_KEYS.wordLookupCounts]: counts });
  try {
    await syncPreferences({ lookupCounts: counts });
  } catch {
    // Keep local lookup counts when preference sync is unavailable.
  }
  return { count: counts[key] ?? 0 };
}

export async function getWordLookupCount(message: Message, sender: Sender): Promise<{ count: number }> {
  if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
  const word = normalizeWord(message.word);
  if (!SINGLE_WORD.test(word) || word.length > 100) throw new Error("Invalid word");
  const { wordLookupCounts = {} } = await readLocal<{ wordLookupCounts?: Record<string, number> }>({
    [STORAGE_KEYS.wordLookupCounts]: {},
  });
  return { count: wordLookupCounts[word.toLocaleLowerCase()] || 0 };
}

export async function handleVocabulary(message: Message, sender: Sender, auth: AuthHandler): Promise<DataRecord> {
  const popup = isPopup(sender.url);
  if (message.type === "save-word") {
    if (!popup && !isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    const item = isRecord(message.item) ? message.item : null;
    if (
      !item ||
      typeof item.word !== "string" ||
      !item.word.trim() ||
      item.word.length > 100 ||
      typeof item.context !== "string" ||
      item.context.length > 2000
    ) {
      throw new Error("Invalid word");
    }
    const deck = typeof item.deck === "string" ? item.deck.trim().normalize("NFC") : "My words";
    if (!deck || deck.length > 60) throw new Error("Invalid deck");
    const word: SavedWord = {
      word: item.word.trim().normalize("NFC"),
      ...(typeof item.lemma === "string" ? { lemma: item.lemma.trim().normalize("NFC") } : {}),
      ...(typeof item.partOfSpeech === "string" ? { partOfSpeech: item.partOfSpeech.trim().normalize("NFC") } : {}),
      context: item.context.trim(),
      url: sender.tab?.url || (typeof item.url === "string" ? item.url : "https://lingora.app"),
      savedAt: Date.now(),
      deck,
      ...(typeof item.sourceLanguage === "string" ? { sourceLanguage: item.sourceLanguage } : {}),
      ...(typeof item.targetLanguage === "string" ? { targetLanguage: item.targetLanguage } : {}),
    };
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (session) {
      try {
        await syncPending();
        await apiRequest("/api/words", { method: "POST", body: JSON.stringify(word) }, true);
        await updateWordCache("save", word.word, word);
        await broadcastHighlights();
        return { saved: true };
      } catch {
        // Keep the word for a later sync.
      }
    }
    await queueWord(word, session?.userId);
    await broadcastHighlights();
    return { saved: true, pending: true };
  }

  if (message.type === "review-word") {
    if (!popup && !isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    const word = normalizeWord(message.word);
    const grade = typeof message.grade === "string" && ["again", "hard", "good", "easy"].includes(message.grade)
      ? (message.grade as "again" | "hard" | "good" | "easy")
      : "good";
    if (!word || word.length > 100) throw new Error("Invalid word");
    const { wordSrsMap = {}, session, wordCache, pendingReviews = [] } = await readLocal<{
      wordSrsMap?: Record<string, SrsRecord>; session?: Session; wordCache?: WordCache; pendingReviews?: PendingReview[];
    }>([STORAGE_KEYS.wordSrsMap, STORAGE_KEYS.session, STORAGE_KEYS.wordCache, STORAGE_KEYS.pendingReviews]);
    const id = typeof message.id === "string" && WORD_ID.test(message.id) ? message.id : undefined;
    const key = session && id ? `${session.userId}:${id}` : `anonymous:${word.toLocaleLowerCase()}`;
    const cached = session && wordCache?.userId === session.userId
      ? wordCache.words.find(item => item.id === id)?.srs : undefined;
    const prior = wordSrsMap[key] && (wordSrsMap[key].lastReviewedAt || 0) > (cached?.lastReviewedAt || 0)
      ? wordSrsMap[key] : cached as SrsRecord | undefined;
    const nextRecord = computeSm2Review(prior, grade);
    const updatedMap = { ...wordSrsMap, [key]: nextRecord };
    await writeLocal({ [STORAGE_KEYS.wordSrsMap]: updatedMap });
    if (session && id) {
      const review: PendingReview = { wordId: id, word, grade, clientMutationId: crypto.randomUUID(),
        reviewedAt: nextRecord.lastReviewedAt, ownerId: session.userId };
      await writeLocal({ [STORAGE_KEYS.pendingReviews]: [...pendingReviews, review] });
      try { await syncPendingReviews(); }
      catch { return { ok: true, srs: nextRecord, pending: true }; }
    }
    return { ok: true, srs: nextRecord };
  }

  if (!popup && message.type !== "delete-word") throw new Error("Popup only");

  const authResult = await auth.handle(message);
  if (authResult) return authResult;
  if (message.type === "sync-preferences") {
    if (!popup && !isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    return syncPreferences(isRecord(message.patch) ? message.patch : null);
  }
  if (message.type === "list-words") {
    const pending = await pendingWords();
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (!session) return { words: await attachSrsToWords(pending), online: false };
    try {
      try { await syncPreferences(); } catch { /* Vocabulary can still load while preferences retry. */ }
      try { await syncPending(); } catch { /* Keep queued changes visible while the server is reachable. */ }
      const words = await fetchAllWordsFromApi();
      if ((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId !== session.userId) {
        throw new Error("Account changed");
      }
      const { wordCache: previousCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
      const previous = previousCache?.userId === session.userId ? previousCache : null;
      await writeLocal({
        [STORAGE_KEYS.wordCache]: {
          userId: session.userId,
          words,
          cachedAt: Date.now(),
          terms: previous?.terms,
          termsCachedAt: previous?.termsCachedAt,
        },
      });
      await broadcastHighlights();
      return { words: await attachSrsToWords(await overlayPendingWords(words, session.userId)), online: true };
    } catch (error) {
      const { wordCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
      const cached =
        wordCache?.userId === session.userId && Date.now() - wordCache.cachedAt < 86400000
          ? wordCache.words
          : [];
      const { session: currentSession } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
      const { pendingDeletions = [] } = await readLocal<{ pendingDeletions?: PendingDeletion[] }>({
        [STORAGE_KEYS.pendingDeletions]: [],
      });
      const visibleDeletions = pendingDeletions.filter(item => item.ownerId === session.userId);
      const merged = currentSession?.userId === session.userId
        ? [
            ...pending,
            ...cached.filter(
              row => !pending.some(item => item.word.toLocaleLowerCase() === row.word.toLocaleLowerCase()) &&
                !visibleDeletions.some(item => item.word.toLocaleLowerCase() === row.word.toLocaleLowerCase() &&
                  item.deletedAt >= Math.max(0, ...pending.filter(save => save.word.toLocaleLowerCase() === row.word.toLocaleLowerCase()).map(save => save.savedAt))),
            ),
          ]
        : [];
      return {
        words: await attachSrsToWords(merged),
        online: false,
        authExpired: !currentSession,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
  if (message.type === "move-word") {
    const word = typeof message.word === "string" ? message.word.trim().normalize("NFC") : "";
    const deck = typeof message.deck === "string" ? message.deck.trim().normalize("NFC") : "";
    if (!word || word.length > 100 || !deck || deck.length > 60) throw new Error("Invalid word or deck");
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (message.id && session) {
      if (typeof message.id !== "string" || !WORD_ID.test(message.id)) throw new Error("Invalid word ID");
      try {
        await apiRequest(`/api/words/${message.id}`, { method: "PATCH", body: JSON.stringify({ deck }) }, true);
      } catch {
        const { wordCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
        const cached = wordCache?.userId === session.userId
          ? wordCache.words.find(item => item.id === message.id) : undefined;
        if (!cached) throw new Error("Word unavailable for offline move");
        await queueWord({ ...cached, deck, savedAt: Date.now() }, session.userId);
      }
      await updateWordCache("save", word, { deck });
    } else {
      const { savedWords = [] } = await readLocal<{ savedWords?: SavedWord[] }>({
        [STORAGE_KEYS.savedWords]: [],
      });
      const entries = Array.isArray(savedWords) ? savedWords : [];
      await writeLocal({
        [STORAGE_KEYS.savedWords]: entries.map(item =>
          item.word?.normalize("NFC").toLocaleLowerCase() === word.toLocaleLowerCase() &&
          (!item.ownerId || item.ownerId === session?.userId)
            ? { ...item, deck }
            : item,
        ),
      });
    }
    return { ok: true };
  }
  if (message.type === "rename-deck" || message.type === "delete-deck") {
    const name = normalizeWord(message.deck);
    if (!name || name.length > 60 || name.toLocaleLowerCase() === "my words") throw new Error("Invalid deck");
    const rename = message.type === "rename-deck";
    const newName = normalizeWord(message.newName);
    if (rename && (!newName || newName.length > 60)) throw new Error("Invalid deck name");
    await apiRequest("/api/decks", { method: rename ? "PATCH" : "DELETE", body: JSON.stringify(
      rename ? { oldName: name, newName } : { name },
    ) }, true);
    const { session, wordCache } = await readLocal<{ session?: Session; wordCache?: WordCache }>(
      [STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
    if (session && wordCache?.userId === session.userId) await writeLocal({
      [STORAGE_KEYS.wordCache]: { ...wordCache, words: wordCache.words.map(item =>
        item.deck === name ? { ...item, deck: rename ? newName : "My words" } : item), cachedAt: Date.now() },
    });
    return { ok: true };
  }
  if (message.type === "delete-word") {
    const id = typeof message.id === "string" && WORD_ID.test(message.id) ? message.id : undefined;
    if (message.id && !id) throw new Error("Invalid word ID");
    const word = normalizeWord(message.word);
    if (!word || word.length > 100 || (!id && !SINGLE_WORD.test(word))) throw new Error("Invalid word");
    const key = word.toLocaleLowerCase();
    const { session, savedWords = [], pendingDeletions = [], pendingReviews = [] } = await readLocal<{
      session?: Session; savedWords?: SavedWord[]; pendingDeletions?: PendingDeletion[]; pendingReviews?: PendingReview[];
    }>([STORAGE_KEYS.session, STORAGE_KEYS.savedWords, STORAGE_KEYS.pendingDeletions, STORAGE_KEYS.pendingReviews]);
    const queued = savedWords.filter(item => item.word?.toLocaleLowerCase() !== key ||
      (item.ownerId && item.ownerId !== session?.userId));
    const deletedAt = Date.now();
    const deletion: PendingDeletion = { id, word, ownerId: session?.userId || null, deletedAt };
    await writeLocal({
      [STORAGE_KEYS.savedWords]: queued,
      [STORAGE_KEYS.pendingDeletions]: session ? [...pendingDeletions, deletion] : pendingDeletions,
      [STORAGE_KEYS.pendingReviews]: pendingReviews.filter(item => item.ownerId !== session?.userId || item.word.toLocaleLowerCase() !== key),
    });
    await updateWordCache("remove", word);
    if (session) {
      try { await syncPending(); }
      catch { /* Tombstone remains for the next connection. */ }
    }
    await broadcastHighlights();
    return { ok: true, pending: Boolean(session && (await readLocal<{ pendingDeletions?: PendingDeletion[] }>(
      STORAGE_KEYS.pendingDeletions)).pendingDeletions?.some(item => item.deletedAt === deletedAt)) };
  }
  throw new Error("Unsupported message");
}

function normalizeWord(value: unknown): string {
  return typeof value === "string" ? value.trim().normalize("NFC") : "";
}

function isWebPage(url: string | undefined): boolean {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

function isPopup(url: string | undefined): boolean {
  return url === chrome.runtime.getURL("popup.html") || url === chrome.runtime.getURL("vocabulary.html");
}
