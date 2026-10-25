"use strict";
(() => {
  // src/shared/storage.ts
  var STORAGE_KEYS = {
    session: "session",
    savedWords: "savedWords",
    pendingPreferences: "pendingPreferences",
    preferencesCache: "preferencesCache",
    wordCache: "wordCache",
    wordLookupCounts: "wordLookupCounts"
  };
  function readLocal(keys) {
    return chrome.storage.local.get(keys);
  }
  function writeLocal(values) {
    return chrome.storage.local.set(values);
  }
  function removeLocal(keys) {
    return chrome.storage.local.remove(keys);
  }
  function writeSync(values) {
    return chrome.storage.sync.set(values);
  }

  // src/shared/api.ts
  var API_BASE_URL = "http://localhost:3000";
  var REQUEST_TIMEOUT_MS = 8e3;
  async function apiRequest(path, options = {}, authenticated = false) {
    const headers = { "Content-Type": "application/json" };
    if (authenticated) {
      let { session } = await readLocal(STORAGE_KEYS.session);
      if (!session) throw new Error("Sign in required");
      if (!session.expiresAt || session.expiresAt * 1e3 < Date.now() + 6e4) {
        let refreshed;
        try {
          refreshed = await apiRequest("/api/auth/session", {
            method: "POST",
            body: JSON.stringify({ action: "refresh", refreshToken: session.refreshToken })
          });
        } catch (error) {
          if (error instanceof Error && error.message === "Session expired") await removeLocal(STORAGE_KEYS.session);
          throw error;
        }
        session = refreshed.session;
        await writeLocal({ [STORAGE_KEYS.session]: session });
      }
      headers.Authorization = `Bearer ${session.accessToken}`;
    }
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
    let response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers,
        ...controller && !options.signal ? { signal: controller.signal } : {}
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (authenticated && response.status === 401) await removeLocal(STORAGE_KEYS.session);
      throw new Error(typeof result.error === "string" ? result.error : `Request failed (${response.status})`);
    }
    return result;
  }

  // src/features/auth/background.ts
  function createAuthService(dependencies) {
    async function handle(message) {
      if (message.type === "auth-state") {
        const { session } = await readLocal(STORAGE_KEYS.session);
        return { email: session?.email || null };
      }
      if (message.type === "sign-in" || message.type === "sign-up") {
        const result = await apiRequest("/api/auth/session", {
          method: "POST",
          body: JSON.stringify({
            action: message.type,
            email: message.email,
            password: message.password
          })
        });
        const session = result.session;
        if (session) {
          await writeLocal({ [STORAGE_KEYS.session]: session });
          try {
            await dependencies.syncPending();
            await dependencies.syncPreferences();
            const vocabulary = await apiRequest("/api/words", {}, true);
            await writeLocal({
              [STORAGE_KEYS.wordCache]: {
                userId: session.userId,
                words: vocabulary.words || [],
                cachedAt: Date.now()
              }
            });
          } catch {
          }
          await dependencies.broadcastHighlights();
        }
        return {
          email: session?.email || null,
          confirmationRequired: result.confirmationRequired || false
        };
      }
      if (message.type === "sign-out") {
        const { session } = await readLocal(STORAGE_KEYS.session);
        if (session) {
          try {
            await apiRequest("/api/auth/session", {
              method: "POST",
              body: JSON.stringify({
                action: "sign-out",
                accessToken: session.accessToken,
                refreshToken: session.refreshToken
              })
            });
          } catch {
          }
        }
        await removeLocal(STORAGE_KEYS.session);
        await removeLocal(STORAGE_KEYS.preferencesCache);
        await dependencies.broadcastHighlights();
        return { ok: true };
      }
      return null;
    }
    return { handle };
  }

  // src/shared/types.ts
  function isRecord(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }
  function errorMessage(error) {
    return error instanceof Error ? error.message : String(error || "Unknown error");
  }

  // src/features/preferences/background.ts
  async function syncPreferences(patch = null) {
    const { session, pendingPreferences = {} } = await readLocal([STORAGE_KEYS.session, STORAGE_KEYS.pendingPreferences]);
    const pending = pendingPreferences && typeof pendingPreferences === "object" ? pendingPreferences : {};
    const changes = { ...pending, ...patch || {} };
    if (!session) {
      if (Object.keys(changes).length) await writeLocal({ [STORAGE_KEYS.pendingPreferences]: changes });
      throw new Error("Sign in to sync settings");
    }
    const result = Object.keys(changes).length ? await apiRequest("/api/preferences", {
      method: "PATCH",
      body: JSON.stringify(changes)
    }, true) : await apiRequest("/api/preferences", {}, true);
    if (result.settings) await writeSync(result.settings);
    if (result.settings?.lookupCounts) {
      await writeLocal({ [STORAGE_KEYS.wordLookupCounts]: result.settings.lookupCounts });
    }
    await writeLocal({
      [STORAGE_KEYS.preferencesCache]: {
        userId: session.userId,
        settings: result.settings || {},
        updatedAt: result.updatedAt || null
      },
      [STORAGE_KEYS.pendingPreferences]: {}
    });
    return result;
  }

  // src/features/vocabulary/background.ts
  var WORD_ID = /^[0-9a-f-]{36}$/i;
  var SINGLE_WORD = new RegExp("^\\p{L}[\\p{L}\\p{M}'\u2019\\-]*$", "u");
  async function pendingWords() {
    const { savedWords = [] } = await readLocal(STORAGE_KEYS.savedWords);
    const { session } = await readLocal(STORAGE_KEYS.session);
    return Array.isArray(savedWords) ? savedWords.filter((item) => !item.ownerId || item.ownerId === session?.userId) : [];
  }
  async function queueWord(item, ownerId) {
    const { savedWords = [] } = await readLocal({ [STORAGE_KEYS.savedWords]: [] });
    const entries = Array.isArray(savedWords) ? savedWords : [];
    item.ownerId = ownerId || null;
    const other = entries.filter(
      (entry) => (entry.ownerId || null) !== item.ownerId || entry.word?.toLocaleLowerCase() !== item.word.toLocaleLowerCase()
    );
    await writeLocal({ [STORAGE_KEYS.savedWords]: [item, ...other].slice(0, 500) });
  }
  async function syncPending() {
    const words = await pendingWords();
    if (!words.length) return;
    await apiRequest("/api/words", { method: "POST", body: JSON.stringify({ words }) }, true);
    const { savedWords = [] } = await readLocal({ [STORAGE_KEYS.savedWords]: [] });
    const current = Array.isArray(savedWords) ? savedWords : [];
    await writeLocal({
      [STORAGE_KEYS.savedWords]: current.filter(
        (item) => !words.some((sent) => sent.word === item.word && sent.savedAt === item.savedAt && sent.ownerId === item.ownerId)
      )
    });
  }
  function uniqueWords(groups) {
    const unique = /* @__PURE__ */ new Map();
    for (const entry of groups.flat()) {
      const key = typeof entry?.word === "string" ? entry.word.trim().toLocaleLowerCase() : "";
      if (key && !unique.has(key)) unique.set(key, entry);
    }
    return [...unique.values()];
  }
  async function highlightVocabulary(sender) {
    if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    const pending = await pendingWords();
    const { session, wordCache } = await readLocal([STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
    if (!session) return { words: uniqueWords([pending]).map((item) => item.word) };
    if (wordCache?.userId === session.userId && Date.now() - wordCache.cachedAt < 3e5) {
      return { words: uniqueWords([wordCache.words || [], pending]).map((item) => item.word) };
    }
    try {
      await syncPending();
      const result = await apiRequest("/api/words", {}, true);
      const words = Array.isArray(result.words) ? result.words : [];
      await writeLocal({
        [STORAGE_KEYS.wordCache]: { userId: session.userId, words, cachedAt: Date.now() }
      });
      return { words: uniqueWords([words, pending]).map((item) => item.word) };
    } catch {
      const { session: currentSession, wordCache: currentCache } = await readLocal([STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
      const cached = currentSession?.userId === session.userId && currentCache?.userId === session.userId && Array.isArray(currentCache.words) && Date.now() - currentCache.cachedAt < 864e5 ? currentCache.words : [];
      return { words: uniqueWords([cached, await pendingWords()]).map((item) => item.word) };
    }
  }
  async function updateWordCache(action, word, patch = {}) {
    const { session, wordCache } = await readLocal(
      [STORAGE_KEYS.session, STORAGE_KEYS.wordCache]
    );
    if (!session) return;
    const words = wordCache?.userId === session.userId && Array.isArray(wordCache.words) ? wordCache.words : [];
    const key = word.toLocaleLowerCase();
    const next = action === "remove" ? words.filter((item) => item.word?.toLocaleLowerCase() !== key) : [
      {
        ...words.find((item) => item.word?.toLocaleLowerCase() === key) || { word, context: "", url: "", savedAt: Date.now(), book: "My words" },
        ...patch
      },
      ...words.filter((item) => item.word?.toLocaleLowerCase() !== key)
    ];
    await writeLocal({ [STORAGE_KEYS.wordCache]: { userId: session.userId, words: next, cachedAt: Date.now() } });
  }
  async function broadcastHighlights() {
    if (!chrome.tabs?.query) return;
    const pending = await pendingWords();
    const { session, wordCache } = await readLocal(
      [STORAGE_KEYS.session, STORAGE_KEYS.wordCache]
    );
    const cached = session && wordCache?.userId === session.userId && Array.isArray(wordCache.words) ? wordCache.words : [];
    const words = uniqueWords([cached, pending]).map((item) => item.word);
    chrome.tabs.query({ url: ["http://*/*", "https://*/*"] }, (tabs) => {
      for (const tab of tabs || []) {
        if (typeof tab.id !== "number") continue;
        chrome.tabs.sendMessage(tab.id, { type: "refresh-highlights", words }, () => void chrome.runtime.lastError);
      }
    });
  }
  async function recordWordLookup(message, sender) {
    if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    const word = normalizeWord(message.word);
    if (!SINGLE_WORD.test(word) || word.length > 100) throw new Error("Invalid word");
    const { wordLookupCounts = {} } = await readLocal(
      { [STORAGE_KEYS.wordLookupCounts]: {} }
    );
    const key = word.toLocaleLowerCase();
    const counts = { ...wordLookupCounts, [key]: (wordLookupCounts[key] || 0) + 1 };
    while (Object.keys(counts).length > 500) delete counts[Object.keys(counts)[0]];
    await writeLocal({ [STORAGE_KEYS.wordLookupCounts]: counts });
    try {
      await syncPreferences({ lookupCounts: counts });
    } catch {
    }
    return { count: counts[key] };
  }
  async function getWordLookupCount(message, sender) {
    if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    const word = normalizeWord(message.word);
    if (!SINGLE_WORD.test(word) || word.length > 100) throw new Error("Invalid word");
    const { wordLookupCounts = {} } = await readLocal(
      { [STORAGE_KEYS.wordLookupCounts]: {} }
    );
    return { count: wordLookupCounts[word.toLocaleLowerCase()] || 0 };
  }
  async function handleVocabulary(message, sender, auth2) {
    const popup = isPopup(sender.url);
    if (message.type === "save-word") {
      if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
      const item = isRecord(message.item) ? message.item : null;
      if (!item || typeof item.word !== "string" || !item.word.trim() || item.word.length > 100 || typeof item.context !== "string" || item.context.length > 2e3) {
        throw new Error("Invalid word");
      }
      const book = typeof item.book === "string" ? item.book.trim().normalize("NFC") : "My words";
      if (!book || book.length > 60) throw new Error("Invalid book");
      const word = {
        word: item.word.trim().normalize("NFC"),
        context: item.context.trim(),
        url: sender.tab.url,
        savedAt: Date.now(),
        book
      };
      const { session } = await readLocal(STORAGE_KEYS.session);
      if (session) {
        try {
          await syncPending();
          await apiRequest("/api/words", { method: "POST", body: JSON.stringify(word) }, true);
          await updateWordCache("save", word.word, word);
          await broadcastHighlights();
          return { saved: true };
        } catch {
        }
      }
      await queueWord(word, session?.userId);
      await broadcastHighlights();
      return { saved: true, pending: true };
    }
    if (!popup && message.type !== "delete-word") throw new Error("Popup only");
    const authResult = await auth2.handle(message);
    if (authResult) return authResult;
    if (message.type === "sync-preferences") {
      if (!popup && !isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
      return syncPreferences(isRecord(message.patch) ? message.patch : null);
    }
    if (message.type === "list-words") {
      const pending = await pendingWords();
      const { session } = await readLocal(STORAGE_KEYS.session);
      if (!session) return { words: pending, online: false };
      try {
        await syncPreferences();
        await syncPending();
        const result = await apiRequest("/api/words", {}, true);
        const words = result.words;
        await writeLocal({
          [STORAGE_KEYS.wordCache]: { userId: session.userId, words, cachedAt: Date.now() }
        });
        await broadcastHighlights();
        return { words, online: true };
      } catch (error) {
        const { wordCache } = await readLocal(STORAGE_KEYS.wordCache);
        const cached = wordCache?.userId === session.userId && Date.now() - wordCache.cachedAt < 864e5 ? wordCache.words : [];
        const { session: currentSession } = await readLocal(STORAGE_KEYS.session);
        return {
          words: currentSession ? [
            ...pending,
            ...cached.filter(
              (row) => !pending.some((item) => item.word.toLocaleLowerCase() === row.word.toLocaleLowerCase())
            )
          ] : [],
          online: false,
          authExpired: !currentSession,
          error: error instanceof Error ? error.message : String(error)
        };
      }
    }
    if (message.type === "move-word") {
      const word = typeof message.word === "string" ? message.word.trim().normalize("NFC") : "";
      const book = typeof message.book === "string" ? message.book.trim().normalize("NFC") : "";
      if (!word || word.length > 100 || !book || book.length > 60) throw new Error("Invalid word or book");
      const { session } = await readLocal(STORAGE_KEYS.session);
      if (message.id && session) {
        if (typeof message.id !== "string" || !WORD_ID.test(message.id)) throw new Error("Invalid word ID");
        await apiRequest(`/api/words/${message.id}`, { method: "PATCH", body: JSON.stringify({ book }) }, true);
        await updateWordCache("save", word, { book });
      } else {
        const { savedWords = [] } = await readLocal(
          { [STORAGE_KEYS.savedWords]: [] }
        );
        const entries = Array.isArray(savedWords) ? savedWords : [];
        await writeLocal({
          [STORAGE_KEYS.savedWords]: entries.map(
            (item) => item.word?.normalize("NFC").toLocaleLowerCase() === word.toLocaleLowerCase() && (!item.ownerId || item.ownerId === session?.userId) ? { ...item, book } : item
          )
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
        const { session } = await readLocal(STORAGE_KEYS.session);
        if (session) {
          await syncPending();
          const result = await apiRequest("/api/words", {}, true);
          const matches = (result.words || []).filter((item) => item.word?.normalize("NFC").toLocaleLowerCase() === key);
          for (const item of matches) {
            if (!item.id || !WORD_ID.test(item.id)) throw new Error("Invalid word ID");
            await apiRequest(`/api/words/${item.id}`, { method: "DELETE" }, true);
          }
          await updateWordCache("remove", word);
        }
        const { savedWords = [] } = await readLocal(
          { [STORAGE_KEYS.savedWords]: [] }
        );
        const entries = Array.isArray(savedWords) ? savedWords : [];
        await writeLocal({
          [STORAGE_KEYS.savedWords]: entries.filter(
            (item) => item.word?.normalize("NFC").toLocaleLowerCase() !== key || item.ownerId && item.ownerId !== session?.userId
          )
        });
      }
      await broadcastHighlights();
      return { ok: true };
    }
    throw new Error("Unsupported message");
  }
  function normalizeWord(value) {
    return typeof value === "string" ? value.trim().normalize("NFC") : "";
  }
  function isWebPage(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url);
  }
  function isPopup(url) {
    return url === chrome.runtime.getURL("popup.html") || url === chrome.runtime.getURL("vocabulary.html");
  }

  // src/features/dictionary/background.ts
  async function fetchDictionaryEntry(word) {
    const result = await apiRequest("/api/dictionary", {
      method: "POST",
      body: JSON.stringify({ word })
    });
    const data = result.entry ? [result.entry] : [];
    if (!data.length) return null;
    let phonetic = "";
    const pronunciations = {};
    const definitions = [];
    for (const entry of data) {
      if (!phonetic && typeof entry.phonetic === "string") phonetic = normalizePhonetic(entry.phonetic);
      for (const item of Array.isArray(entry.phonetics) ? entry.phonetics : []) {
        if (!item || typeof item !== "object") continue;
        const phoneticItem = item;
        const text = normalizePhonetic(phoneticItem.text);
        const audio = safePronunciationAudio(phoneticItem.audio);
        const accent = pronunciationAccentFromAudio(audio);
        if (!phonetic && text) phonetic = text;
        if (accent && !pronunciations[accent] && (text || audio)) {
          pronunciations[accent] = { phonetic: text, audio, accent };
        }
      }
      for (const meaning of Array.isArray(entry.meanings) ? entry.meanings : []) {
        if (!meaning || typeof meaning !== "object") continue;
        const meaningRecord = meaning;
        for (const item of Array.isArray(meaningRecord.definitions) ? meaningRecord.definitions : []) {
          if (!item || typeof item !== "object") continue;
          const definition = item;
          if (!definition.definition) continue;
          definitions.push({
            partOfSpeech: typeof meaningRecord.partOfSpeech === "string" ? meaningRecord.partOfSpeech : "",
            definition: String(definition.definition).slice(0, 500),
            example: typeof definition.example === "string" ? definition.example.slice(0, 300) : ""
          });
          if (definitions.length >= 3) return { phonetic, pronunciations, definitions };
        }
      }
    }
    return { phonetic, pronunciations, definitions };
  }
  function normalizePhonetic(value) {
    return typeof value === "string" ? value.trim().replace(/^\/+|\/+$/g, "").slice(0, 80) : "";
  }
  function safePronunciationAudio(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      const url = new URL(value.startsWith("//") ? `https:${value}` : value);
      const apiHost = new URL(API_BASE_URL).hostname;
      return url.protocol === "https:" && url.hostname === apiHost ? url.href : "";
    } catch {
      return "";
    }
  }
  function pronunciationAccentFromAudio(audio) {
    if (/(?:^|[-_/])us(?:[-_.?/]|$)/i.test(audio)) return "US";
    if (/(?:^|[-_/])(?:uk|gb)(?:[-_.?/]|$)/i.test(audio)) return "UK";
    return "";
  }

  // src/features/translation/background.ts
  var LANGUAGES = /* @__PURE__ */ new Set(["vi", "en", "ja", "ko", "fr", "es", "de"]);
  var TRANSLATION_ENGINES = /* @__PURE__ */ new Set(["google", "mymemory"]);
  var CACHE_TTL_MS = 5 * 60 * 1e3;
  function createTranslationService() {
    const cache = /* @__PURE__ */ new Map();
    const translate = async (source, sourceLanguage, language, preferredEngine = "google") => {
      if (sourceLanguage === language) return source;
      const result = await apiRequest("/api/translate", {
        method: "POST",
        body: JSON.stringify({
          text: source,
          sourceLanguage,
          targetLanguage: language,
          engine: normalizeTranslationEngine(preferredEngine)
        })
      });
      if (!result.translation) throw new Error("Translation unavailable");
      return String(result.translation);
    };
    const lookupWord = async (message, sender) => {
      const popup = isPopup2(sender.url);
      if (!popup && !isWebPage2(sender.tab?.url)) throw new Error("Unsupported page");
      const word = typeof message.word === "string" ? message.word.trim().normalize("NFC") : "";
      const sourceLanguage = message.sourceLanguage;
      const language = message.language;
      const engine = normalizeTranslationEngine(message.engine);
      const singleWord = new RegExp("^\\p{L}[\\p{L}\\p{M}'\u2019\\-]*$", "u").test(word);
      const validPhrase = popup && /^[\p{L}\p{M}\p{N}\s'’.,!?\-]+$/u.test(word);
      if (!word || word.length > 100 || !singleWord && !validPhrase || typeof sourceLanguage !== "string" || !LANGUAGES.has(sourceLanguage) || typeof language !== "string" || !LANGUAGES.has(language)) {
        throw new Error("Invalid word or language");
      }
      const [translationResult, dictionaryResult] = await Promise.allSettled([
        translate(word, sourceLanguage, language, engine),
        singleWord && sourceLanguage === "en" ? fetchDictionaryEntry(word) : Promise.resolve(null)
      ]);
      const entry = dictionaryResult.status === "fulfilled" ? dictionaryResult.value : null;
      const translation2 = translationResult.status === "fulfilled" ? translationResult.value : "";
      if (!entry && !translation2) throw new Error("Lookup unavailable. Check your connection and try again.");
      return {
        translation: translation2,
        phonetic: entry?.phonetic || "",
        pronunciations: entry?.pronunciations || {},
        definitions: entry?.definitions || [],
        dictionaryUnavailable: singleWord && sourceLanguage === "en" ? dictionaryResult.status === "rejected" : null
      };
    };
    const translateSelection = async (message, sender) => {
      if (!isWebPage2(sender.tab?.url)) throw new Error("Unsupported page");
      const text = typeof message.text === "string" ? message.text.trim().normalize("NFC") : "";
      const sourceLanguage = message.sourceLanguage;
      const language = message.language;
      const engine = normalizeTranslationEngine(message.engine);
      if (!text || text.length > 1e3 || typeof sourceLanguage !== "string" || !LANGUAGES.has(sourceLanguage) || typeof language !== "string" || !LANGUAGES.has(language)) {
        throw new Error("Select up to 1,000 characters and check the language settings.");
      }
      const singleWord = new RegExp("^\\p{L}[\\p{L}\\p{M}'\u2019\\-]*$", "u").test(text);
      const [translationResult, dictionaryResult] = await Promise.allSettled([
        translate(text, sourceLanguage, language, engine),
        singleWord && sourceLanguage === "en" ? fetchDictionaryEntry(text) : Promise.resolve(null)
      ]);
      const entry = dictionaryResult.status === "fulfilled" ? dictionaryResult.value : null;
      const translation2 = translationResult.status === "fulfilled" ? translationResult.value : "";
      if (!entry && !translation2) throw new Error("Translation unavailable. Check your connection and try again.");
      return {
        translation: translation2,
        phonetic: entry?.phonetic || "",
        pronunciations: entry?.pronunciations || {},
        definitions: entry?.definitions || [],
        dictionaryUnavailable: singleWord && sourceLanguage === "en" ? dictionaryResult.status === "rejected" : null
      };
    };
    const translateCaption = async (message, sender) => {
      if (!sender.tab?.url?.startsWith("https://www.youtube.com/")) throw new Error("Unsupported page");
      const source = typeof message.source === "string" ? message.source.trim() : "";
      const sourceLanguage = message.sourceLanguage;
      const language = message.language;
      const engine = normalizeTranslationEngine(message.engine);
      if (!source || source.length > 2e3 || typeof language !== "string" || !LANGUAGES.has(language) || typeof sourceLanguage !== "string" || !LANGUAGES.has(sourceLanguage)) {
        throw new Error("Invalid caption or language");
      }
      const key = `${engine}:${sourceLanguage}:${language}:${source}`;
      const cached = cache.get(key);
      if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) return { translation: cached.translation };
      if (cached) cache.delete(key);
      const translation2 = await translate(source, sourceLanguage, language, engine);
      if (cache.size >= 300) cache.delete(cache.keys().next().value);
      cache.set(key, { translation: translation2, cachedAt: Date.now() });
      return { translation: translation2 };
    };
    return { lookupWord, translateSelection, translateCaption };
  }
  function normalizeTranslationEngine(engine) {
    return typeof engine === "string" && TRANSLATION_ENGINES.has(engine) ? engine : "google";
  }
  function isPopup2(url) {
    return url === chrome.runtime.getURL("popup.html") || url === chrome.runtime.getURL("vocabulary.html");
  }
  function isWebPage2(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url);
  }

  // src/background/index.ts
  chrome.storage?.local?.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
  var translation = createTranslationService();
  var auth = createAuthService({
    syncPending,
    syncPreferences,
    broadcastHighlights
  });
  chrome.runtime.onMessage.addListener((rawMessage, sender, sendResponse) => {
    if (!isRecord(rawMessage)) return;
    const message = rawMessage;
    if (message.type === "open-caption-word") {
      const word = typeof message.word === "string" ? message.word.trim().normalize("NFC") : "";
      const context = typeof message.context === "string" ? message.context.trim().slice(0, 2e3) : "";
      const rect = message.rect;
      if (!sender.tab?.url?.startsWith("https://www.youtube.com/") || !Number.isInteger(sender.tab.id) || !new RegExp("^\\p{L}[\\p{L}\\p{M}'\u2019\\-]*$", "u").test(word) || word.length > 100 || !isRecord(rect) || ![rect.left, rect.top, rect.bottom, rect.width].every((value) => typeof value === "number" && Number.isFinite(value))) {
        sendResponse({ error: "Invalid caption word" });
        return;
      }
      chrome.tabs.sendMessage(sender.tab.id, { type: "open-word-card", word, context, rect }, (response) => {
        sendResponse(chrome.runtime.lastError ? { error: "Word card unavailable. Reload this page." } : isRecord(response) ? response : { ok: true });
      });
      return true;
    }
    const route = async () => {
      if (message.type === "get-highlight-words") return highlightVocabulary(sender);
      if (message.type === "translate-selection") return translation.translateSelection(message, sender);
      if (message.type === "lookup-word") return translation.lookupWord(message, sender);
      if (message.type === "record-word-lookup") return recordWordLookup(message, sender);
      if (message.type === "get-word-lookup-count") return getWordLookupCount(message, sender);
      if (message.type === "translate-caption") return translation.translateCaption(message, sender);
      if (["save-word", "auth-state", "sign-in", "sign-up", "sign-out", "sync-preferences", "list-words", "delete-word", "move-word"].includes(String(message.type))) {
        return handleVocabulary(message, sender, auth);
      }
      return null;
    };
    if (message.type === "translate-caption") {
      route().then(sendResponse).catch((error) => {
        const messageText = errorMessage(error);
        sendResponse({
          error: messageText === "Unsupported page" || messageText === "Invalid caption or language" ? messageText : "Translation unavailable"
        });
      });
      return true;
    }
    if (![
      "get-highlight-words",
      "translate-selection",
      "lookup-word",
      "record-word-lookup",
      "get-word-lookup-count",
      "save-word",
      "auth-state",
      "sign-in",
      "sign-up",
      "sign-out",
      "sync-preferences",
      "list-words",
      "delete-word",
      "move-word"
    ].includes(String(message.type))) return;
    route().then((result) => {
      if (result) sendResponse(result);
    }).catch((error) => sendResponse({ error: errorMessage(error) }));
    return true;
  });
})();
