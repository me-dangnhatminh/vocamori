'use client';

import {
  assignSessionModes,
  DEFAULT_PREFERENCES,
  DEFAULT_RECALL_SETTINGS,
  REVIEW_GRADES,
  REVIEW_GRADE_LABELS,
  reviewInterval,
  parseReviewSchedule,
  isWordDue,
  maskWordInContext,
  createUuidV4,
  formatPhonetic,
  getLanguageOptions,
  isSelectableLanguageCode,
  matchesSavedWordQuery,
  recallQueue,
  resolveSpeechLocale,
  SUPPORTED_LANGUAGES,
  translationModel,
  vocabularyIdentity,
  confirmsWordSave,
  wordCounts,
  senseFields,
  visibleSenses,
  type DictionarySense,
  type RecallMode,
  type RecallSettings,
  type ReviewGrade as Grade,
  type SavedSentence,
  type SavedWord,
} from '@vocamori/shared';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  Search,
  Settings2,
  Star,
  Sun,
  Trash2,
  Volume2,
  X,
  Pencil,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReviewClock } from './useReviewClock';
import { useLearningCenter } from './LearningCenterContext';
import { StudySummary, type StudyResult } from './StudySummary';
import { SavedSentencesLibrary } from './SavedSentencesLibrary';
import { loadSavedSentences } from '../vocabulary/load-sentences';
import { loadSavedWords, loadWordsPage } from '../vocabulary/load-words';
import { WebSenses } from '../dictionary/WebSenses';
import { lookupBilingual, resetLookupSession, lookupDictionary } from '../dictionary/client';
import { Input, Select, Text, useTheme } from '@vocamori/ui';
import { ReviewGradeControls } from '@vocamori/learning-ui/practice';
import { createRecallSettingsStore } from '../preferences/recall-settings-storage';
import { forgetReview, interruptedReview, rememberReview, type ReviewAttempt } from './interrupted-review';
import { buildQuizQuestion } from './quiz';
import { useModalFocus } from './useModalFocus';
import { LanguagePicker } from './LanguagePicker';
import { useUndoDeletion } from '../vocabulary/UndoDeletionProvider';
import { deletedWordNotice, readDeletionId } from '../vocabulary/deleted-word';
import { moveWordBatches } from '../vocabulary/move-batch';
import { t, translateFixedUi, type UiLanguage } from '@vocamori/shared/i18n';
import '@vocamori/ui/styles.css';
import './recall-deck.css';

type Deck = { name: string; wordCount: number };
type View = 'library' | 'detail' | 'study';
type Tab = 'overview' | 'setup' | 'activity' | 'details';
type Session = {
  scope: { kind: 'deck'; name: string } | { kind: 'all-due' };
  cards: SavedWord[];
  modes: RecallMode[];
  results: StudyResult[];
  settings: RecallSettings;
};
type DeckQuery = { deck: string; q: string; status: string };
type PendingReview = ReviewAttempt & {
  failure?: 'sign-in' | 'missing' | 'rejected' | 'retry';
};
type ReviewEvent = { id: string; wordId: string; word: string; deck: string; grade: Grade; reviewedAt: string };

const languageName = (code?: string) =>
  SUPPORTED_LANGUAGES.find((language) => language.code === code)?.label || code || 'Source';

function formatDate(timestamp: number | undefined, language: UiLanguage) {
  return timestamp
    ? new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(timestamp)
    : '—';
}

function status(word: SavedWord) {
  if (!word.srs || word.srs.stage === 'new') return 'New';
  if (word.srs.stage === 'learning') return 'Learning';
  if (isWordDue(word)) return 'Due';
  return word.srs.stage === 'mastered' ? 'Mastered' : 'Review';
}

function sameWord(a: string, b: string) {
  return a.trim().normalize('NFC').toLocaleLowerCase() === b.trim().normalize('NFC').toLocaleLowerCase();
}

function deckSettings(settings: Record<string, RecallSettings>, name: string): RecallSettings | undefined {
  return Object.hasOwn(settings, name) ? settings[name] : undefined;
}

function Choice<T extends string | number>({
  name,
  value,
  selected,
  title,
  note,
  onSelect,
}: {
  name: string;
  value: T;
  selected: boolean;
  title: string;
  note: string;
  onSelect: (value: T) => void;
}) {
  const { uiLanguage } = useLearningCenter();
  return (
    <label className={`rd-choice${selected ? ' selected' : ''}`}>
      <input type="radio" name={name} value={value} checked={selected} onChange={() => onSelect(value)} />
      <span>
        <strong>{translateFixedUi(title, uiLanguage)}</strong>
        <small>{translateFixedUi(note, uiLanguage)}</small>
      </span>
    </label>
  );
}

export function RecallDeckWorkspace() {
  const { user } = useLearningCenter();
  return <RecallDeckWorkspaceContent key={user?.id || 'anonymous'} />;
}

