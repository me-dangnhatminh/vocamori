import { apiRequest } from "../../shared/api";
import { STORAGE_KEYS, readLocal, writeLocal, type SrsRecord } from "../../shared/storage";
import type { DataRecord, SavedWord, Session, WordCache } from "../../shared/types";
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

export function computeSm2Review(
  prev: SrsRecord | undefined,
  grade: "again" | "hard" | "good" | "easy",
  now = Date.now(),
): SrsRecord {
  const ease = prev?.easeFactor ?? 2.5;
  const reps = prev?.reps ?? 0;
  const lapses = prev?.lapses ?? 0;
  const prevInterval = prev?.intervalDays ?? 0;

  if (grade === "again") {
    return {
      stage: "learning",
      intervalDays: 0,
      easeFactor: Math.max(1.3, Number((ease - 0.2).toFixed(2))),
      reps: 0,
      lapses: lapses + 1,
      dueAt: now + 10 * 60 * 1000, // 10 minutes
      lastReviewedAt: now,
    };
  }
  if (grade === "hard") {
    const nextInterval = reps === 0 ? 1 : Math.max(1, Math.round(prevInterval * 1.2));
    return {
      stage: nextInterval >= 14 ? "mastered" : "review",
      intervalDays: nextInterval,
      easeFactor: Math.max(1.3, Number((ease - 0.15).toFixed(2))),
      reps: reps + 1,
      lapses,
      dueAt: now + nextInterval * 86400000,
      lastReviewedAt: now,
    };
  }
  if (grade === "good") {
    const nextInterval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(2, Math.round(prevInterval * ease));
    return {
      stage: nextInterval >= 14 ? "mastered" : "review",
      intervalDays: nextInterval,
      easeFactor: Number(ease.toFixed(2)),
      reps: reps + 1,
      lapses,
      dueAt: now + nextInterval * 86400000,
      lastReviewedAt: now,
    };
  }
  // easy
  const nextInterval = reps === 0 ? 4 : Math.max(4, Math.round((prevInterval || 2) * ease * 1.3));
  return {
    stage: nextInterval >= 10 ? "mastered" : "review",
    intervalDays: nextInterval,
    easeFactor: Number((ease + 0.15).toFixed(2)),
    reps: reps + 1,
    lapses,
    dueAt: now + nextInterval * 86400000,
    lastReviewedAt: now,
  };
}