function RecallDeckWorkspaceContent() {
  const router = useRouter();
  const { user, ready, getAccessToken, signOut, signingOut, preferences, updatePreferences, uiLanguage } =
    useLearningCenter();
  const { theme, setTheme } = useTheme();
  const isLightTheme = theme === 'light';
  const themeLabel = t(uiLanguage, isLightTheme ? 'switchToDarkTheme' : 'switchToLightTheme');
  const undoDeletion = useUndoDeletion();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const copy = (en: string, vi: string) => (uiLanguage === 'vi' ? vi : en);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [storedWords, setWords] = useState<SavedWord[]>([]);
  const [wordsNextCursor, setWordsNextCursor] = useState<string | null>(null);
  const [deckCursor, setDeckCursor] = useState<{ query: DeckQuery; next: string | null } | null>(null);
  const deckRequest = useRef<AbortController | null>(null);
  const [loadingMoreWords, setLoadingMoreWords] = useState(false);
  const [storedSentences, setSentences] = useState<SavedSentence[]>([]);
  const pendingDeckCounts = new Map<string, number>();
  const words = storedWords.filter((word) => {
    if (!undoDeletion.isPending('words', word.id)) return true;
    pendingDeckCounts.set(word.deck, (pendingDeckCounts.get(word.deck) ?? 0) + 1);
    return false;
  });
  const sentences = storedSentences.filter((sentence) => !undoDeletion.isPending('sentences', sentence.id));
  const [libraryTab, setLibraryTab] = useState<'decks' | 'sentences'>('decks');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [sentenceStatus, setSentenceStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [sentenceAttempt, setSentenceAttempt] = useState(0);
  const [filterFailed, setFilterFailed] = useState(false);
  const [filterAttempt, setFilterAttempt] = useState(0);
  const sidebarRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const focusTarget = useRef<'main' | 'panel' | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const committedWordIds = useRef(new Set<string>());
  const [wordForNewDeck, setWordForNewDeck] = useState<SavedWord | null>(null);
  const [view, setView] = useState<View>('library');
  const [deckName, setDeckName] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const [sideOpen, setSideOpen] = useState(true);
  const [sideWidth, setSideWidth] = useState(36);
  const [deckSearch, setDeckSearch] = useState('');
  const [deckSort, setDeckSort] = useState('name');
  const [deckPage, setDeckPage] = useState(1);
  const [wordSearch, setWordSearch] = useState('');
  const [wordFilter, setWordFilter] = useState('all');
  const deckQuery = useMemo(
    () => ({ deck: deckName, q: wordSearch.trim(), status: wordFilter }),
    [deckName, wordSearch, wordFilter],
  );
  const deckNextCursor = deckCursor?.query === deckQuery ? deckCursor.next : null;
  const [wordSort, setWordSort] = useState('saved');
  const [wordPage, setWordPage] = useState(1);
  const [settingsByDeck, setSettingsByDeck] = useState<Record<string, RecallSettings>>({});
  const settingsValues = useRef<Record<string, RecallSettings>>({});
  const settingsStore = useRef<ReturnType<typeof createRecallSettingsStore> | null>(null);
  const settingsToken = useRef(getAccessToken);
  settingsToken.current = getAccessToken;
  const [settingsSyncError, setSettingsSyncError] = useState(false);
  const [settingsStorageUnavailable, setSettingsStorageUnavailable] = useState(false);
  const [customLimitDraft, setCustomLimitDraft] = useState<{ deck: string; value: string } | null>(null);
  const [selectedWordIds, setSelectedWordIds] = useState<Set<string>>(() => new Set());
  const [batchTargetDeck, setBatchTargetDeck] = useState('');
  const lastSelectedWord = useRef<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [checked, setChecked] = useState(false);
  const [answer, setAnswer] = useState('');
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [meaningLoading, setMeaningLoading] = useState('');
  const [meaningError, setMeaningError] = useState('');
  const [quiz, setQuiz] = useState<{ wordId: string; correct: string; choices: string[] } | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizRetry, setQuizRetry] = useState(0);
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const submittingReview = useRef(false);
  useEffect(() => {
    if (!user?.id) return;
    const attempt = interruptedReview(user.id);
    if (attempt) setPendingReview({ ...attempt, failure: 'retry' });
  }, [user?.id]);
  const recoveringReview = !session && pendingReview;
  const [reviewHistory, setReviewHistory] = useState<ReviewEvent[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [modal, setModal] = useState<'deck' | 'word' | 'edit-word' | 'rename' | null>(null);
  const [editingWord, setEditingWord] = useState<SavedWord | null>(null);
  const [formName, setFormName] = useState('');
  const [formContext, setFormContext] = useState('');
  const [formTranslation, setFormTranslation] = useState('');
  const [formPhonetic, setFormPhonetic] = useState('');
  const [formPartOfSpeech, setFormPartOfSpeech] = useState('');
  useEffect(() => resetLookupSession(user?.id), [user?.id]);
  const [formSenses, setFormSenses] = useState<DictionarySense[]>([]);
  const [selectedSense, setSelectedSense] = useState<DictionarySense>();
  const [formLemma, setFormLemma] = useState('');
  const [autoFillBusy, setAutoFillBusy] = useState(false);
  const [autoFillError, setAutoFillError] = useState('');
  const [autoFillRetry, setAutoFillRetry] = useState(0);
  const autoFillDirty = useRef({ translation: false, context: false, phonetic: false, partOfSpeech: false });
  const vocabInput = useRef<HTMLInputElement>(null);
  const [formSourceLanguage, setFormSourceLanguage] = useState(DEFAULT_PREFERENCES.sourceLanguage);
  const [formTargetLanguage, setFormTargetLanguage] = useState(DEFAULT_PREFERENCES.targetLanguage);
  const [deletionConflict, setDeletionConflict] = useState<{
    identity: string;
    deletionId: string;
    addAnother: boolean;
  } | null>(null);
  const formIdentity =
    modal === 'word'
      ? vocabularyIdentity({
          word: formName,
          lemma: formLemma.trim() || formName,
          partOfSpeech: formPartOfSpeech.trim() || 'unknown',
          sourceLanguage: formSourceLanguage,
          targetLanguage: formTargetLanguage,
        })
      : null;
  const confirmation = deletionConflict?.identity === formIdentity ? deletionConflict : null;
  useEffect(() => {
    if (deletionConflict && !confirmation) setDeletionConflict(null);
  }, [deletionConflict, confirmation]);
  const [requestedDeckApplied, setRequestedDeckApplied] = useState(false);
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const requestedDueApplied = useRef(false);
  const answerInput = useRef<HTMLInputElement>(null);
  const deckDialog = useRef<HTMLDialogElement>(null);
  const deckDeleteTrigger = useRef<HTMLButtonElement | null>(null);
  const batchDeleteDialog = useRef<HTMLDialogElement>(null);
  const batchDeleteTrigger = useRef<HTMLButtonElement | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const adjustDeckWordCount = useCallback((from: string, to?: string) => {
    if (from === to) return;
    setDecks((previous) =>
      previous.map((deck) => {
        if (deck.name === from) return { ...deck, wordCount: Math.max(0, deck.wordCount - 1) };
        if (deck.name === to) return { ...deck, wordCount: deck.wordCount + 1 };
        return deck;
      }),
    );
  }, []);

  useEffect(() => {
    const onCommitted = (event: Event) => {
      const detail = (event as CustomEvent<{ owner: string; kind: string; id: string }>).detail;
      if (detail?.owner !== user?.id) return;
      if (detail.kind === 'words') {
        const deletedWord = storedWords.find((word) => word.id === detail.id);
        if (deletedWord && !committedWordIds.current.has(detail.id)) {
          committedWordIds.current.add(detail.id);
          adjustDeckWordCount(deletedWord.deck);
        }
        setWords((items) => items.filter((item) => item.id !== detail.id));
      }
      if (detail.kind === 'sentences') setSentences((items) => items.filter((item) => item.id !== detail.id));
    };
    window.addEventListener('vocamori-deletion-committed', onCommitted);
    return () => window.removeEventListener('vocamori-deletion-committed', onCommitted);
  }, [adjustDeckWordCount, storedWords, user?.id]);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !mobileMenu.current?.contains(event.target) && mobileMenu.current)
        mobileMenu.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && mobileMenu.current?.open) {
        mobileMenu.current.open = false;
        mobileMenu.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  useEffect(() => {
    if (!modal) {
      const { sourceLanguage, targetLanguage } = preferences;
      const source = isSelectableLanguageCode(sourceLanguage) ? sourceLanguage : targetLanguage === 'en' ? 'vi' : 'en';
      const target =
        isSelectableLanguageCode(targetLanguage) && targetLanguage !== source
          ? targetLanguage
          : source === 'en'
            ? 'vi'
            : 'en';
      setFormSourceLanguage(source);
      setFormTargetLanguage(target);
      autoFillDirty.current = { translation: false, context: false, phonetic: false, partOfSpeech: false };
      setFormPhonetic('');
      setFormPartOfSpeech('');
      setFormLemma('');
    }
  }, [modal, preferences.sourceLanguage, preferences.targetLanguage]);

  useEffect(() => {
    if (modal !== 'word') return;
    setFormSenses([]);
    setSelectedSense(undefined);
    const word = formName.trim();
    const controller = new AbortController();
    if (!autoFillDirty.current.translation) setFormTranslation('');
    if (!autoFillDirty.current.context) setFormContext('');
    if (!autoFillDirty.current.phonetic) setFormPhonetic('');
    if (!autoFillDirty.current.partOfSpeech) setFormPartOfSpeech('');
    setFormLemma('');
    setAutoFillError('');
    if (!word || !user) {
      setAutoFillBusy(false);
      return () => controller.abort();
    }
    const timer = window.setTimeout(() => {
      setAutoFillBusy(true);
      void (async () => {
        const token = preferences.translationEngine === 'siliconflow' ? await getAccessToken().catch(() => null) : null;
        if (controller.signal.aborted) return;
        const result = await lookupBilingual(
          {
            word,
            sourceLanguage: formSourceLanguage,
            targetLanguage: formTargetLanguage,
            owner: user.id,
            engine: preferences.translationEngine,
            ...translationModel(preferences.translationEngine, preferences.siliconflowModel),
            token,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (result) {
          const { entry, translation, senses } = result;
          const first = visibleSenses(senses)[0];
          setFormSenses(senses);
          if (!autoFillDirty.current.translation) {
            setSelectedSense(first);
            setFormTranslation(translation.slice(0, 500));
            setFormLemma(first?.lemma || (!first && entry?.lemma) || '');
            if (!autoFillDirty.current.partOfSpeech)
              setFormPartOfSpeech(first ? senseFields(first, word).partOfSpeech : entry?.partOfSpeech || '');
          }
          if (entry && !autoFillDirty.current.phonetic) setFormPhonetic(formatPhonetic(entry.phonetic));
          if (entry && !autoFillDirty.current.context) setFormContext(entry.example);
          if (result.partial) setAutoFillError('Some suggestions are unavailable. You can continue manually.');
          return;
        }
        const translate = fetch('/api/translate', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({
            text: word,
            sourceLanguage: formSourceLanguage,
            targetLanguage: formTargetLanguage,
            engine: preferences.translationEngine,
            ...translationModel(preferences.translationEngine, preferences.siliconflowModel),
          }),
          signal: controller.signal,
        }).then(async (response) => (response.ok ? ((await response.json()) as { translation?: string }) : null));
        const dictionary =
          formSourceLanguage === 'en' && /^\p{L}[\p{L}\p{M}'’\-]*$/u.test(word)
            ? lookupDictionary(word, controller.signal)
            : Promise.resolve(null);
        const [translated, defined] = await Promise.allSettled([translate, dictionary]);
        if (controller.signal.aborted) return;
        if (translated.status === 'rejected' || !translated.value || defined.status === 'rejected')
          setAutoFillError('Some suggestions are unavailable. You can continue manually.');
        if (translated.status === 'fulfilled' && translated.value?.translation && !autoFillDirty.current.translation)
          setFormTranslation(translated.value.translation.slice(0, 500));
        if (defined.status === 'fulfilled' && defined.value?.entry) {
          const entry = defined.value.entry;
          if (!autoFillDirty.current.phonetic) setFormPhonetic(formatPhonetic(entry.phonetic));
          if (!autoFillDirty.current.partOfSpeech) setFormPartOfSpeech(entry.partOfSpeech);
          if (!autoFillDirty.current.context) setFormContext(entry.example);
          setFormLemma(entry.lemma || '');
        }
      })()
        .catch(() => {
          if (!controller.signal.aborted)
            setAutoFillError('Some suggestions are unavailable. You can continue manually.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setAutoFillBusy(false);
        });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    modal,
    formName,
    formSourceLanguage,
    formTargetLanguage,
    preferences.translationEngine,
    preferences.siliconflowModel,
    getAccessToken,
    user?.id,
    autoFillRetry,
  ]);

  useEffect(() => {
    if (ready && !user) router.replace('/');
  }, [ready, router, user]);
  useEffect(() => {
    if (!ready || !user || view === 'library' || tab !== 'activity' || !deckName) return;
    let active = true;
    setReviewHistory([]);
    setHistoryLoading(true);
    setHistoryError(false);
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) throw new Error('Sign in required');
        const params = new URLSearchParams({ limit: '30', deck: deckName });
        const response = await fetch(`/api/reviews?${params}`, { headers: { Authorization: `Bearer ${token}` } });
        const data = (await response.json()) as { reviews?: ReviewEvent[] };
        if (!response.ok || !Array.isArray(data.reviews)) throw new Error('Review unavailable');
        if (active) setReviewHistory(data.reviews);
      } catch {
        if (active) setHistoryError(true);
      } finally {
        if (active) setHistoryLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [ready, user, view, tab, deckName, getAccessToken, historyVersion]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'sentences') setLibraryTab('sentences');
  }, []);
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    try {
      const store = createRecallSettingsStore({
        ownerId: user.id,
        storage: window.localStorage,
        getToken: () => settingsToken.current(),
        isCurrent: () => active,
        fetch: (input, init) => fetch(input, init),
        notify: () => {
          if (active) {
            const current = store.read();
            settingsValues.current = current;
            setSettingsByDeck(current);
          }
        },
        withLock: async (name: string, task: () => Promise<void>) => {
          // Without a cross-tab lock, an older request can arrive after a newer
          // one and overwrite it. Keep changes pending until a safe retry.
          if (!navigator.locks) throw new Error('Study settings require cross-tab locking');
          await navigator.locks.request(name, task);
        },
      });
      settingsStore.current = store;
      settingsValues.current = store.read();
      setSettingsByDeck(settingsValues.current);
      const sync = () =>
        void store
          .synchronize()
          .then(() => {
            if (active) setSettingsSyncError(false);
          })
          .catch(() => {
            if (active) setSettingsSyncError(true);
          });
      const storageChanged = (event: StorageEvent) => {
        if (event.storageArea !== window.localStorage || (event.key && !event.key.startsWith(store.prefix))) return;
        settingsValues.current = store.read();
        setSettingsByDeck(settingsValues.current);
        sync();
      };
      window.addEventListener('online', sync);
      window.addEventListener('focus', sync);
      window.addEventListener('storage', storageChanged);
      sync();
      return () => {
        active = false;
        settingsStore.current = null;
        window.removeEventListener('online', sync);
        window.removeEventListener('focus', sync);
        window.removeEventListener('storage', storageChanged);
      };
    } catch {
      setSettingsStorageUnavailable(true);
      return () => {
        active = false;
        settingsStore.current = null;
      };
    }
  }, [user?.id]);

  // A request started before a deletion can finish after its Undo window closes.
  const keepWord = useCallback((word: SavedWord) => !word.id || !committedWordIds.current.has(word.id), []);

  const loadData = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) throw new Error('Sign in again to load your vocabulary.');
    const headers = { Authorization: `Bearer ${token}` };
    const [deckResponse, firstPage] = await Promise.all([
      fetch('/api/decks', { headers }),
      loadWordsPage(headers, { limit: 100 }),
    ]);
    const deckResult = (await deckResponse.json()) as { decks?: Deck[]; error?: string };
    if (!deckResponse.ok || !Array.isArray(deckResult.decks))
      throw new Error(deckResult.error || 'Unable to load decks.');
    if (!mounted.current) return;
    setDecks(deckResult.decks);
    setWords(firstPage.words.filter(keepWord));
    setWordsNextCursor(firstPage.nextCursor);
    setDeckCursor(null);
    setDataVersion((version) => version + 1);
  }, [getAccessToken, keepWord]);

  const mergeUniqueWords = useCallback((existing: SavedWord[], incoming: SavedWord[]) => {
    const byId = new Map<string, SavedWord>();
    for (const item of existing) byId.set(item.id || `${item.word}:${item.savedAt}`, item);
    for (const item of incoming) byId.set(item.id || `${item.word}:${item.savedAt}`, item);
    return [...byId.values()];
  }, []);

  useEffect(() => {
    if (!ready || !user || !dataVersion || view !== 'detail' || !deckQuery.deck) return;
    setFilterFailed(false);
    if (!wordsNextCursor && !deckQuery.q && deckQuery.status === 'all') return;
    const controller = new AbortController();
    deckRequest.current = controller;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const token = await getAccessToken();
          if (!token) throw new Error('Sign in required.');
          if (controller.signal.aborted) return;
          const page = await loadWordsPage(
            { Authorization: `Bearer ${token}` },
            { ...deckQuery, limit: 100, signal: controller.signal },
          );
          if (!mounted.current || controller.signal.aborted) return;
          const items = page.words.filter(keepWord);
          setWords((previous) => mergeUniqueWords(previous, items));
          setDeckCursor({ query: deckQuery, next: page.nextCursor });
        } catch {
          if (mounted.current && !controller.signal.aborted) setFilterFailed(true);
        }
      })();
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    ready,
    user,
    dataVersion,
    view,
    deckQuery,
    wordsNextCursor,
    getAccessToken,
    keepWord,
    mergeUniqueWords,
    filterAttempt,
  ]);

  const loadMoreWords = useCallback(async () => {
    const signal = deckRequest.current?.signal;
    if (!deckNextCursor || !signal || signal.aborted || loadingMoreWords) return;
    setLoadingMoreWords(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const page = await loadWordsPage(
        { Authorization: `Bearer ${token}` },
        { ...deckQuery, limit: 100, cursor: deckNextCursor, signal },
      );
      if (!mounted.current || signal.aborted) return;
      const items = page.words.filter(keepWord);
      setWords((previous) => mergeUniqueWords(previous, items));
      setDeckCursor({ query: deckQuery, next: page.nextCursor });
    } catch (failure) {
      if (mounted.current && !signal.aborted)
        setError(failure instanceof Error ? failure.message : 'Unable to load more words.');
    } finally {
      if (mounted.current) setLoadingMoreWords(false);
    }
  }, [deckNextCursor, loadingMoreWords, getAccessToken, deckQuery, keepWord, mergeUniqueWords]);

  useEffect(() => {
    let active = true;
    const onRestored = (event: Event) => {
      const detail = (event as CustomEvent<{ owner: string; kind: string }>).detail;
      if (!detail || detail.owner !== user?.id) return;
      if (detail.kind === 'sentences') setSentenceAttempt((attempt) => attempt + 1);
      else
        void loadData().catch(() => {
          if (active) setError('Unable to refresh vocabulary.');
        });
    };
    window.addEventListener('vocamori-deletion-superseded', onRestored);
    return () => {
      active = false;
      window.removeEventListener('vocamori-deletion-superseded', onRestored);
    };
  }, [loadData, user?.id]);

  useEffect(() => {
    if (!ready || !user) return;
    let active = true;
    setLoading(true);
    setLoadError('');
    void loadData()
      .catch((failure) => {
        if (active) setLoadError(failure instanceof Error ? failure.message : 'Unable to load vocabulary.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadData, ready, user, loadAttempt]);

  useEffect(() => {
    if (!ready || !user || libraryTab !== 'sentences' || view !== 'library') return;
    const controller = new AbortController();
    setSentenceStatus('loading');
    void (async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required');
      if (controller.signal.aborted) return;
      const items = await loadSavedSentences({ Authorization: `Bearer ${token}` }, controller.signal);
      if (!controller.signal.aborted) {
        setSentences(items);
        setSentenceStatus('ready');
      }
    })().catch(() => {
      if (!controller.signal.aborted) setSentenceStatus('failed');
    });
    return () => controller.abort();
  }, [ready, user, libraryTab, view, getAccessToken, sentenceAttempt]);

  useEffect(() => {
    const target =
      focusTarget.current === 'main' ? mainRef.current : focusTarget.current === 'panel' ? sidebarRef.current : null;
    if (!target) return;
    focusTarget.current = null;
    const focus = target.querySelector<HTMLElement>(target === mainRef.current ? 'h1' : '[aria-selected="true"]');
    focus?.focus({ preventScroll: true });
    (focus || target).scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }, [view, tab, sideOpen, session?.results.length]);

  useEffect(() => {
    if (loading || !decks.length || requestedDeckApplied) return;
    const requested = new URLSearchParams(window.location.search).get('deck');
    if (requested && decks.some((deck) => deck.name === requested)) {
      setDeckName(requested);
      setView('detail');
    }
    setRequestedDeckApplied(true);
  }, [loading, decks, requestedDeckApplied]);

  const selectedWords = useMemo(() => words.filter((word) => word.deck === deckName), [words, deckName]);
  const visibleDeckCounts = words.reduce(
    (counts, word) => counts.set(word.deck, (counts.get(word.deck) || 0) + 1),
    new Map<string, number>(),
  );
  const reviewTime = useReviewClock(words);
  const allCounts = wordCounts(words, reviewTime);
  const deckCounts = wordCounts(selectedWords, reviewTime);
  function totalDeckWords(deck: Deck) {
    const loadedCount = visibleDeckCounts.get(deck.name) ?? 0;
    if (!wordsNextCursor) return loadedCount;
    return Math.max(loadedCount, deck.wordCount - (pendingDeckCounts.get(deck.name) ?? 0));
  }
  const selectedDeck = decks.find((deck) => deck.name === deckName);
  const deckWordCount = selectedDeck ? totalDeckWords(selectedDeck) : deckCounts.total;
  const partialProgress =
    deckCounts.total < deckWordCount
      ? t(uiLanguage, 'recallLoadedProgress', { loaded: deckCounts.total, total: deckWordCount })
      : '';
  const settings = deckSettings(settingsByDeck, deckName) || DEFAULT_RECALL_SETTINGS;
  const preview = useMemo(
    () => recallQueue(selectedWords, settings, reviewTime),
    [selectedWords, settings, reviewTime],
  );
  const customLimit =
    customLimitDraft?.deck === deckName
      ? customLimitDraft.value
      : typeof settings.limit === 'number' && ![5, 10, 20].includes(settings.limit)
        ? String(settings.limit)
        : '';
  const setCustomLimit = (value: string) => setCustomLimitDraft({ deck: deckName, value });
  const customLimitInvalid =
    customLimit === ''
      ? typeof settings.limit === 'number' && ![5, 10, 20].includes(settings.limit)
      : !/^\d+$/.test(customLimit) || Number(customLimit) < 1 || Number(customLimit) > 500;
  const selectedModes = settings.modes?.length ? settings.modes : [settings.mode];
  const card = session?.cards[session.results.length];
  const current =
    card && !undoDeletion.isPending('words', card.id) ? (words.find((word) => word.id === card.id) ?? card) : null;
  const activeMode = session?.modes[session.results.length] || session?.settings.mode;
  const meaning = current ? meanings[current.id || ''] || current.translation || '' : '';
  const sessionDone = session && session.results.length >= session.cards.length;
  const sessionName = session?.scope.kind === 'deck' ? session.scope.name : t(uiLanguage, 'allDecks');

  function openAddWord(name: string) {
    setDeckName(name);
    setFormName('');
    setFormContext('');
    setFormTranslation('');
    setError('');
    setModal('word');
  }

  function selectDeck(name: string, nextTab: Tab = 'overview') {
    if (pendingReview || busy) return;
    setDeckName(name);
    setCustomLimitDraft(null);
    setSelectedWordIds(new Set());
    setBatchTargetDeck('');
    lastSelectedWord.current = null;
    focusTarget.current = nextTab === 'setup' ? 'panel' : 'main';
    setTab(nextTab);
    setWordSearch('');
    setWordFilter('all');
    setWordPage(1);
    setView('detail');
    setSession(null);
    setError('');
    setSideOpen(true);
  }

  function goLibrary() {
    if (pendingReview && !pendingReview.failure) return;
    if (pendingReview?.failure !== 'retry' && pendingReview?.failure !== 'sign-in') setPendingReview(null);
    focusTarget.current = 'main';
    setView('library');
    setLibraryTab('decks');
    setSession(null);
    setTab('overview');
    setError('');
  }

  function updateSettings(patch: Partial<RecallSettings>) {
    if (!deckName) return;
    saveRecallSettings({
      [deckName]: { ...(deckSettings(settingsValues.current, deckName) || DEFAULT_RECALL_SETTINGS), ...patch },
    });
  }

  function saveRecallSettings(patch: Record<string, RecallSettings | null>) {
    const next = { ...settingsValues.current };
    for (const [name, value] of Object.entries(patch)) {
      if (value === null) delete next[name];
      else Object.defineProperty(next, name, { value, enumerable: true, writable: true, configurable: true });
    }
    settingsValues.current = next;
    setSettingsByDeck(next);
    try {
      const store = settingsStore.current;
      if (!store) throw new Error('Storage unavailable');
      store.put(patch);
      setSettingsStorageUnavailable(false);
      void store
        .synchronize()
        .then(() => {
          if (mounted.current) setSettingsSyncError(false);
        })
        .catch(() => {
          if (mounted.current) setSettingsSyncError(true);
        });
    } catch {
      setSettingsStorageUnavailable(true);
    }
  }

  async function startStudy(name = deckName) {
    if (pendingReview || busy || (name === deckName && customLimitInvalid)) return;
    let selected = words.filter((word) => word.deck === name);
    const total = decks.find((deck) => deck.name === name)?.wordCount;
    if (wordsNextCursor && (total === undefined || total > selected.length)) {
      setBusy(true);
      setError('');
      try {
        const token = await getAccessToken();
        if (!token) throw new Error('Sign in again to load your vocabulary.');
        const items = (await loadSavedWords({ Authorization: `Bearer ${token}` }, { deck: name })).filter(keepWord);
        if (!mounted.current) return;
        selected = items.filter((word) => word.deck === name && !undoDeletion.isPending('words', word.id));
        setWords((previous) => mergeUniqueWords(previous, items));
      } catch {
        if (mounted.current)
          setError(
            uiLanguage === 'vi'
              ? 'Không tải được toàn bộ bộ từ. Hãy thử bắt đầu lại.'
              : 'The full deck could not load. Try starting again.',
          );
        return;
      } finally {
        if (mounted.current) setBusy(false);
      }
    }
    const choice = deckSettings(settingsByDeck, name) || DEFAULT_RECALL_SETTINGS;
    const queue = recallQueue(selected, choice);
    if (!queue.length) {
      if (view === 'library' || view === 'study') selectDeck(name, 'setup');
      setError('Không có từ phù hợp. Hãy đổi phạm vi hoặc chế độ trong Study Setup.');
      return;
    }
    setDeckName(name);
    setError('');
    setTab('overview');
    setSession({
      scope: { kind: 'deck', name },
      cards: queue,
      modes: assignSessionModes(queue, selected, choice),
      results: [],
      settings: { ...choice },
    });
    setRevealed(false);
    setChecked(false);
    setAnswer('');
    setMeaningError('');
    setPendingReview(null);
    setQuiz(null);
    focusTarget.current = 'main';
    setView('study');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function startAllDue() {
    if (pendingReview || busy) return;
    let candidates = words;
    if (wordsNextCursor) {
      setBusy(true);
      try {
        const token = await getAccessToken();
        if (!token) throw new Error('Sign in again to load your vocabulary.');
        const dueWords = await loadSavedWords({ Authorization: `Bearer ${token}` }, { status: 'due' });
        if (!mounted.current) return;
        candidates = dueWords.filter((word) => keepWord(word) && !undoDeletion.isPending('words', word.id));
      } catch (failure) {
        if (mounted.current) setError(failure instanceof Error ? failure.message : 'Unable to load vocabulary.');
        return;
      } finally {
        if (mounted.current) setBusy(false);
      }
    }
    const choice: RecallSettings = {
      ...DEFAULT_RECALL_SETTINGS,
      scope: 'dueOnly',
      mode: 'flashcard',
      modes: ['flashcard'],
      limit: 'all',
    };
    const queue = recallQueue(candidates, choice);
    if (!queue.length) {
      setView('library');
      setLibraryTab('decks');
      setSession(null);
      setNotice('allCaughtUp');
      return;
    }
    setError('');
    setSession({
      scope: { kind: 'all-due' },
      cards: queue,
      modes: assignSessionModes(queue, candidates, choice),
      results: [],
      settings: choice,
    });
    setRevealed(false);
    setChecked(false);
    setAnswer('');
    setMeaningError('');
    setPendingReview(null);
    setQuiz(null);
    focusTarget.current = 'main';
    setView('study');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function leaveStudy() {
    if (pendingReview && !pendingReview.failure) return;
    if (session?.scope.kind === 'all-due') goLibrary();
    else {
      if (pendingReview?.failure !== 'retry' && pendingReview?.failure !== 'sign-in') setPendingReview(null);
      setError('');
      setSession(null);
      focusTarget.current = 'main';
      setView('detail');
    }
  }

  useEffect(() => {
    if (
      !dataVersion ||
      loading ||
      recoveringReview ||
      requestedDueApplied.current ||
      new URLSearchParams(window.location.search).get('start') !== 'due'
    )
      return;
    requestedDueApplied.current = true;
    void startAllDue();
    const url = new URL(window.location.href);
    url.searchParams.delete('start');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    // The query is consumed once after the first page has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion, loading, recoveringReview]);

  async function loadMeaning(word: SavedWord) {
    if (!word.id || meanings[word.id] || word.translation || meaningLoading === word.id) return;
    setMeaningLoading(word.id);
    setMeaningError('');
    try {
      const token = preferences.translationEngine === 'siliconflow' ? await getAccessToken().catch(() => null) : null;
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          text: word.word,
          context: word.context,
          sourceLanguage: word.sourceLanguage || preferences.sourceLanguage,
          targetLanguage: word.targetLanguage || preferences.targetLanguage,
          engine: preferences.translationEngine,
          ...translationModel(preferences.translationEngine, preferences.siliconflowModel),
        }),
      });
      const result = (await response.json()) as { translation?: string };
      if (!response.ok || !result.translation) throw new Error('Không tải được nghĩa của từ.');
      setMeanings((previous) => ({ ...previous, [word.id!]: result.translation! }));
    } catch (failure) {
      setMeaningError(failure instanceof Error ? failure.message : 'Không tải được nghĩa của từ.');
    } finally {
      setMeaningLoading('');
    }
  }

  useEffect(() => {
    if (
      view === 'study' &&
      activeMode === 'flashcard' &&
      session?.settings.direction === 'vien' &&
      current &&
      !meaning &&
      !meaningError
    ) {
      void loadMeaning(current);
    }
    // The current word changes only when the session advances.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, session?.results.length, current?.id, activeMode, meaning, meaningError]);

  useEffect(() => {
    if (view !== 'study' || activeMode !== 'quiz' || !current?.id) return;
    let active = true;
    setQuiz(null);
    setQuizLoading(true);
    setMeaningError('');
    void (async () => {
      const question = await buildQuizQuestion(
        current,
        words,
        (word) => meanings[word.id || ''] || word.translation,
        async (word) => {
          const token =
            preferences.translationEngine === 'siliconflow' ? await getAccessToken().catch(() => null) : null;
          const response = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({
              text: word.word,
              context: word.context,
              sourceLanguage: word.sourceLanguage || 'en',
              targetLanguage: word.targetLanguage || preferences.targetLanguage,
              engine: preferences.translationEngine,
              ...translationModel(preferences.translationEngine, preferences.siliconflowModel),
            }),
          });
          const result = (await response.json()) as { translation?: string };
          if (!response.ok || !result.translation) throw new Error('Không tải được nghĩa cho Quick Quiz.');
          if (active && word.id) setMeanings((previous) => ({ ...previous, [word.id!]: result.translation! }));
          return result.translation;
        },
        Math.random,
        preferences.targetLanguage,
      );
      if (active) setQuiz({ wordId: current.id!, ...question });
    })()
      .catch((failure) => {
        if (active) setMeaningError(failure instanceof Error ? failure.message : 'Quick Quiz chưa sẵn sàng.');
      })
      .finally(() => {
        if (active) setQuizLoading(false);
      });
    return () => {
      active = false;
    };
    // Rebuild options only when the question changes or the learner retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    view,
    current?.id,
    activeMode,
    quizRetry,
    preferences.translationEngine,
    preferences.siliconflowModel,
    preferences.targetLanguage,
  ]);

  function reveal() {
    if (!current) return;
    setRevealed(true);
    if (!meaning) void loadMeaning(current);
  }

  function speak(text: string, language = 'en') {
    if (!('speechSynthesis' in window)) {
      setError('Trình duyệt không hỗ trợ phát âm.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = resolveSpeechLocale(language, preferences.pronunciationAccent);
    utterance.rate = 0.88;
    window.speechSynthesis.speak(utterance);
  }

  useEffect(() => {
    if (view !== 'study' || !current) return;
    answerInput.current?.focus();
    if (activeMode !== 'dictation') return;
    speak(current.word, current.sourceLanguage);
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
    // Playback belongs to the card, not to changes in its answer state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, activeMode, session?.results.length, current?.id]);

  async function grade(gradeValue: Grade) {
    if (!current?.id || !session || busy) return;
    if (pendingReview && (pendingReview.wordId !== current.id || pendingReview.grade !== gradeValue)) return;
    await submitReview({ wordId: current.id, grade: gradeValue, id: pendingReview?.id ?? createUuidV4() });
  }

  async function submitReview({ wordId, grade, id }: ReviewAttempt) {
    const attempt = { wordId, grade, id };
    if (!user || submittingReview.current || busy) return;
    submittingReview.current = true;
    rememberReview(user.id, attempt);
    setPendingReview(attempt);
    setBusy(true);
    setError('');
    try {
      const token = await getAccessToken();
      if (!mounted.current) return;
      if (!token) {
        setPendingReview({ ...attempt, failure: 'sign-in' });
        return;
      }
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ wordId: attempt.wordId, grade: attempt.grade, clientMutationId: attempt.id }),
      });
      if ([400, 401, 404, 409].includes(response.status)) {
        if (response.status !== 401) forgetReview(user.id, attempt.id);
        setPendingReview({
          ...attempt,
          failure: response.status === 401 ? 'sign-in' : response.status === 404 ? 'missing' : 'rejected',
        });
        return;
      }
      const result = (await response.json()) as { review?: { dueAt?: unknown } };
      const schedule = parseReviewSchedule(result.review, attempt.wordId);
      if (!response.ok || !schedule) throw new Error('Review unavailable.');
      const dueAt =
        typeof result.review?.dueAt === 'string' ? result.review.dueAt : new Date(schedule.dueAt).toISOString();
      forgetReview(user.id, attempt.id);
      setHistoryVersion((value) => value + 1);
      setWords((items) => items.map((item) => (item.id === attempt.wordId ? { ...item, srs: schedule } : item)));
      setPendingReview(null);
      if (!session || !current) {
        setNotice(copy('Rating confirmed.', 'Đã xác nhận lượt ôn.'));
        return;
      }
      focusTarget.current = 'main';
      setSession((previous) =>
        previous
          ? {
              ...previous,
              results: [...previous.results, { word: current.word, meaning, grade: attempt.grade, dueAt }],
            }
          : null,
      );
      setRevealed(false);
      setChecked(false);
      setAnswer('');
      setMeaningError('');
      setQuiz(null);
    } catch {
      // A lost response can follow a successful write. Retry the same mutation.
      setPendingReview({ ...attempt, failure: 'retry' });
    } finally {
      submittingReview.current = false;
      setBusy(false);
    }
  }

  async function submitModal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const addAnother =
      confirmation?.addAnother ??
      ((event.nativeEvent as SubmitEvent).submitter instanceof HTMLButtonElement &&
        ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement).value === 'another');
    setBusy(true);
    setError('');
    try {
      const token = await getAccessToken();
      if (!mounted.current) return;
      if (!token) throw new Error('Sign in again to save your changes.');
      if (modal === 'word')
        await undoDeletion.prepareWordSave({
          word: formName,
          sourceLanguage: formSourceLanguage,
          targetLanguage: formTargetLanguage,
          lemma: formLemma || formName,
          partOfSpeech: formPartOfSpeech || 'unknown',
        });
      if (!mounted.current) return;
      const response = await fetch(
        modal === 'edit-word'
          ? `/api/words/${encodeURIComponent(editingWord?.id || '')}`
          : modal === 'word'
            ? '/api/words'
            : '/api/decks',
        {
          method: modal === 'rename' || modal === 'edit-word' ? 'PATCH' : 'POST',
          headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(
            modal === 'deck'
              ? { name: formName.trim() }
              : modal === 'rename'
                ? { oldName: deckName, newName: formName.trim() }
                : modal === 'edit-word'
                  ? {
                      word: formName.trim(),
                      context: formContext.trim(),
                      translation: formTranslation.trim(),
                      ...(formPhonetic.trim() !== (editingWord?.phonetic || '')
                        ? { phonetic: formPhonetic.trim() }
                        : {}),
                      ...((formPartOfSpeech.trim() || 'unknown') !== (editingWord?.partOfSpeech || 'unknown')
                        ? { partOfSpeech: formPartOfSpeech.trim() || 'unknown' }
                        : {}),
                      sourceLanguage: formSourceLanguage,
                      targetLanguage: formTargetLanguage,
                    }
                  : {
                      word: formName.trim(),
                      context: formContext.trim(),
                      translation: formTranslation.trim(),
                      url: '',
                      savedAt: Date.now(),
                      deletionId: confirmation?.deletionId,
                      deck: deckName,
                      sourceLanguage: formSourceLanguage,
                      targetLanguage: formTargetLanguage,
                      partOfSpeech: formPartOfSpeech.trim() || 'unknown',
                      phonetic: formPhonetic.trim(),
                      lemma: formLemma.trim() || formName.trim(),
                    },
          ),
        },
      );
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (modal === 'word' && (response.redirected || !result || (response.ok && !confirmsWordSave(result))))
        throw new Error('Save not confirmed. Check your Deck before retrying.');
      if (!result) throw new Error('Unable to save.');
      if (response.status === 409 && formIdentity) {
        const deletionId = readDeletionId(result);
        if (deletionId) {
          setDeletionConflict({ identity: formIdentity, deletionId, addAnother });
          return;
        }
      }
      if (!response.ok) throw new Error(result.error || 'Unable to save.');
      setDeletionConflict(null);
      if (modal === 'deck' && wordForNewDeck) {
        const newName = formName.trim().normalize('NFC');
        setDecks((previous) => [...previous, { name: newName, wordCount: 0 }]);
        setModal(null);
        setFormName('');
        setWordForNewDeck(null);
        try {
          await performMoveWord(wordForNewDeck, newName, token);
        } catch (failure) {
          setError(
            (uiLanguage === 'vi'
              ? `Đã tạo ${newName}, nhưng chưa chuyển được từ. `
              : `Created ${newName}, but the word was not moved. `) + (failure instanceof Error ? failure.message : ''),
          );
        }
        return;
      }
      await loadData();
      if (modal === 'deck') {
        focusTarget.current = 'main';
        setDeckName(formName.trim());
        setView('detail');
        setTab('overview');
        setSideOpen(true);
      }
      if (modal === 'rename') {
        if (sameWord(preferences.activeDeck, deckName))
          await updatePreferences({ activeDeck: formName.trim() }).catch(() =>
            setError(
              uiLanguage === 'vi' ? 'Không thể đồng bộ bộ từ lưu mặc định.' : 'Unable to sync the save destination.',
            ),
          );
        setDeckName(formName.trim());
        if (formName.trim() !== deckName)
          saveRecallSettings({
            [formName.trim()]: deckSettings(settingsValues.current, deckName) || DEFAULT_RECALL_SETTINGS,
            [deckName]: null,
          });
      }
      autoFillDirty.current = { translation: false, context: false, phonetic: false, partOfSpeech: false };
      setModal(addAnother && modal === 'word' ? 'word' : null);
      setFormName('');
      setFormContext('');
      setFormTranslation('');
      setFormPhonetic('');
      setFormPartOfSpeech('');
      setFormLemma('');
      setEditingWord(null);
      if (addAnother && modal === 'word') window.setTimeout(() => vocabInput.current?.focus(), 0);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to save.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteWord(word: SavedWord) {
    if (!word.id || busy) return;
    try {
      await undoDeletion.stage(
        'words',
        word.id,
        word.word,
        word.targetLanguage,
        vocabularyIdentity(word),
        word.revision,
        user?.id ?? null,
      );
      setSelectedWordIds((previous) => {
        const next = new Set(previous);
        next.delete(word.id!);
        return next;
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to delete this item.');
    }
  }

  async function deleteSentence(sentence: SavedSentence) {
    if (busy) return;
    try {
      await undoDeletion.stage(
        'sentences',
        sentence.id,
        sentence.sourceText,
        undefined,
        undefined,
        undefined,
        user?.id ?? null,
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to delete this item.');
    }
  }

  async function deleteDeck() {
    if (busy || sameWord(deckName, 'My words')) return;
    setBusy(true);
    setError('');
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in again to delete this Deck.');
      const response = await fetch('/api/decks', {
        method: 'DELETE',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: deckName }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Không thể xóa Deck.');
      deckDialog.current?.close();
      saveRecallSettings({ [deckName]: null });
      if (sameWord(preferences.activeDeck, deckName))
        await updatePreferences({ activeDeck: 'My words' }).catch(() =>
          setError(
            uiLanguage === 'vi' ? 'Không thể đồng bộ bộ từ lưu mặc định.' : 'Unable to sync the save destination.',
          ),
        );
      await loadData();
      goLibrary();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể xóa Deck.');
    } finally {
      setBusy(false);
    }
  }

  async function performMoveWord(word: SavedWord, targetDeck: string, token: string) {
    const response = await fetch(`/api/words/${encodeURIComponent(word.id!)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ deck: targetDeck }),
    });
    const result = (await response.json()) as { word?: SavedWord; error?: string };
    if (!response.ok || !result.word) throw new Error(result.error || ui('Unable to move this word.'));
    const updated = result.word;
    adjustDeckWordCount(word.deck, updated.deck);
    setWords((previous) => previous.map((item) => (item.id === word.id ? updated : item)));
    setNotice(
      uiLanguage === 'vi'
        ? `Đã chuyển “${word.word}” sang ${updated.deck}.`
        : `Moved “${word.word}” to ${updated.deck}.`,
    );
  }

  async function moveWord(word: SavedWord, targetDeck: string) {
    if (!word.id || busy || targetDeck === word.deck) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in again to move this word.');
      await performMoveWord(word, targetDeck, token);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to move this word.');
    } finally {
      setBusy(false);
    }
  }

  async function batchAction(action: 'move' | 'delete') {
    const chosen = filteredWords.filter((word) => word.id && selectedWordIds.has(word.id));
    if (busy || !chosen.length || (action === 'move' && (!batchTargetDeck || batchTargetDeck === deckName))) return;
    setBusy(true);
    setError('');
    setNotice('');
    const failures: string[] = [];
    const succeeded = new Set<string>();
    try {
      if (action === 'move') {
        const token = await getAccessToken();
        if (!token) throw new Error('Sign in again to move words.');
        const result = await moveWordBatches(
          chosen.map((word) => word.id!),
          batchTargetDeck,
          token,
          () => mounted.current,
        );
        if (!mounted.current) return;
        result.moved.forEach((id) => succeeded.add(id));
        if (result.error) failures.push(result.error);
        if (succeeded.size < chosen.length)
          failures.push(`${chosen.length - succeeded.size} word(s) could not be moved.`);
        if (succeeded.size) {
          try {
            await loadData();
          } catch {
            // Reload server-generated mutation revisions as well as deck changes.
            failures.push('Moved words could not be refreshed. Reload the page to see their current state.');
          }
        }
      } else {
        for (const word of chosen) {
          try {
            await undoDeletion.stage(
              'words',
              word.id!,
              word.word,
              word.targetLanguage,
              vocabularyIdentity(word),
              word.revision,
              user?.id ?? null,
            );
            succeeded.add(word.id!);
          } catch (failure) {
            failures.push(`${word.word}: ${failure instanceof Error ? failure.message : 'Unable to process'}`);
            if (failure instanceof Error && failure.message === 'Account changed') break;
          }
        }
      }
      setSelectedWordIds((previous) => new Set([...previous].filter((id) => !succeeded.has(id))));
      setNotice(
        uiLanguage === 'vi'
          ? `Đã xử lý ${succeeded.size}/${chosen.length} từ.`
          : `Processed ${succeeded.size}/${chosen.length} words.`,
      );
      if (failures.length) setError(failures.join('; '));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to process words.');
    } finally {
      setBusy(false);
    }
  }

  async function setSaveDeck(name: string) {
    if (busy || sameWord(preferences.activeDeck, name)) return;
    const previous = preferences.activeDeck;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await updatePreferences({ activeDeck: name });
      setNotice(uiLanguage === 'vi' ? `Từ mới sẽ được lưu vào ${name}.` : `New words will be saved to ${name}.`);
    } catch {
      await updatePreferences({ activeDeck: previous }).catch(() => {});
      setError(uiLanguage === 'vi' ? 'Không thể lưu bộ từ mặc định.' : 'Unable to save the default deck.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        view !== 'study' ||
        !current ||
        !session ||
        pendingReview ||
        modal ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing
      )
        return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement as HTMLElement)?.tagName) && !checked)
        return;
      if (
        event.code === 'Space' &&
        !['A', 'BUTTON', 'SUMMARY'].includes((document.activeElement as HTMLElement)?.tagName) &&
        activeMode === 'flashcard' &&
        !revealed &&
        (session.settings.direction !== 'vien' || meaning || meaningError) &&
        !meaningLoading
      ) {
        event.preventDefault();
        reveal();
      }
      if (/^[1-4]$/.test(event.key) && (activeMode === 'flashcard' ? revealed && !meaningLoading : checked) && !busy) {
        event.preventDefault();
        void grade(REVIEW_GRADES[Number(event.key) - 1]!);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, session, current, modal, revealed, checked, meaning, meaningError, meaningLoading, busy, pendingReview]);

  const modalRef = useModalFocus(Boolean(modal), busy, () => setModal(null));

  const filteredDecks = decks
    .filter((deck) => deck.name.toLocaleLowerCase().includes(deckSearch.toLocaleLowerCase()))
    .sort((a, b) =>
      deckSort === 'words'
        ? totalDeckWords(b) - totalDeckWords(a)
        : deckSort === 'due'
          ? words.filter((word) => word.deck === b.name && isWordDue(word)).length -
            words.filter((word) => word.deck === a.name && isWordDue(word)).length
          : a.name.localeCompare(b.name),
    );
  const deckPages = Math.max(1, Math.ceil(filteredDecks.length / 5));
  const shownDecks = filteredDecks.slice((Math.min(deckPage, deckPages) - 1) * 5, Math.min(deckPage, deckPages) * 5);
  const filteredWords = selectedWords
    .filter((word) => {
      const match = matchesSavedWordQuery(word, wordSearch, true);
      return (
        match &&
        (wordFilter === 'all' ||
          (wordFilter === 'due' ? isWordDue(word) : status(word).toLocaleLowerCase() === wordFilter))
      );
    })
    .sort((a, b) =>
      wordSort === 'alpha'
        ? a.word.localeCompare(b.word)
        : wordSort === 'due'
          ? Number(isWordDue(b)) - Number(isWordDue(a)) || (a.srs?.dueAt || Infinity) - (b.srs?.dueAt || Infinity)
          : b.savedAt - a.savedAt,
    );
  const wordPages = Math.max(1, Math.ceil(filteredWords.length / 6));
  const shownWords = filteredWords.slice((Math.min(wordPage, wordPages) - 1) * 6, Math.min(wordPage, wordPages) * 6);
  useEffect(() => {
    setDeckPage((page) => Math.min(page, deckPages));
  }, [deckPages]);
  useEffect(() => {
    setWordPage((page) => Math.min(page, wordPages));
  }, [wordPages]);
  const canGrade = current && (activeMode === 'flashcard' ? revealed && !meaningLoading : checked);
  const activeQuiz = quiz?.wordId === current?.id ? quiz : null;
  const quizFallbackModes =
    session && current
      ? (session.settings.modes || [session.settings.mode]).filter(
          (mode) => mode !== 'quiz' && (mode !== 'recall' || Boolean(maskWordInContext(current.word, current.context))),
        )
      : [];
  function switchCurrentMode(mode: RecallMode) {
    setSession((previous) =>
      previous
        ? {
            ...previous,
            modes: previous.modes.map((value, index) => (index === previous.results.length ? mode : value)),
          }
        : previous,
    );
    setQuiz(null);
    setMeaningError('');
    setAnswer('');
    setChecked(false);
    setRevealed(false);
  }

  if (!ready)
    return (
      <main className="rd-loading-page">
        <p role="status">{uiLanguage === 'vi' ? 'Đang mở thư viện…' : 'Opening your library…'}</p>
      </main>
    );
  if (!user) return null;
  return (
    <main className="recall-page">
      <header className="rd-header">
        <div className="rd-header-left">
          <button
            className="rd-icon-button"
            type="button"
            onClick={() =>
              view === 'study' ? leaveStudy() : view === 'detail' ? goLibrary() : router.push('/learning')
            }
            disabled={Boolean(pendingReview && !pendingReview.failure)}
            aria-label={ui('Quay lại')}
          >
            <ArrowLeft size={19} />
          </button>
          <Link className="rd-brand" href="/home" aria-label={ui('VocaMori home')}>
            <img className="rd-brand-logo" src="/assets/vocamori-logo-horizontal.svg" alt="VocaMori" />
          </Link>
          <span className="rd-header-divider" />
          <nav className="rd-crumbs" aria-label={ui('Breadcrumb')}>
            {view === 'library' ? (
              <strong>{ui('My Decks')}</strong>
            ) : (
              <>
                <button type="button" onClick={goLibrary}>
                  {ui('My Decks')}
                </button>
                <span>/</span>
                {view === 'study' ? (
                  <>
                    <button type="button" onClick={leaveStudy}>
                      {sessionName}
                    </button>
                    <span>/</span>
                    <strong>{ui('Learn')}</strong>
                  </>
                ) : (
                  <strong>{deckName}</strong>
                )}
              </>
            )}
          </nav>
        </div>
        <div className="rd-header-right">
          <LanguagePicker />
          <button
            type="button"
            className="rd-icon-button"
            aria-label={themeLabel}
            title={themeLabel}
            onClick={() => setTheme(isLightTheme ? 'dark' : 'light')}
          >
            {isLightTheme ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          <Link href="/home" className="rd-header-link">
            {ui('Home')}
          </Link>
          <Link href="/learning" className="rd-header-link">
            {t(uiLanguage, 'learning')}
          </Link>
          <Link href="/learning/youtube" className="rd-header-link">
            YouTube
          </Link>
          <Link href="/learning/vocab" className="rd-header-link">
            {ui('Review')}
          </Link>
          <Link href="/settings" className="rd-header-link">
            {t(uiLanguage, 'settingsTitle')}
          </Link>
          <button
            type="button"
            className="rd-header-link"
            disabled={signingOut}
            aria-busy={signingOut}
            onClick={() => void signOut().then(() => router.replace('/'))}
          >
            {t(uiLanguage, signingOut ? 'signingOut' : 'signOut')}
          </button>
          <details className="rd-mobile-menu" ref={mobileMenu}>
            <summary className="rd-icon-button" aria-label={ui('Mở menu')}>
              <Menu size={19} />
            </summary>
            <div>
              <Link href="/home">{ui('Home')}</Link>
              <Link href="/learning">{ui('Learning')}</Link>
              <Link href="/learning/youtube">YouTube</Link>
              <Link href="/learning/vocab">{ui('Review')}</Link>
              <Link href="/settings">{t(uiLanguage, 'settingsTitle')}</Link>
              <span>{user?.email}</span>
              <button
                type="button"
                disabled={signingOut}
                aria-busy={signingOut}
                onClick={() => void signOut().then(() => router.replace('/'))}
              >
                {t(uiLanguage, signingOut ? 'signingOut' : 'signOut')}
              </button>
            </div>
          </details>
          {view === 'detail' && (
            <button
              className="rd-icon-button"
              type="button"
              onClick={() => {
                if (!sideOpen) focusTarget.current = 'panel';
                setSideOpen((value) => !value);
              }}
              aria-label={ui(sideOpen ? 'Ẩn sidebar' : 'Hiện sidebar')}
              aria-expanded={sideOpen}
            >
              {sideOpen ? <PanelRightClose size={19} /> : <PanelRightOpen size={19} />}
            </button>
          )}
        </div>
      </header>
      <div className="rd-workspace">
        <div ref={mainRef} className="rd-main">
          <div className="rd-main-inner">
            {error && !modal && !pendingReview && (
              <div className="rd-alert" role="alert">
                {ui(error)}
              </div>
            )}
            {view === 'library' && (
              <nav className="rd-library-tabs" aria-label={ui('Learning library')}>
                <button
                  type="button"
                  aria-current={libraryTab === 'decks' ? 'page' : undefined}
                  onClick={() => {
                    setLibraryTab('decks');
                    window.history.replaceState(null, '', '/learning/vocab');
                  }}
                >
                  {ui('Decks')}
                </button>
                <button
                  type="button"
                  aria-current={libraryTab === 'sentences' ? 'page' : undefined}
                  onClick={() => {
                    setLibraryTab('sentences');
                    window.history.replaceState(null, '', '/learning/vocab?tab=sentences');
                  }}
                >
                  {ui('Saved Sentences')}
                  {sentenceStatus === 'ready' && <span>{sentences.length}</span>}
                </button>
              </nav>
            )}
            {notice && !(notice === 'allCaughtUp' && allCounts.due + allCounts.learning > 0) && (
              <p role="status" className="rd-notice">
                {notice === 'allCaughtUp' ? t(uiLanguage, 'allCaughtUp') : notice}
              </p>
            )}
            {view === 'library' && libraryTab === 'sentences' ? (
              sentenceStatus === 'loading' ? (
                <p className="rd-empty" role="status">
                  {uiLanguage === 'vi' ? 'Đang tải câu đã lưu…' : 'Loading saved sentences…'}
                </p>
              ) : sentenceStatus === 'failed' ? (
                <div className="rd-alert" role="alert">
                  <p>{uiLanguage === 'vi' ? 'Không tải được câu đã lưu.' : 'Saved sentences could not load.'}</p>
                  <button
                    type="button"
                    className="rd-button"
                    onClick={() => setSentenceAttempt((attempt) => attempt + 1)}
                  >
                    {t(uiLanguage, 'tryAgain')}
                  </button>
                </div>
              ) : (
                <SavedSentencesLibrary
                  sentences={sentences}
                  busy={busy}
                  onDelete={deleteSentence}
                  onReviewed={(updated) =>
                    setSentences((items) => items.map((item) => (item.id === updated.id ? updated : item)))
                  }
                />
              )
            ) : loading ? (
              <p className="rd-empty" role="status">
                {uiLanguage === 'vi' ? 'Đang tải bộ từ…' : 'Loading your decks…'}
              </p>
            ) : loadError ? (
              <div className="rd-alert" role="alert">
                <p>{ui(loadError)}</p>
                <button type="button" className="rd-button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
                  {t(uiLanguage, 'tryAgain')}
                </button>
              </div>
            ) : recoveringReview ? (
              <div className="rd-review-retry" role="alert">
                <span>
                  {!recoveringReview.failure
                    ? copy('Saving review…', 'Đang lưu lượt ôn…')
                    : recoveringReview.failure === 'missing'
                      ? ui('Word not found')
                      : recoveringReview.failure === 'rejected'
                        ? copy('Rating rejected.', 'Không lưu được đánh giá.')
                        : recoveringReview.failure === 'sign-in'
                          ? ui('Sign in again to save this review.')
                          : copy(
                              'An earlier rating is unconfirmed. Retry safely, even if it was already saved.',
                              'Một lượt ôn chưa được xác nhận. Thử lại sẽ không tính điểm hai lần.',
                            )}{' '}
                  <strong>
                    {words.find((word) => word.id === recoveringReview.wordId)?.word}{' '}
                    {ui(REVIEW_GRADE_LABELS[recoveringReview.grade])}
                  </strong>
                </span>
                {recoveringReview.failure === 'retry' && (
                  <button
                    type="button"
                    className="rd-button primary"
                    disabled={busy}
                    onClick={() => void submitReview(recoveringReview)}
                  >
                    {t(uiLanguage, 'tryAgain')}
                  </button>
                )}
                {recoveringReview.failure && (
                  <button
                    type="button"
                    className="rd-button"
                    disabled={busy}
                    onClick={() => {
                      forgetReview(user.id, recoveringReview.id);
                      setPendingReview(null);
                    }}
                  >
                    {copy('Continue without retrying', 'Tiếp tục mà không thử lại')}
                  </button>
                )}
              </div>
            ) : view === 'library' ? (
              <>
                <div className="rd-title-row">
                  <div>
                    <h1 tabIndex={-1}>{ui('My Decks')}</h1>
                    <p>
                      {uiLanguage === 'vi'
                        ? 'Mở một bộ từ để xem từ đã lưu hoặc bắt đầu học.'
                        : 'Open a deck to view its words or start studying.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="rd-button"
                    onClick={() => {
                      setWordForNewDeck(null);
                      setFormName('');
                      setModal('deck');
                    }}
                  >
                    <Plus size={16} /> {ui('Create Deck')}
                  </button>
                </div>
                <section className="rd-review-banner" aria-label={ui('Due today')}>
                  <div>
                    <h2>{ui('Due today')}</h2>
                    <p>
                      {wordsNextCursor
                        ? uiLanguage === 'vi'
                          ? 'Xem từ đến hạn trong tất cả bộ từ.'
                          : 'Check for due words across all decks.'
                        : allCounts.due + allCounts.learning
                          ? uiLanguage === 'vi'
                            ? 'Ôn để ghi nhớ những từ bạn đã học.'
                            : 'Refresh the words you’ve already learned.'
                          : uiLanguage === 'vi'
                            ? 'Bạn đã ôn xong. Mở một bộ từ để học thêm.'
                            : 'You’re caught up. Open a deck to learn more.'}
                    </p>
                  </div>
                  {(wordsNextCursor || allCounts.due + allCounts.learning > 0) && (
                    <button
                      type="button"
                      className="rd-button primary"
                      onClick={() => void startAllDue()}
                      disabled={busy}
                    >
                      <Play size={16} />{' '}
                      {wordsNextCursor
                        ? uiLanguage === 'vi'
                          ? 'Ôn tất cả từ đến hạn'
                          : 'Review All Due'
                        : t(uiLanguage, 'reviewAllDue', { count: allCounts.due + allCounts.learning })}
                    </button>
                  )}
                </section>
                <section className="rd-panel" aria-label={ui('All Decks')}>
                  <div className="rd-panel-head">
                    <div>
                      <h2>{ui('All Decks')}</h2>
                      <small>{copy('Choose a deck to see its words.', 'Chọn một bộ từ để xem chi tiết.')}</small>
                    </div>
                    <div className="rd-filters">
                      <Input
                        wrapperClassName="rd-search"
                        leftAddon={<Search size={16} aria-hidden="true" />}
                        aria-label={ui('Tìm Deck')}
                        placeholder={ui('Tìm Deck…')}
                        value={deckSearch}
                        onChange={(event) => {
                          setDeckSearch(event.currentTarget.value);
                          setDeckPage(1);
                        }}
                      />
                      <Select
                        aria-label={ui('Sắp xếp Deck')}
                        value={deckSort}
                        onChange={(event) => {
                          setDeckSort(event.currentTarget.value);
                          setDeckPage(1);
                        }}
                        options={[
                          { value: 'name', label: ui('Tên A–Z') },
                          { value: 'due', label: ui('Nhiều Due nhất') },
                          { value: 'words', label: ui('Nhiều Vocab nhất') },
                        ]}
                      />
                    </div>
                  </div>
                  <div className="rd-deck-head">
                    <span>{ui('Deck')}</span>
                    <span>{ui('New')}</span>
                    <span>{ui('Learn')}</span>
                    <span>{ui('Due')}</span>
                    <span>{ui('Actions')}</span>
                  </div>
                  {shownDecks.length ? (
                    shownDecks.map((deck) => {
                      const counts = wordCounts(
                        words.filter((word) => word.deck === deck.name),
                        reviewTime,
                      );
                      const total = totalDeckWords(deck);
                      return (
                        <div className="rd-deck-row" key={deck.name}>
                          <div className="rd-deck-name">
                            <button type="button" onClick={() => selectDeck(deck.name)}>
                              {deck.name}
                            </button>
                            <small>
                              {total} {ui('Vocab')}
                              {counts.total < total && (
                                <span> · {t(uiLanguage, 'recallLoadedProgress', { loaded: counts.total, total })}</span>
                              )}
                            </small>
                            {sameWord(deck.name, 'My words') && (
                              <span className="rd-deck-badge">
                                {uiLanguage === 'vi' ? 'Mặc định hệ thống' : 'System default'}
                              </span>
                            )}
                            {sameWord(deck.name, preferences.activeDeck) && (
                              <span className="rd-deck-badge active">
                                {uiLanguage === 'vi' ? 'Đang dùng để lưu từ' : 'Save destination'}
                              </span>
                            )}
                          </div>
                          <div data-label={ui('New')}>{counts.new}</div>
                          <div data-label={ui('Learning')}>{counts.learning}</div>
                          <div data-label={ui('Due')}>{counts.due}</div>
                          <div className="rd-row-actions">
                            <button
                              type="button"
                              className="rd-button primary small"
                              disabled={busy}
                              onClick={() => (total === 0 ? openAddWord(deck.name) : void startStudy(deck.name))}
                            >
                              {total === 0 ? (
                                <>
                                  <Plus size={15} />
                                  {copy('Add first word', 'Thêm từ đầu tiên')}
                                </>
                              ) : (
                                <>
                                  <Play size={15} /> {ui('Quick Learn')}
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              className="rd-button small"
                              onClick={() => selectDeck(deck.name, 'setup')}
                            >
                              <Settings2 size={15} /> {ui('Setup')}
                            </button>
                            <button
                              type="button"
                              className="rd-icon-button small"
                              disabled={busy || sameWord(deck.name, preferences.activeDeck)}
                              aria-label={
                                uiLanguage === 'vi'
                                  ? `Đặt ${deck.name} làm bộ từ lưu mặc định`
                                  : `Set ${deck.name} as save destination`
                              }
                              title={uiLanguage === 'vi' ? 'Đặt làm bộ từ lưu mặc định' : 'Set as save destination'}
                              onClick={() => void setSaveDeck(deck.name)}
                            >
                              <Star size={16} />
                            </button>
                            <button
                              type="button"
                              className="rd-icon-button small"
                              disabled={busy || sameWord(deck.name, 'My words')}
                              aria-label={`${ui('Rename Deck')}: ${deck.name}`}
                              title={
                                sameWord(deck.name, 'My words')
                                  ? uiLanguage === 'vi'
                                    ? 'Không thể đổi tên bộ từ hệ thống'
                                    : 'The system deck cannot be renamed'
                                  : ui('Rename Deck')
                              }
                              onClick={() => {
                                setDeckName(deck.name);
                                setFormName(deck.name);
                                setModal('rename');
                              }}
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              type="button"
                              className="rd-icon-button small"
                              disabled={busy || sameWord(deck.name, 'My words')}
                              aria-label={`${ui('Delete Deck')}: ${deck.name}`}
                              title={
                                sameWord(deck.name, 'My words')
                                  ? uiLanguage === 'vi'
                                    ? 'Không thể xóa bộ từ hệ thống'
                                    : 'The system deck cannot be deleted'
                                  : ui('Delete Deck')
                              }
                              onClick={(event) => {
                                deckDeleteTrigger.current = event.currentTarget;
                                setDeckName(deck.name);
                                deckDialog.current?.showModal();
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <Text className="rd-empty" tone="secondary" size="sm" role="status">
                      {decks.length
                        ? ui('Không tìm thấy Deck phù hợp.')
                        : ui('Chưa có Deck. Tạo Deck đầu tiên để bắt đầu.')}
                    </Text>
                  )}
                  <div className="rd-pager">
                    <span>
                      {filteredDecks.length} {ui('Deck')}
                    </span>
                    <div>
                      <button
                        type="button"
                        disabled={deckPage <= 1}
                        onClick={() => setDeckPage((page) => page - 1)}
                        aria-label={ui('Trang trước')}
                      >
                        <ChevronLeft size={17} />
                      </button>
                      <span>
                        {Math.min(deckPage, deckPages)} / {deckPages}
                      </span>
                      <button
                        type="button"
                        disabled={deckPage >= deckPages}
                        onClick={() => setDeckPage((page) => page + 1)}
                        aria-label={ui('Trang sau')}
                      >
                        <ChevronRight size={17} />
                      </button>
                    </div>
                  </div>
                </section>
              </>
            ) : view === 'detail' ? (
              <>
                <div className="rd-title-row">
                  <div>
                    <h1 tabIndex={-1}>{deckName}</h1>
                    <p>{ui('Tập trung vào từ trong Deck và phiên ôn tiếp theo.')}</p>
                  </div>
                  <button type="button" className="rd-button" onClick={goLibrary}>
                    <ArrowLeft size={16} /> {ui('My Decks')}
                  </button>
                </div>
                <section className="rd-hero">
                  <div className="rd-chips">
                    {sameWord(deckName, 'My words') && (
                      <span>{uiLanguage === 'vi' ? 'Mặc định hệ thống' : 'System default'}</span>
                    )}
                    {sameWord(deckName, preferences.activeDeck) && (
                      <span>{uiLanguage === 'vi' ? 'Đang dùng để lưu từ' : 'Save destination'}</span>
                    )}
                    <span>
                      {deckWordCount} {ui('Vocab')}
                    </span>
                    <span>{ui('Spaced Repetition')}</span>
                    <span>
                      {deckCounts.total
                        ? Math.round(
                            (selectedWords.filter((word) => (word.srs?.reps || 0) > 0).length / deckCounts.total) * 100,
                          )
                        : 0}
                      {ui('% đã ôn ít nhất một lần')}
                    </span>
                  </div>
                  {partialProgress && <p className="rd-setup-note">{partialProgress}</p>}
                  <div className="rd-queue">
                    <div>
                      <span>{ui('New')}</span>
                      <strong>{deckCounts.new}</strong>
                      <small>{ui('Chưa học')}</small>
                    </div>
                    <div>
                      <span>{ui('Learning')}</span>
                      <strong>{deckCounts.learning}</strong>
                      <small>{ui('Đang học · đến hạn')}</small>
                    </div>
                    <div>
                      <span>{ui('Due')}</span>
                      <strong>{deckCounts.due}</strong>
                      <small>{ui('Cần ôn hôm nay')}</small>
                    </div>
                  </div>
                  <div className="rd-hero-actions">
                    <div>
                      <button
                        type="button"
                        className="rd-button primary"
                        disabled={busy}
                        onClick={() => (deckWordCount === 0 ? openAddWord(deckName) : void startStudy(deckName))}
                      >
                        {deckWordCount === 0 ? (
                          <>
                            <Plus size={16} />
                            {copy('Add first word', 'Thêm từ đầu tiên')}
                          </>
                        ) : (
                          <>
                            <Play size={16} /> {ui('Quick Learn')}
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="rd-button"
                        onClick={() => {
                          if (sideOpen && tab === 'setup')
                            sidebarRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
                          else {
                            focusTarget.current = 'panel';
                            setTab('setup');
                            setSideOpen(true);
                          }
                        }}
                      >
                        <Settings2 size={16} /> {ui('Study Setup')}
                      </button>
                      {!sameWord(deckName, 'My words') && (
                        <>
                          <button
                            type="button"
                            className="rd-button"
                            onClick={() => {
                              setFormName(deckName);
                              setModal('rename');
                            }}
                          >
                            {ui('Rename Deck')}
                          </button>
                          <button
                            type="button"
                            className="rd-button"
                            disabled={busy}
                            onClick={(event) => {
                              deckDeleteTrigger.current = event.currentTarget;
                              deckDialog.current?.showModal();
                            }}
                          >
                            <Trash2 size={16} /> {ui('Delete Deck')}
                          </button>
                        </>
                      )}
                    </div>
                    <small>
                      {ui('Quick Learn')} ·{' '}
                      {selectedModes
                        .map((mode) =>
                          ui(
                            mode === 'flashcard'
                              ? 'Flashcard'
                              : mode === 'recall'
                                ? 'Active Recall'
                                : mode === 'quiz'
                                  ? 'Quick Quiz'
                                  : 'Dictation',
                          ),
                        )
                        .join(', ')}{' '}
                      / {settings.limit === 'all' ? ui('All') : settings.limit} {ui('Vocab')}
                    </small>
                  </div>
                </section>
                <section className="rd-panel" aria-label={ui('Vocab in this Deck')}>
                  {filterFailed && (
                    <div className="rd-alert" role="alert">
                      <p>
                        {uiLanguage === 'vi'
                          ? 'Không thể tải thêm kết quả tìm kiếm.'
                          : 'More search results could not load.'}
                      </p>
                      <button
                        type="button"
                        className="rd-button"
                        onClick={() => setFilterAttempt((attempt) => attempt + 1)}
                      >
                        {t(uiLanguage, 'tryAgain')}
                      </button>
                    </div>
                  )}
                  <div className="rd-panel-head">
                    <div>
                      <h2>{ui('Vocab in this Deck')}</h2>
                      <small>{ui('Tìm kiếm, lọc và nghe từ.')}</small>
                    </div>
                    <button type="button" className="rd-button small" onClick={() => openAddWord(deckName)}>
                      <Plus size={16} /> {ui('Add Vocab')}
                    </button>
                    <div className="rd-filters full">
                      <Input
                        wrapperClassName="rd-search"
                        leftAddon={<Search size={16} aria-hidden="true" />}
                        aria-label={ui('Tìm Vocab')}
                        placeholder={ui('Tìm Vocab…')}
                        value={wordSearch}
                        onChange={(event) => {
                          setWordSearch(event.currentTarget.value);
                          setWordPage(1);
                        }}
                      />
                      <Select
                        aria-label={ui('Lọc trạng thái')}
                        value={wordFilter}
                        onChange={(event) => {
                          setWordFilter(event.currentTarget.value);
                          setWordPage(1);
                        }}
                        options={[
                          { value: 'all', label: ui('All status') },
                          { value: 'new', label: ui('New') },
                          { value: 'learning', label: ui('Learning') },
                          { value: 'due', label: ui('Due now') },
                          { value: 'review', label: ui('Review') },
                          { value: 'mastered', label: ui('Mastered') },
                        ]}
                      />
                      <Select
                        aria-label={ui('Sắp xếp Vocab')}
                        value={wordSort}
                        onChange={(event) => {
                          setWordSort(event.currentTarget.value);
                          setWordPage(1);
                        }}
                        options={[
                          { value: 'saved', label: ui('Mới lưu') },
                          { value: 'alpha', label: 'A–Z' },
                          { value: 'due', label: ui('Due first') },
                        ]}
                      />
                    </div>
                  </div>
                  {selectedWordIds.size > 0 && (
                    <div
                      className="rd-batch-bar"
                      role="group"
                      aria-label={uiLanguage === 'vi' ? 'Thao tác hàng loạt' : 'Batch actions'}
                    >
                      <strong>{t(uiLanguage, 'selectedOnPageCount', { count: selectedWordIds.size })}</strong>
                      <button
                        type="button"
                        className="rd-button small"
                        disabled={busy}
                        onClick={() =>
                          setSelectedWordIds(new Set(filteredWords.flatMap((word) => (word.id ? [word.id] : []))))
                        }
                      >
                        {uiLanguage === 'vi'
                          ? `Chọn tất cả (${filteredWords.length})`
                          : `Select all (${filteredWords.length})`}
                      </button>
                      <button
                        type="button"
                        className="rd-button small"
                        disabled={busy}
                        onClick={() => setSelectedWordIds(new Set())}
                      >
                        {uiLanguage === 'vi' ? 'Bỏ chọn' : 'Clear selection'}
                      </button>
                      <select
                        aria-label={uiLanguage === 'vi' ? 'Bộ từ đích' : 'Destination deck'}
                        value={batchTargetDeck}
                        disabled={busy}
                        onChange={(event) => setBatchTargetDeck(event.target.value)}
                      >
                        <option value="">{uiLanguage === 'vi' ? 'Chọn bộ từ' : 'Choose deck'}</option>
                        {decks
                          .filter((deck) => deck.name !== deckName)
                          .map((deck) => (
                            <option key={deck.name} value={deck.name}>
                              {deck.name}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        className="rd-button small"
                        disabled={busy || !batchTargetDeck}
                        onClick={() => void batchAction('move')}
                      >
                        {uiLanguage === 'vi' ? 'Chuyển' : 'Move'}
                      </button>
                      <button
                        type="button"
                        className="rd-button small"
                        disabled={busy}
                        onClick={(event) => {
                          batchDeleteTrigger.current = event.currentTarget;
                          batchDeleteDialog.current?.showModal();
                        }}
                      >
                        <Trash2 size={15} /> {ui('Delete')}
                      </button>
                    </div>
                  )}
                  <div className="rd-word-head">
                    <input
                      type="checkbox"
                      aria-label={uiLanguage === 'vi' ? 'Chọn tất cả từ đang hiển thị' : 'Select all visible words'}
                      disabled={!shownWords.length || busy}
                      checked={
                        shownWords.length > 0 && shownWords.every((word) => word.id && selectedWordIds.has(word.id))
                      }
                      ref={(input) => {
                        if (input)
                          input.indeterminate =
                            shownWords.some((word) => word.id && selectedWordIds.has(word.id)) &&
                            !shownWords.every((word) => word.id && selectedWordIds.has(word.id));
                      }}
                      onChange={(event) =>
                        setSelectedWordIds((previous) => {
                          const next = new Set(previous);
                          for (const word of shownWords)
                            if (word.id) event.target.checked ? next.add(word.id) : next.delete(word.id);
                          return next;
                        })
                      }
                    />
                    <span>{ui('Vocab / Context')}</span>
                    <span>{ui('Status')}</span>
                    <span>{ui('Next review')}</span>
                    <span>{ui('Actions')}</span>
                  </div>
                  {shownWords.length ? (
                    shownWords.map((word) => (
                      <div className="rd-word-row" key={word.id || `${word.word}-${word.savedAt}`}>
                        <input
                          type="checkbox"
                          aria-label={uiLanguage === 'vi' ? `Chọn ${word.word}` : `Select ${word.word}`}
                          checked={Boolean(word.id && selectedWordIds.has(word.id))}
                          disabled={!word.id || busy}
                          onChange={(event) => {
                            const id = word.id;
                            if (!id) return;
                            const shift = (event.nativeEvent as MouseEvent).shiftKey;
                            setSelectedWordIds((previous) => {
                              const next = new Set(previous);
                              const first = shownWords.findIndex((item) => item.id === lastSelectedWord.current);
                              const last = shownWords.findIndex((item) => item.id === id);
                              const range =
                                shift && first >= 0
                                  ? shownWords.slice(Math.min(first, last), Math.max(first, last) + 1)
                                  : [word];
                              for (const item of range)
                                if (item.id) event.target.checked ? next.add(item.id) : next.delete(item.id);
                              return next;
                            });
                            lastSelectedWord.current = id;
                          }}
                        />
                        <div className="rd-word-name">
                          <strong>{word.word}</strong>
                          <small>{word.translation || word.context || ui('Chưa có câu ví dụ')}</small>
                        </div>
                        <div data-label={ui('Status')}>
                          <span className={`rd-status ${status(word).toLowerCase()}`}>{ui(status(word))}</span>
                        </div>
                        <div data-label={ui('Next review')}>
                          {!word.srs || word.srs.stage === 'new'
                            ? ui('Chưa học')
                            : isWordDue(word)
                              ? ui('Đến hạn')
                              : formatDate(word.srs.dueAt, uiLanguage)}
                        </div>
                        <div className="rd-word-actions">
                          <select
                            aria-label={t(uiLanguage, 'moveWord', { word: word.word })}
                            value={`deck:${word.deck}`}
                            disabled={busy}
                            onChange={(event) => {
                              const value = event.target.value;
                              if (value === 'create') {
                                setWordForNewDeck(word);
                                setFormName('');
                                setModal('deck');
                              } else void moveWord(word, value.slice(5));
                            }}
                          >
                            {decks.map((deck) => (
                              <option key={deck.name} value={`deck:${deck.name}`}>
                                {deck.name}
                              </option>
                            ))}
                            <option value="create">
                              {uiLanguage === 'vi' ? '+ Tạo bộ từ mới…' : '+ Create a new deck…'}
                            </option>
                          </select>
                          <button
                            type="button"
                            aria-label={t(uiLanguage, 'editWord', { word: word.word })}
                            onClick={() => {
                              setEditingWord(word);
                              setFormName(word.word);
                              setFormContext(word.context || '');
                              setFormTranslation(word.translation || '');
                              setFormPhonetic(word.phonetic || '');
                              setFormPartOfSpeech(word.partOfSpeech || '');
                              setFormSourceLanguage(word.sourceLanguage || 'en');
                              setFormTargetLanguage(word.targetLanguage || 'vi');
                              setModal('edit-word');
                            }}
                          >
                            <Pencil size={17} />
                          </button>
                          <button
                            type="button"
                            aria-label={`${t(uiLanguage, 'listen')} ${word.word}`}
                            onClick={() => speak(word.word, word.sourceLanguage)}
                          >
                            <Volume2 size={17} />
                          </button>
                          <button
                            type="button"
                            aria-label={t(uiLanguage, 'deleteWord', { word: word.word })}
                            onClick={() => void deleteWord(word)}
                            disabled={busy}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <Text className="rd-empty" tone="secondary" size="sm" role="status">
                      {selectedWords.length
                        ? ui('Không có từ phù hợp với bộ lọc.')
                        : ui('Deck này chưa có từ. Chọn Add Vocab để bắt đầu.')}
                    </Text>
                  )}
                  <div className="rd-pager">
                    <span>
                      {filteredWords.length} {ui('Vocab')}
                      {deckNextCursor && (
                        <>
                          {' '}
                          ·{' '}
                          <button
                            type="button"
                            className="rd-button small"
                            disabled={loadingMoreWords}
                            onClick={() => void loadMoreWords()}
                          >
                            {t(uiLanguage, loadingMoreWords ? 'loadingMoreWords' : 'loadMoreWords')}
                          </button>
                        </>
                      )}
                    </span>
                    <div>
                      <button
                        type="button"
                        disabled={wordPage <= 1}
                        onClick={() => setWordPage((page) => page - 1)}
                        aria-label={ui('Trang trước')}
                      >
                        <ChevronLeft size={17} />
                      </button>
                      <span>
                        {Math.min(wordPage, wordPages)} / {wordPages}
                      </span>
                      <button
                        type="button"
                        disabled={wordPage >= wordPages}
                        onClick={() => setWordPage((page) => page + 1)}
                        aria-label={ui('Trang sau')}
                      >
                        <ChevronRight size={17} />
                      </button>
                    </div>
                  </div>
                </section>
              </>
            ) : session && sessionDone ? (
              <div className="rd-study-layout">
                <section className="rd-complete rd-panel">
                  <StudySummary results={session.results} name={sessionName} language={uiLanguage} />
                  <div className="rd-study-actions">
                    <button type="button" className="rd-button" onClick={leaveStudy}>
                      <ArrowLeft size={16} />{' '}
                      {session.scope.kind === 'all-due' ? ui('Back to Decks') : ui('Back to Deck')}
                    </button>
                    {session.scope.kind === 'deck' && (
                      <button
                        type="button"
                        className="rd-button primary"
                        disabled={busy}
                        onClick={() => void startStudy(sessionName)}
                      >
                        <Play size={16} /> {ui('Quick Learn again')}
                      </button>
                    )}
                  </div>
                </section>
              </div>
            ) : current && session ? (
              <div className="rd-study-layout">
                <div className="rd-study-top">
                  <div>
                    <h1 tabIndex={-1}>
                      {activeMode === 'flashcard'
                        ? ui('Flashcard')
                        : activeMode === 'recall'
                          ? ui('Active Recall')
                          : activeMode === 'quiz'
                            ? ui('Quick Quiz')
                            : ui('Dictation')}
                    </h1>
                    <small role="status">
                      {ui('Vocab')} {session.results.length + 1} / {session.cards.length}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="rd-button small"
                    onClick={leaveStudy}
                    disabled={Boolean(pendingReview && !pendingReview.failure)}
                  >
                    <X size={15} /> {ui('End session')}
                  </button>
                </div>
                <div
                  className="rd-progress"
                  role="progressbar"
                  aria-label={ui('Session progress')}
                  aria-valuenow={session.results.length}
                  aria-valuemin={0}
                  aria-valuemax={session.cards.length}
                >
                  <span style={{ width: `${(session.results.length / session.cards.length) * 100}%` }} />
                </div>
                <div className="rd-study-card">
                  <div className="rd-study-cap">
                    <span>
                      <BookOpen size={16} aria-hidden="true" />
                      {current.deck || sessionName}
                    </span>
                    <span className={`rd-status ${status(current).toLowerCase()}`}>{ui(status(current))}</span>
                  </div>
                  {activeMode === 'flashcard' ? (
                    <div className="rd-study-center">
                      {!revealed && (
                        <span className="rd-prompt">
                          {session.settings.direction === 'vien'
                            ? copy('Which word matches this meaning?', 'Từ nào có nghĩa này?')
                            : copy('What does this word mean?', 'Từ này có nghĩa là gì?')}
                        </span>
                      )}
                      {session.settings.direction === 'vien' && !meaning && !meaningError ? (
                        <div className="rd-meaning-loading" role="status">
                          {ui('Đang tải nghĩa…')}
                        </div>
                      ) : (
                        <>
                          <strong className="rd-study-word">
                            {session.settings.direction === 'vien' ? meaning || current.word : current.word}
                          </strong>
                          {revealed ? (
                            <>
                              <div className="rd-translation" role="status">
                                {session.settings.direction === 'vien'
                                  ? current.word
                                  : meaningLoading
                                    ? ui('Đang tải nghĩa…')
                                    : meaning || ui(meaningError)}
                              </div>
                              {current.context && <p className="rd-example">{current.context}</p>}
                              {meaningError && (
                                <button
                                  type="button"
                                  className="rd-button small"
                                  onClick={() => void loadMeaning(current)}
                                >
                                  {ui('Thử lại nghĩa')}
                                </button>
                              )}
                            </>
                          ) : (
                            <p className="rd-pronunciation">
                              {session.settings.direction === 'vien'
                                ? t(uiLanguage, 'translateInto', { language: ui(languageName(current.sourceLanguage)) })
                                : `${ui(languageName(current.sourceLanguage))} · ${current.partOfSpeech || ui('Vocab')}`}
                            </p>
                          )}
                          {(session.settings.direction !== 'vien' || revealed) && (
                            <div className="rd-pronunciation">
                              {current.phonetic && <span>{current.phonetic} </span>}
                              <button
                                type="button"
                                className="rd-button small"
                                aria-label={`${t(uiLanguage, 'listen')} ${current.word}`}
                                onClick={() => speak(current.word, current.sourceLanguage)}
                              >
                                <Volume2 size={16} /> {t(uiLanguage, 'listen')}
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ) : activeMode === 'recall' ? (
                    <div className="rd-study-center">
                      <span className="rd-prompt">{copy('Fill in the missing word', 'Điền từ còn thiếu')}</span>
                      <p className="rd-cloze">{maskWordInContext(current.word, current.context)}</p>
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (answer.trim()) setChecked(true);
                        }}
                      >
                        <input
                          ref={answerInput}
                          spellCheck={false}
                          className="rd-input rd-answer"
                          aria-label={ui('Missing word')}
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          autoComplete="off"
                          disabled={checked}
                          required
                        />
                        {!checked && (
                          <button type="submit" className="rd-button primary" disabled={!answer.trim()}>
                            {ui('Check answer')}
                          </button>
                        )}
                      </form>
                      {checked && (
                        <p className="rd-feedback" role="status">
                          {sameWord(answer, current.word)
                            ? `✓ ${t(uiLanguage, 'correct')}`
                            : t(uiLanguage, 'correctAnswer', { word: current.word })}
                        </p>
                      )}
                    </div>
                  ) : activeMode === 'quiz' ? (
                    <div className="rd-study-center">
                      <span className="rd-prompt">{copy('Choose the meaning', 'Chọn nghĩa đúng')}</span>
                      <strong className="rd-study-word">{current.word}</strong>
                      {quizLoading ? (
                        <p className="rd-study-hint">{ui('Đang chuẩn bị đáp án…')}</p>
                      ) : activeQuiz ? (
                        <>
                          <div className="rd-quiz-options">
                            {activeQuiz.choices.map((choice, index) => (
                              <button
                                type="button"
                                key={choice}
                                disabled={checked}
                                className={`rd-button${checked ? (choice === activeQuiz.correct ? ' correct' : choice === answer ? ' incorrect' : '') : ''}`}
                                onClick={() => {
                                  setAnswer(choice);
                                  setChecked(true);
                                }}
                              >
                                {String.fromCharCode(65 + index)}. {choice}
                              </button>
                            ))}
                          </div>
                          {checked && (
                            <p className="rd-feedback" role="status">
                              {answer === activeQuiz.correct
                                ? `✓ ${t(uiLanguage, 'correct')}`
                                : t(uiLanguage, 'correctAnswer', { word: activeQuiz.correct })}
                            </p>
                          )}
                        </>
                      ) : (
                        <div className="rd-meaning-loading">
                          {ui(meaningError)}
                          <button
                            type="button"
                            className="rd-button small"
                            onClick={() => setQuizRetry((value) => value + 1)}
                          >
                            {ui('Thử lại')}
                          </button>
                          {quizFallbackModes.map((mode) => (
                            <button
                              type="button"
                              key={mode}
                              className="rd-button small"
                              onClick={() => switchCurrentMode(mode)}
                            >
                              {uiLanguage === 'vi' ? 'Chuyển sang' : 'Switch to'}{' '}
                              {mode === 'flashcard'
                                ? ui('Flashcard')
                                : mode === 'recall'
                                  ? ui('Active Recall')
                                  : ui('Dictation')}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rd-study-center">
                      <span className="rd-prompt">{copy('Listen and type the word', 'Nghe và gõ lại từ')}</span>
                      <button
                        type="button"
                        className="rd-button rd-audio"
                        onClick={() => speak(current.word, current.sourceLanguage)}
                      >
                        <Volume2 size={18} /> {ui('Play audio')}
                      </button>
                      <p className="rd-study-hint">
                        {ui('Nghe từ')} {ui(languageName(current.sourceLanguage))} {ui('và gõ lại.')}
                      </p>
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (answer.trim()) setChecked(true);
                        }}
                      >
                        <input
                          ref={answerInput}
                          className="rd-input rd-answer"
                          aria-label={ui('Nhập chính tả')}
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          disabled={checked}
                          autoComplete="off"
                          spellCheck={false}
                        />
                        {!checked && (
                          <button type="submit" className="rd-button primary" disabled={!answer.trim()}>
                            {t(uiLanguage, 'checkAnswer')}
                          </button>
                        )}
                      </form>
                      {checked && (
                        <p className="rd-feedback" role="status">
                          {sameWord(answer, current.word)
                            ? `✓ ${t(uiLanguage, 'correct')}`
                            : t(uiLanguage, 'correctAnswer', { word: current.word })}
                        </p>
                      )}
                    </div>
                  )}
                  {checked && activeMode !== 'quiz' && meaning && <p className="rd-answer-meaning">{meaning}</p>}
                  {canGrade ? (
                    <div className="rd-study-foot">
                      {copy('How well did you remember?', 'Bạn nhớ từ này ở mức nào?')}
                    </div>
                  ) : activeMode === 'flashcard' ? (
                    <div className="rd-study-foot">
                      {!revealed && (
                        <button
                          type="button"
                          className="rd-button primary rd-reveal"
                          onClick={reveal}
                          disabled={
                            Boolean(meaningLoading) ||
                            (session.settings.direction === 'vien' && !meaning && !meaningError)
                          }
                        >
                          {ui('Reveal answer')}
                        </button>
                      )}
                    </div>
                  ) : (
                    activeMode !== 'quiz' && (
                      <div className="rd-study-foot">
                        <button
                          type="button"
                          className="rd-button"
                          onClick={() => {
                            setChecked(true);
                          }}
                        >
                          {ui('Show answer')}
                        </button>
                      </div>
                    )
                  )}
                </div>
                {pendingReview &&
                  (!pendingReview.failure ? (
                    <p className="rd-session-note" role="status">
                      {copy('Saving review…', 'Đang lưu lượt ôn…')}
                    </p>
                  ) : pendingReview.failure !== 'retry' ? (
                    <div className="rd-review-retry" role="alert">
                      {pendingReview.failure === 'sign-in'
                        ? ui('Sign in again to save this review.')
                        : pendingReview.failure === 'missing'
                          ? ui('Word not found')
                          : copy(
                              'Rating rejected. Reopen your deck to refresh it.',
                              'Không lưu được đánh giá. Hãy mở lại bộ từ để cập nhật.',
                            )}
                      <button type="button" className="rd-button" onClick={goLibrary}>
                        {ui('Back to Decks')}
                      </button>
                    </div>
                  ) : (
                    <div className="rd-review-retry" role="alert">
                      <span>
                        {copy('Could not confirm this rating.', 'Chưa xác nhận được lượt ôn.')}{' '}
                        <strong>{ui(REVIEW_GRADE_LABELS[pendingReview.grade])}</strong>
                      </span>
                      <button
                        type="button"
                        autoFocus
                        className="rd-button primary"
                        onClick={() => void grade(pendingReview.grade)}
                      >
                        {t(uiLanguage, 'tryAgain')}
                      </button>
                    </div>
                  ))}
                {canGrade && !pendingReview && (
                  <ReviewGradeControls
                    ariaLabel={ui('Rate this review')}
                    className="rd-rating"
                    buttonClassName={(grade) => `rd-grade-${grade}`}
                    getLabel={(value, position) => `${position}. ${ui(REVIEW_GRADE_LABELS[value])}`}
                    getInterval={(value) => {
                      const interval = reviewInterval(current, value);
                      const unit =
                        interval.unit === 'day'
                          ? copy(interval.value === 1 ? 'day' : 'days', 'ngày')
                          : copy('min', 'phút');
                      return `${interval.value} ${unit}`;
                    }}
                    isDisabled={() => busy}
                    onGrade={(value) => {
                      void grade(value);
                    }}
                  />
                )}
                {!pendingReview && (canGrade || activeMode === 'flashcard') && (
                  <p className="rd-session-note">
                    {canGrade
                      ? copy(
                          '1–4 to rate · Each rating schedules your next review.',
                          'Nhấn 1–4 để đánh giá và lên lịch ôn tiếp theo.',
                        )
                      : copy('Press Space to reveal the answer', 'Nhấn phím cách để lật thẻ')}
                  </p>
                )}
              </div>
            ) : (
              <div className="rd-empty">{ui('Không tìm thấy từ trong phiên này.')}</div>
            )}
          </div>
        </div>
        {view === 'detail' && sideOpen && !loading && !loadError && !recoveringReview && (
          <aside
            ref={sidebarRef}
            className="rd-sidebar"
            style={{ '--rd-sidebar-width': `${sideWidth}%` } as React.CSSProperties}
            aria-label={ui('Thông tin và cấu hình Deck')}
          >
            <div
              className="rd-resizer"
              role="separator"
              tabIndex={0}
              aria-label={ui('Điều chỉnh độ rộng sidebar')}
              aria-orientation="vertical"
              aria-valuenow={sideWidth}
              aria-valuemin={27}
              aria-valuemax={55}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const bounds = event.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
                if (bounds)
                  setSideWidth(
                    Math.max(27, Math.min(55, Math.round(((bounds.right - event.clientX) / bounds.width) * 100))),
                  );
              }}
              onPointerUp={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId))
                  event.currentTarget.releasePointerCapture(event.pointerId);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                  setSideWidth((value) => Math.max(27, Math.min(55, value + (event.key === 'ArrowLeft' ? 2 : -2))));
                  event.preventDefault();
                }
              }}
            />
            <div
              className="rd-tabs"
              role="tablist"
              aria-label={ui('Thông tin Deck')}
              onKeyDown={(event) => {
                const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
                if (!keys.includes(event.key)) return;
                const tabs: Tab[] = ['overview', 'setup', 'activity', 'details'];
                const index = tabs.indexOf(tab);
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? tabs.length - 1
                      : (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
                event.preventDefault();
                setTab(tabs[next]!);
                event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
              }}
            >
              {(
                [
                  ['overview', BarChart3, ui('Overview')],
                  ['setup', Settings2, ui('Setup')],
                  ['activity', Clock3, ui('Activity')],
                  ['details', BookOpen, ui('Details')],
                ] as const
              ).map(([id, Icon, label]) => (
                <button
                  type="button"
                  role="tab"
                  id={`rd-tab-${id}`}
                  aria-controls="rd-tab-content"
                  tabIndex={tab === id ? 0 : -1}
                  aria-selected={tab === id}
                  key={id}
                  onClick={() => setTab(id)}
                >
                  <Icon size={17} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div
              className="rd-side-scroll"
              role="tabpanel"
              id="rd-tab-content"
              aria-labelledby={`rd-tab-${tab}`}
              tabIndex={0}
            >
              <div className="rd-side-content">
                {tab === 'overview' ? (
                  <>
                    <div className="rd-side-heading">
                      <div>
                        <h2>{deckName}</h2>
                      </div>
                    </div>
                    <div className="rd-side-metric">
                      <span>{ui('Vocab có thể học ngay')}</span>
                      <strong>{deckCounts.new + deckCounts.learning + deckCounts.due}</strong>
                      <small>
                        {deckCounts.due} {ui('Due ·')} {deckCounts.learning} {ui('Learning ·')} {deckCounts.new}{' '}
                        {ui('New')}
                      </small>
                    </div>
                    <div className="rd-side-row">
                      <span>{ui('Total Vocab')}</span>
                      <strong>{deckWordCount}</strong>
                    </div>
                    <div className="rd-side-row">
                      <span>{ui('Đến hạn hôm nay')}</span>
                      <strong>{deckCounts.due + deckCounts.learning}</strong>
                    </div>
                    <div className="rd-side-row">
                      <span>{ui('Deck đang chọn')}</span>
                      <strong>{deckName}</strong>
                    </div>
                    {partialProgress && <p className="rd-setup-note">{partialProgress}</p>}
                    <hr />
                    <h3>{ui('Quick actions')}</h3>
                    <div className="rd-side-actions">
                      <button
                        type="button"
                        className="rd-button primary"
                        disabled={busy}
                        onClick={() => void startStudy(deckName)}
                      >
                        <Play size={16} /> {ui('Learn now')}
                      </button>
                      <button type="button" className="rd-button" onClick={() => setTab('setup')}>
                        <Settings2 size={16} /> {ui('Setup')}
                      </button>
                    </div>
                    <div className="rd-info">
                      {ui('Ưu tiên mặc định: Due → Learning → New. Lịch ôn cập nhật sau khi bạn đánh giá từng từ.')}
                    </div>
                  </>
                ) : tab === 'setup' ? (
                  <>
                    <div className="rd-side-heading">
                      <div>
                        <h2>{ui('Study Setup')}</h2>
                      </div>
                    </div>
                    <p className="rd-side-intro">
                      {ui('Cấu hình phiên học của')} <strong>{deckName}</strong>.{' '}
                      {t(uiLanguage, settingsStorageUnavailable ? 'recallSettingsSessionOnly' : 'recallSettingsStored')}
                    </p>
                    {settingsSyncError && !settingsStorageUnavailable && (
                      <div className="rd-info" role="status">
                        {t(uiLanguage, 'recallSettingsSyncError')}{' '}
                        <button
                          type="button"
                          onClick={() =>
                            void settingsStore.current
                              ?.synchronize()
                              .then(() => setSettingsSyncError(false))
                              .catch(() => setSettingsSyncError(true))
                          }
                        >
                          {t(uiLanguage, 'tryAgain')}
                        </button>
                      </div>
                    )}
                    <fieldset className="rd-setting">
                      <legend>{ui('01 · Study order').replace(/^\d+\s*·\s*/, '')}</legend>
                      <div className="rd-choice-grid">
                        {(
                          [
                            ['priority', ui('SRS Priority'), ui('Ưu tiên từ đến hạn')],
                            ['sequential', ui('In Order'), ui('Theo thứ tự lưu')],
                            ['random', ui('Random'), ui('Xáo trộn')],
                          ] as const
                        ).map(([value, title, note]) => (
                          <Choice
                            key={value}
                            name="order"
                            value={value}
                            selected={settings.order === value}
                            title={title}
                            note={note}
                            onSelect={(order) => updateSettings({ order })}
                          />
                        ))}
                      </div>
                    </fieldset>
                    <fieldset className="rd-setting">
                      <legend>{ui('02 · Vocab scope').replace(/^\d+\s*·\s*/, '')}</legend>
                      <div className="rd-choice-grid">
                        {(
                          [
                            ['dueOnly', ui('Due Only'), ui('Chỉ từ đến hạn')],
                            ['dueNew', ui('Due + New'), ui('Đến hạn và chưa học')],
                            ['all', ui('All Vocab'), ui('Toàn bộ từ')],
                          ] as const
                        ).map(([value, title, note]) => (
                          <Choice
                            key={value}
                            name="scope"
                            value={value}
                            selected={settings.scope === value}
                            title={title}
                            note={note}
                            onSelect={(scope) => updateSettings({ scope })}
                          />
                        ))}
                      </div>
                    </fieldset>
                    <fieldset className="rd-setting">
                      <legend>{ui('03 · Learning mode').replace(/^\d+\s*·\s*/, '')}</legend>
                      <div className="rd-choice-grid">
                        {(
                          [
                            ['flashcard', ui('Flashcard'), ui('Lật từ và chấm nhớ')],
                            ['recall', ui('Active Recall'), ui('Điền từ trong câu')],
                            ['dictation', ui('Dictation'), ui('Nghe và viết lại')],
                            ['quiz', ui('Quick Quiz'), ui('Chọn nghĩa đúng')],
                          ] as const
                        ).map(([value, title, note]) => (
                          <label key={value} className={`rd-choice${selectedModes.includes(value) ? ' selected' : ''}`}>
                            <input
                              type="checkbox"
                              checked={selectedModes.includes(value)}
                              onChange={() => {
                                const modes = selectedModes.includes(value)
                                  ? selectedModes.filter((mode) => mode !== value)
                                  : [...selectedModes, value];
                                if (modes.length) updateSettings({ mode: modes[0], modes });
                              }}
                            />
                            <span>
                              <strong>{title}</strong>
                              <small>{note}</small>
                            </span>
                          </label>
                        ))}
                      </div>
                      <p className="rd-setup-note">
                        {uiLanguage === 'vi' ? 'Chọn ít nhất một chế độ.' : 'Choose at least one mode.'}
                      </p>
                    </fieldset>
                    <fieldset className="rd-setting">
                      <legend>{ui('04 · Session length').replace(/^\d+\s*·\s*/, '')}</legend>
                      <div className="rd-choice-grid">
                        {(
                          [
                            [5, '5 Vocab', ui('Phiên ngắn')],
                            [10, '10 Vocab', ui('Tiêu chuẩn')],
                            [20, '20 Vocab', ui('Phiên dài')],
                            ['all', ui('All'), ui('Không giới hạn')],
                          ] as const
                        ).map(([value, title, note]) => (
                          <Choice
                            key={value}
                            name="limit"
                            value={value}
                            selected={settings.limit === value}
                            title={title}
                            note={note}
                            onSelect={(limit) => {
                              setCustomLimit('');
                              updateSettings({ limit });
                            }}
                          />
                        ))}
                      </div>
                      <label className="rd-custom-limit">
                        <span>{uiLanguage === 'vi' ? 'Số từ tùy chỉnh (1–500)' : 'Custom word count (1–500)'}</span>
                        <input
                          className="rd-input"
                          type="number"
                          min="1"
                          max="500"
                          step="1"
                          value={customLimit}
                          aria-invalid={customLimitInvalid}
                          onChange={(event) => {
                            const value = event.target.value;
                            setCustomLimit(value);
                            if (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 500)
                              updateSettings({ limit: Number(value) });
                          }}
                        />
                      </label>
                      {customLimitInvalid && (
                        <p role="alert">
                          {uiLanguage === 'vi' ? 'Nhập số nguyên từ 1 đến 500.' : 'Enter a whole number from 1 to 500.'}
                        </p>
                      )}
                    </fieldset>
                    {selectedModes.includes('flashcard') && (
                      <fieldset className="rd-setting">
                        <legend>{ui('05 · Flashcard direction').replace(/^\d+\s*·\s*/, '')}</legend>
                        <div className="rd-choice-grid">
                          {(
                            [
                              ['envi', ui('Vocab → Meaning'), ui('Từ gốc trước')],
                              ['vien', ui('Meaning → Vocab'), ui('Nghĩa trước')],
                            ] as const
                          ).map(([value, title, note]) => (
                            <Choice
                              key={value}
                              name="direction"
                              value={value}
                              selected={settings.direction === value}
                              title={title}
                              note={note}
                              onSelect={(direction) => updateSettings({ direction })}
                            />
                          ))}
                        </div>
                      </fieldset>
                    )}
                    <div className="rd-setup-summary">
                      <div className="rd-side-row">
                        <span>{ui('Vocab trong phiên')}</span>
                        <strong>{preview.length}</strong>
                      </div>
                      <div className="rd-side-row">
                        <span>{ui('Thứ tự')}</span>
                        <strong>
                          {settings.order === 'priority'
                            ? ui('SRS Priority')
                            : settings.order === 'random'
                              ? ui('Random')
                              : ui('In Order')}
                        </strong>
                      </div>
                      <div className="rd-side-row">
                        <span>{ui('Chế độ')}</span>
                        <strong>
                          {selectedModes
                            .map((mode) =>
                              mode === 'flashcard'
                                ? ui('Flashcard')
                                : mode === 'recall'
                                  ? ui('Active Recall')
                                  : mode === 'quiz'
                                    ? ui('Quick Quiz')
                                    : ui('Dictation'),
                            )
                            .join(', ')}
                        </strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="rd-button primary rd-start"
                      onClick={() => startStudy()}
                      disabled={busy || (!preview.length && !wordsNextCursor) || customLimitInvalid}
                    >
                      <Play size={16} />{' '}
                      {wordsNextCursor ? (
                        uiLanguage === 'vi' ? (
                          'Bắt đầu học'
                        ) : (
                          'Start learning'
                        )
                      ) : (
                        <>
                          {ui('Start Learning (')}
                          {preview.length})
                        </>
                      )}
                    </button>
                    <p className="rd-setup-note">
                      {selectedModes.length === 1 && selectedModes[0] === 'recall'
                        ? ui('Chỉ từ có câu ví dụ phù hợp được đưa vào phiên.')
                        : t(
                            uiLanguage,
                            settingsStorageUnavailable ? 'recallSettingsSessionOnly' : 'recallSettingsStored',
                          )}
                    </p>
                  </>
                ) : tab === 'activity' ? (
                  <>
                    <div className="rd-side-heading">
                      <div>
                        <h2>{ui('Activity')}</h2>
                      </div>
                    </div>
                    {historyLoading ? (
                      <div className="rd-info" role="status">
                        {t(uiLanguage, 'reviewHistoryLoading')}
                      </div>
                    ) : historyError ? (
                      <div className="rd-info" role="alert">
                        {t(uiLanguage, 'reviewHistoryError')}{' '}
                        <button type="button" onClick={() => setHistoryVersion((value) => value + 1)}>
                          {t(uiLanguage, 'tryAgain')}
                        </button>
                      </div>
                    ) : reviewHistory.length ? (
                      reviewHistory.map((event) => (
                        <div className="rd-activity" key={event.id}>
                          <span className="rd-activity-dot" />
                          <div>
                            <strong>{event.word}</strong>
                            <small>
                              {new Intl.DateTimeFormat(uiLanguage === 'vi' ? 'vi-VN' : 'en-US', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              }).format(new Date(event.reviewedAt))}{' '}
                              · {ui(REVIEW_GRADE_LABELS[event.grade])}
                            </small>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="rd-info">{t(uiLanguage, 'reviewHistoryEmpty')}</div>
                    )}
                  </>
                ) : (
                  <>
                    <h2 className="rd-details-title">{ui('Deck details')}</h2>
                    <div className="rd-side-row">
                      <span>{ui('Deck name')}</span>
                      <strong>{deckName}</strong>
                    </div>
                    <div className="rd-side-row">
                      <span>{ui('Vocab')}</span>
                      <strong>{deckWordCount}</strong>
                    </div>
                    <div className="rd-side-row">
                      <span>{ui('Đã ôn')}</span>
                      <strong>{selectedWords.filter((word) => (word.srs?.reps || 0) > 0).length}</strong>
                    </div>
                    <div className="rd-side-row">
                      <span>{ui('Đến hạn')}</span>
                      <strong>{deckCounts.due + deckCounts.learning}</strong>
                    </div>
                    {partialProgress && <p className="rd-setup-note">{partialProgress}</p>}
                    <hr />
                    <div className="rd-side-actions">
                      <button type="button" className="rd-button" onClick={() => openAddWord(deckName)}>
                        <Plus size={16} /> {ui('Add Vocab')}
                      </button>
                      <button
                        type="button"
                        className="rd-button"
                        disabled={busy || sameWord(deckName, preferences.activeDeck)}
                        onClick={() => void setSaveDeck(deckName)}
                      >
                        <Star size={16} />{' '}
                        {uiLanguage === 'vi' ? 'Đặt làm bộ từ lưu mặc định' : 'Set as save destination'}
                      </button>
                      <button
                        type="button"
                        className="rd-button"
                        disabled={busy || sameWord(deckName, 'My words')}
                        onClick={() => {
                          setFormName(deckName);
                          setModal('rename');
                        }}
                      >
                        <Pencil size={16} /> {ui('Rename Deck')}
                      </button>
                      <button
                        type="button"
                        className="rd-button"
                        disabled={busy || sameWord(deckName, 'My words')}
                        onClick={(event) => {
                          deckDeleteTrigger.current = event.currentTarget;
                          deckDialog.current?.showModal();
                        }}
                      >
                        <Trash2 size={16} /> {ui('Delete Deck')}
                      </button>
                    </div>
                    <div className="rd-info">
                      {t(uiLanguage, settingsStorageUnavailable ? 'recallSettingsSessionOnly' : 'recallSettingsStored')}
                    </div>
                  </>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>
      <dialog
        ref={deckDialog}
        className="rd-confirm-dialog"
        aria-labelledby="delete-deck-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => deckDeleteTrigger.current?.focus()}
      >
        <div className="rd-modal-head">
          <div>
            <span className="rd-micro">{uiLanguage === 'vi' ? 'XÁC NHẬN XÓA' : 'CONFIRM DELETION'}</span>
            <h2 id="delete-deck-title">{ui('Delete Deck')}</h2>
          </div>
        </div>
        <div className="rd-modal-body">
          <p>{t(uiLanguage, 'deleteDeckPrompt', { deck: deckName })}</p>
        </div>
        <div className="rd-modal-actions">
          <button type="button" className="rd-button" onClick={() => deckDialog.current?.close()} disabled={busy}>
            {ui('Cancel')}
          </button>
          <button type="button" className="rd-button danger" onClick={() => void deleteDeck()} disabled={busy}>
            {ui('Delete')}
          </button>
        </div>
      </dialog>
      <dialog
        ref={batchDeleteDialog}
        className="rd-confirm-dialog"
        aria-labelledby="delete-words-title"
        onClose={() => batchDeleteTrigger.current?.focus()}
      >
        <div className="rd-modal-head">
          <h2 id="delete-words-title">{uiLanguage === 'vi' ? 'Xác nhận xóa' : 'Confirm deletion'}</h2>
        </div>
        <div className="rd-modal-body">
          <p>
            {uiLanguage === 'vi'
              ? `Xóa ${filteredWords.filter((word) => word.id && selectedWordIds.has(word.id)).length} từ đã chọn?`
              : `Delete ${filteredWords.filter((word) => word.id && selectedWordIds.has(word.id)).length} selected words?`}
          </p>
        </div>
        <div className="rd-modal-actions">
          <button type="button" className="rd-button" autoFocus onClick={() => batchDeleteDialog.current?.close()}>
            {ui('Cancel')}
          </button>
          <button
            type="button"
            className="rd-button danger"
            onClick={() => {
              batchDeleteDialog.current?.close();
              void batchAction('delete');
            }}
          >
            {ui('Delete')}
          </button>
        </div>
      </dialog>
      {modal && (
        <div
          className="rd-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) setModal(null);
          }}
        >
          <div
            ref={modalRef}
            tabIndex={-1}
            className="rd-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rd-modal-title"
          >
            <div className="rd-modal-head">
              <div>
                <span className="rd-micro">{modal === 'word' ? deckName : ui('DECK WORKSPACE / EDITOR')}</span>
                <h2 id="rd-modal-title">
                  {modal === 'deck'
                    ? ui('Create Deck')
                    : modal === 'rename'
                      ? ui('Rename Deck')
                      : modal === 'edit-word'
                        ? ui('Edit Vocab')
                        : ui('Add Vocab')}
                </h2>
              </div>
              <button
                type="button"
                className="rd-icon-button"
                onClick={() => setModal(null)}
                disabled={busy}
                aria-label={ui('Đóng')}
              >
                <X size={19} />
              </button>
            </div>
            <form onSubmit={(event) => void submitModal(event)}>
              <div className="rd-modal-body">
                {error && (
                  <div className="rd-alert" role="alert">
                    {ui(error)}
                  </div>
                )}
                <label>
                  {modal === 'word' || modal === 'edit-word' ? ui('Vocab') : ui('Deck name')}
                  <input
                    ref={vocabInput}
                    className="rd-input"
                    value={formName}
                    onChange={(event) => setFormName(event.target.value)}
                    required
                    maxLength={modal === 'word' || modal === 'edit-word' ? 100 : 60}
                    data-modal-initial-focus
                    placeholder={modal === 'word' ? ui('Ví dụ: figure out') : ui('Ví dụ: Academic Vocabulary')}
                  />
                </label>
                {(modal === 'word' || modal === 'edit-word') && (
                  <>
                    <div className="rd-language-fields">
                      <label>
                        {ui('Source language')}
                        <select
                          className="rd-input"
                          value={formSourceLanguage}
                          onChange={(event) => {
                            const next = event.target.value;
                            if (!isSelectableLanguageCode(next)) return;
                            if (next === formTargetLanguage) setFormTargetLanguage(next === 'en' ? 'vi' : 'en');
                            setFormSourceLanguage(next);
                          }}
                        >
                          {getLanguageOptions(formSourceLanguage).map((language) => {
                            const legacy = !isSelectableLanguageCode(language.code);
                            return (
                              <option key={language.code} value={language.code} disabled={legacy} hidden={legacy}>
                                {ui(language.label)}
                              </option>
                            );
                          })}
                        </select>
                      </label>
                      <label>
                        {ui('Translate to')}
                        <select
                          className="rd-input"
                          value={formTargetLanguage}
                          onChange={(event) => {
                            const next = event.target.value;
                            if (!isSelectableLanguageCode(next)) return;
                            if (next === formSourceLanguage) setFormSourceLanguage(next === 'en' ? 'vi' : 'en');
                            setFormTargetLanguage(next);
                          }}
                        >
                          {getLanguageOptions(formTargetLanguage).map((language) => {
                            const legacy = !isSelectableLanguageCode(language.code);
                            return (
                              <option key={language.code} value={language.code} disabled={legacy} hidden={legacy}>
                                {ui(language.label)}
                              </option>
                            );
                          })}
                        </select>
                      </label>
                    </div>
                    {modal === 'word' && (
                      <>
                        <button
                          type="button"
                          className="rd-button"
                          onClick={() => setAutoFillRetry((value) => value + 1)}
                          disabled={!formName.trim() || autoFillBusy}
                        >
                          {autoFillBusy ? ui('Looking up…') : ui('Auto-fill')}
                        </button>
                        {!!formSenses.length && (
                          <WebSenses
                            key={`${formName.trim()}:${formSourceLanguage}:${formTargetLanguage}:${autoFillRetry}`}
                            options={{
                              word: formName.trim(),
                              sourceLanguage: formSourceLanguage,
                              targetLanguage: formTargetLanguage,
                              owner: user?.id,
                              engine: preferences.translationEngine,
                              ...translationModel(preferences.translationEngine, preferences.siliconflowModel),
                            }}
                            getAccessToken={getAccessToken}
                            vi={uiLanguage === 'vi'}
                            senses={formSenses}
                            selected={selectedSense}
                            onSelect={(sense) => {
                              const fields = senseFields(sense, formName.trim());
                              setSelectedSense(sense);
                              setFormTranslation(fields.translation);
                              setFormLemma(fields.lemma);
                              setFormPartOfSpeech(fields.partOfSpeech);
                            }}
                          />
                        )}
                        {autoFillError && <p role="status">{ui(autoFillError)}</p>}
                      </>
                    )}
                    <label>
                      {ui('Pronunciation')}
                      <input
                        className="rd-input"
                        value={formPhonetic}
                        onChange={(event) => {
                          autoFillDirty.current.phonetic = true;
                          setFormPhonetic(event.target.value);
                        }}
                        maxLength={modal === 'edit-word' ? 80 : 120}
                      />
                    </label>
                    <label>
                      {ui('Part of speech')}
                      <input
                        className="rd-input"
                        value={formPartOfSpeech}
                        onChange={(event) => {
                          autoFillDirty.current.partOfSpeech = true;
                          setFormPartOfSpeech(event.target.value);
                        }}
                        maxLength={modal === 'edit-word' ? 40 : 80}
                      />
                    </label>
                    <label>
                      {ui('Example sentence')} <span>{ui('(optional)')}</span>
                      <textarea
                        className="rd-input"
                        value={formContext}
                        onChange={(event) => {
                          autoFillDirty.current.context = true;
                          setFormContext(event.target.value);
                        }}
                        maxLength={2000}
                        placeholder={ui('Example in context…')}
                      />
                    </label>
                    <label>
                      {ui('Meaning / Translation')} <span>{ui('(optional)')}</span>
                      <input
                        className="rd-input"
                        value={formTranslation}
                        onChange={(event) => {
                          autoFillDirty.current.translation = true;
                          setFormTranslation(event.target.value);
                        }}
                        maxLength={500}
                      />
                    </label>
                    {formContext && !maskWordInContext(formName, formContext) && (
                      <p>{ui('Gợi ý: Câu ví dụ có chứa từ đang học sẽ mở khóa chế độ điền từ Active Recall.')}</p>
                    )}
                    <p>{ui('Từ trùng với mục đã lưu có thể được chuyển vào Deck này.')}</p>
                  </>
                )}
              </div>
              {confirmation && (
                <div className="rd-alert" role="alert">
                  {ui(deletedWordNotice)}
                </div>
              )}
              <div className="rd-modal-actions">
                <button type="button" className="rd-button" onClick={() => setModal(null)} disabled={busy}>
                  {ui('Cancel')}
                </button>
                {modal === 'word' && !confirmation && (
                  <button type="submit" value="another" className="rd-button" disabled={busy}>
                    {ui('Save & Add another')}
                  </button>
                )}
                <button type="submit" className="rd-button primary" disabled={busy}>
                  <Check size={16} /> {busy ? ui('Saving…') : confirmation ? ui('Save again') : ui('Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