async function attachSrsToWords(words: SavedWord[]): Promise<SavedWord[]> {
  try {
    const { wordSrsMap = {} } = await readLocal<{ wordSrsMap?: Record<string, SrsRecord> }>({
      [STORAGE_KEYS.wordSrsMap]: {},
    });
    if (!wordSrsMap || typeof wordSrsMap !== "object") return words;
    return words.map(item => {
      const k = item.word?.toLocaleLowerCase() || "";
      const srs = wordSrsMap[k];
      return srs ? { ...item, srs } : item;
    });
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
  await writeLocal({ [STORAGE_KEYS.savedWords]: [item, ...other].slice(0, 500) });
}

export async function syncPending(): Promise<void> {
  const words = await pendingWords();
  if (!words.length) return;
  await apiRequest("/api/words", { method: "POST", body: JSON.stringify({ words }) }, true);
  const { savedWords = [] } = await readLocal<{ savedWords?: SavedWord[] }>({ [STORAGE_KEYS.savedWords]: [] });
  const current = Array.isArray(savedWords) ? savedWords : [];
  await writeLocal({
    [STORAGE_KEYS.savedWords]: current.filter(
      item =>
        !words.some(
          sent => sent.word === item.word && sent.savedAt === item.savedAt && sent.ownerId === item.ownerId,
        ),
    ),
  });
}

function uniqueTerms(groups: string[][]): string[] {
  const unique = new Map<string, string>();
  for (const term of groups.flat()) {
    const key = typeof term === "string" ? term.trim().toLocaleLowerCase() : "";
    if (key && !unique.has(key)) unique.set(key, term);
  }
  return [...unique.values()];
}

let activeTermsRequest: Promise<string[]> | null = null;
let activeTermsUserId = "";
async function remoteTerms(userId: string): Promise<string[]> {
  if (activeTermsRequest && activeTermsUserId === userId) return activeTermsRequest;
  activeTermsUserId = userId;
  const request = (async () => {
    await syncPending();
    const result = await apiRequest<DataRecord>("/api/words?view=terms", {}, true);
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
  if (!session) return { words: uniqueTerms([pending.map(item => item.word)]) };
  if (
    wordCache?.userId === session.userId &&
    Array.isArray(wordCache.terms) &&
    Date.now() - (wordCache.termsCachedAt || 0) < 300000
  ) {
    return { words: uniqueTerms([wordCache.terms, pending.map(item => item.word)]) };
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
    return { words: uniqueTerms([terms, pending.map(item => item.word)]) };
  } catch {
    const { session: currentSession, wordCache: currentCache } = await readLocal<{
      session?: Session;
      wordCache?: WordCache;
    }>([STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
    const cached =
      currentSession?.userId === session.userId &&
      currentCache?.userId === session.userId &&
      Array.isArray(currentCache.terms) &&
      Date.now() - (currentCache.termsCachedAt || 0) < 86400000
        ? currentCache.terms
        : [];
    return { words: uniqueTerms([cached, (await pendingWords()).map(item => item.word)]) };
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
  const words = uniqueTerms([cached, pending.map(item => item.word)]);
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
    const key = word.toLocaleLowerCase();
    const { wordSrsMap = {} } = await readLocal<{ wordSrsMap?: Record<string, SrsRecord> }>({
      [STORAGE_KEYS.wordSrsMap]: {},
    });
    const nextRecord = computeSm2Review(wordSrsMap[key], grade);
    const updatedMap = { ...wordSrsMap, [key]: nextRecord };
    await writeLocal({ [STORAGE_KEYS.wordSrsMap]: updatedMap });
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
      await syncPreferences();
      await syncPending();
      const result = await apiRequest<DataRecord>("/api/words", {}, true);
      const words = result.words as SavedWord[];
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
      return { words: await attachSrsToWords(words), online: true };
    } catch (error) {
      const { wordCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
      const cached =
        wordCache?.userId === session.userId && Date.now() - wordCache.cachedAt < 86400000
          ? wordCache.words
          : [];
      const { session: currentSession } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
      const merged = currentSession
        ? [
            ...pending,
            ...cached.filter(
              row => !pending.some(item => item.word.toLocaleLowerCase() === row.word.toLocaleLowerCase()),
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
      await apiRequest(`/api/words/${message.id}`, { method: "PATCH", body: JSON.stringify({ deck }) }, true);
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
  if (message.type === "delete-word") {
    if (message.id) {
      if (typeof message.id !== "string" || !WORD_ID.test(message.id)) throw new Error("Invalid word ID");
      await apiRequest(`/api/words/${message.id}`, { method: "DELETE" }, true);
      await updateWordCache("remove", typeof message.word === "string" ? message.word : "");
    } else {
      const word = typeof message.word === "string" ? message.word.trim().normalize("NFC") : "";
      if (!SINGLE_WORD.test(word) || word.length > 100) throw new Error("Invalid word");
      const key = word.toLocaleLowerCase();
      const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
      if (session) {
        await syncPending();
        await apiRequest("/api/words", { method: "DELETE", body: JSON.stringify({ word }) }, true);
        await updateWordCache("remove", word);
      }
      const { savedWords = [] } = await readLocal<{ savedWords?: SavedWord[] }>({
        [STORAGE_KEYS.savedWords]: [],
      });
      const entries = Array.isArray(savedWords) ? savedWords : [];
      await writeLocal({
        [STORAGE_KEYS.savedWords]: entries.filter(
          item =>
            item.word?.normalize("NFC").toLocaleLowerCase() !== key ||
            (item.ownerId && item.ownerId !== session?.userId),
        ),
      });
    }
    await broadcastHighlights();
    return { ok: true };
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
