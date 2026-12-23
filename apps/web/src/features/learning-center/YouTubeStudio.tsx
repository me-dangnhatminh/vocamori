'use client';

import {
  evaluateDictationAttempt,
  evaluateShadowingAttempt,
  segmentCaptionTokens,
  resolveSpeechLocale,
  vocabularyIdentity,
  confirmsWordSave,
  DEFAULT_DECK_NAME,
  DEFAULT_PREFERENCES,
  SUBTITLE_LANGUAGE_MODES,
  SELECTABLE_LANGUAGES,
  getLanguageOptions,
  isSelectableLanguageCode,
  translationModel,
  libraryDecks,
  resolveSaveDeck,
  formatPhonetic,
  selectPronunciation,
  senseFields,
  visibleSenses,
} from '@vocamori/shared';
import type {
  DictionaryResult,
  DictionarySense,
  DictationEvaluationResult,
  LearningSubtitleCue,
  SavedSentence,
  SavedWord,
  ShadowingEvaluationResult,
  SubtitleLanguageMode,
} from '@vocamori/shared';
import { DeckSaveControl } from '@vocamori/learning-ui/vocabulary';
import { LookupMeaning, LookupDefinition } from '@vocamori/learning-ui/lookup';
import '@vocamori/ui/styles.css';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  AudioLines,
  BookOpen,
  Bookmark,
  Captions,
  Check,
  ChevronDown,
  CircleStop,
  Copy,
  ExternalLink,
  FileText,
  Keyboard,
  Lightbulb,
  Mic,
  MicVocal,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Trash2,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { useLearningCenter } from './LearningCenterContext';
import { LearningCenterMenu } from './LearningCenterMenu';
import { YouTubePlayer } from './YouTubePlayer';
import type { YouTubePlayerApi } from './YouTubePlayer';
import {
  cueIndexForStudyTime,
  formatCueTime,
  parseTranscriptInput,
  parseUserCaptions,
  validateTranscriptDraft,
} from './captions';
import { requestStudioBridge, type StudioCaptionSnapshot } from './studio-bridge';
import { deletedWordNotice, readDeletionId } from '../vocabulary/deleted-word';
import { useUndoDeletion } from '../vocabulary/UndoDeletionProvider';
import type { TranscriptDraftRow } from './captions';
import {
  deleteCloudTranscript,
  fetchCloudTranscript,
  loadSavedTranscript,
  removeSavedTranscript,
  removeSyncedTranscriptCache,
  saveCloudTranscript,
  saveTranscript,
} from './transcript-storage';
import type { SavedTranscript, TranscriptSourceKind } from './transcript-storage';
import { extractYouTubeVideoId, youtubeWatchUrl } from './youtube';
import { YOUTUBE_RECOMMENDATIONS } from './youtube-recommendations';
import { useShadowingRecorder } from './use-shadowing-recorder';
import { loadSavedSentences } from '../vocabulary/load-sentences';
import { WebSenses } from '../dictionary/WebSenses';
import { lookupBilingual, resetLookupSession, lookupDictionary } from '../dictionary/client';
import { loadSavedWords } from '../vocabulary/load-words';
import { t, translateFixedUi } from '@vocamori/shared/i18n';

type PracticeMode = 'watch' | 'shadowing' | 'dictation';
type SidebarTab = 'subtitles' | 'words' | 'sentences' | 'sources';
type CollectionStatus = 'loading' | 'ready' | 'error';

const videoIdFromUrl = extractYouTubeVideoId;
const SUBTITLE_MODE_LABELS: Record<SubtitleLanguageMode, string> = {
  original: 'Original',
  target: 'Translation',
  bilingual: 'Bilingual',
  multilingual: 'Multilingual',
  blur: 'Blur',
};
const SIDEBAR_TABS = ['subtitles', 'words', 'sentences', 'sources'] as const;
const SEEK_STEPS_PER_SECOND = 10;

function PracticeModeIcon({ mode }: { mode: PracticeMode }) {
  if (mode === 'watch') return <Video aria-hidden="true" size={15} />;
  if (mode === 'shadowing') return <MicVocal aria-hidden="true" size={15} />;
  return <Keyboard aria-hidden="true" size={15} />;
}

function DictationMask({ source, attempt, hintCount }: { source: string; attempt: string; hintCount: number }) {
  const typedWords = attempt.trimStart().split(/\s+/u);
  let wordNumber = 0;
  return (
    <span className="lc-dictation-words" aria-hidden="true">
      {(source.match(/\S+|\s+/gu) || []).map((part, wordIndex) => {
        if (/^\s+$/u.test(part))
          return (
            <span key={wordIndex} className="lc-dictation-space">
              {' '}
            </span>
          );
        const typed = Array.from(typedWords[wordNumber] || '');
        const revealed = wordNumber < hintCount;
        wordNumber += 1;
        return (
          <span key={wordIndex} className="lc-dictation-word">
            {Array.from(part).map((character, characterIndex) => {
              if (!/[\p{L}\p{N}]/u.test(character))
                return (
                  <span key={characterIndex} className="lc-dictation-punctuation">
                    {character}
                  </span>
                );
              const value = typed[characterIndex];
              const shown = revealed ? character : value || '·';
              const className = revealed
                ? 'is-hint'
                : value
                  ? value.toLocaleLowerCase() === character.toLocaleLowerCase()
                    ? 'is-typed'
                    : 'is-mismatch'
                  : '';
              return (
                <span key={characterIndex} className={`lc-dictation-letter ${className}`}>
                  {shown}
                </span>
              );
            })}
          </span>
        );
      })}
    </span>
  );
}

type WordLookup = {
  lemma?: string;
  senses?: DictionarySense[];
  selected?: DictionarySense;
  word: string;
  context: string;
  timestampMs: number;
  phonetic: string;
  audioUrl: string;
  partOfSpeech: string;
  translation: string;
  definition: string;
  example: string;
  loading: boolean;
  saving: boolean;
  saved: boolean;
  error: string;
  sourceLanguage: string;
  targetLanguage: string;
  loadFailed?: boolean;
  deletionId?: string;
  pronunciations?: DictionaryResult['pronunciations'];
};
type LookupPosition = { left: number; top: number; maxHeight: number };

export default function YouTubeLearningPage() {
  const { user } = useLearningCenter();
  return <YouTubeLearningPageContent key={user?.id || 'anonymous'} />;
}

function YouTubeLearningPageContent() {
  const router = useRouter();
  const { id: videoId } = useParams<{ id: string }>();
  const { user, ready, getAccessToken, preferences, updatePreferences, uiLanguage } = useLearningCenter();
  const undoDeletion = useUndoDeletion();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const copy = (english: string, vietnamese: string) => (uiLanguage === 'vi' ? vietnamese : english);
  const [videoInput, setVideoInput] = useState('');
  const [videoInputError, setVideoInputError] = useState(false);
  const recommendation = YOUTUBE_RECOMMENDATIONS.find((item) => item.id === videoId);
  const videoTitle = recommendation?.title || copy('Your YouTube video', 'Video YouTube của bạn');
  const videoChannel = recommendation?.channel || 'YouTube';
  const [captionInput, setCaptionInput] = useState('');
  const [captionFileName, setCaptionFileName] = useState('');
  const [draftRows, setDraftRows] = useState<TranscriptDraftRow[]>([]);
  const [importError, setImportError] = useState('');
  const importLanguageDefault = isSelectableLanguageCode(preferences.sourceLanguage)
    ? preferences.sourceLanguage
    : DEFAULT_PREFERENCES.sourceLanguage;
  const [importLanguage, setImportLanguage] = useState(importLanguageDefault);
  const previewHeading = useRef<HTMLElement>(null);
  const fileReadVersion = useRef(0);
  const [importSourceKind, setImportSourceKind] = useState<TranscriptSourceKind>('paste');
  const [transcriptOrigin, setTranscriptOrigin] = useState<'catalog' | 'user' | null>(null);
  const [transcriptSaved, setTranscriptSaved] = useState(false);
  const [transcriptSourceKind, setTranscriptSourceKind] = useState<TranscriptSourceKind>('paste');
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [reloadTranscript, setReloadTranscript] = useState(0);
  const [transcriptOperation, setTranscriptOperation] = useState<'saving' | 'removing' | null>(null);
  const transcriptOperationRef = useRef<symbol | null>(null);
  const [transcriptFeedback, setTranscriptFeedback] = useState<'saved' | 'local' | 'session' | 'removed' | null>(null);
  const [transcriptError, setTranscriptError] = useState<'load' | 'remove' | 'local-remove' | null>(null);
  const [pendingTranscriptSave, setPendingTranscriptSave] = useState<Omit<SavedTranscript, 'savedAt'> | null>(null);
  const removeDialog = useRef<HTMLDialogElement>(null);
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const focusSource = useRef(false);
  const [cues, setCues] = useState<LearningSubtitleCue[]>([]);
  const [pendingTransfer, setPendingTransfer] = useState<
    (StudioCaptionSnapshot & { id: string; ownerId: string }) | null
  >(null);
  const [player, setPlayer] = useState<YouTubePlayerApi | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const progressRef = useRef<HTMLInputElement | null>(null);
  const timeLabelRef = useRef<HTMLSpanElement | null>(null);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('subtitles');
  const [wordsStatus, setWordsStatus] = useState<CollectionStatus>('loading');
  const [sentencesStatus, setSentencesStatus] = useState<CollectionStatus>('loading');
  const [wordsRevision, setWordsRevision] = useState(0);
  const [sentencesRevision, setSentencesRevision] = useState(0);
  const [playerError, setPlayerError] = useState('');
  const [playerRevision, setPlayerRevision] = useState(0);
  const [storedVideoWords, setSavedVideoWords] = useState<SavedWord[]>([]);
  const [storedVideoSentences, setSavedVideoSentences] = useState<SavedSentence[]>([]);
  const savedVideoWords = useMemo(
    () => storedVideoWords.filter((item) => !undoDeletion.isPending('words', item.id)),
    [storedVideoWords, undoDeletion],
  );
  const savedVideoSentences = useMemo(
    () => storedVideoSentences.filter((item) => !undoDeletion.isPending('sentences', item.id)),
    [storedVideoSentences, undoDeletion],
  );
  const [saveDecks, setSaveDecks] = useState<string[] | null>(null);
  const lookupDecks = libraryDecks(saveDecks ?? [preferences.activeDeck || DEFAULT_DECK_NAME], []);
  const activeDeck = resolveSaveDeck(lookupDecks, preferences.activeDeck);
  const [sidebarPercent, setSidebarPercent] = useState(36.07);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const resizingSidebar = useRef(false);
  const modePicker = useRef<HTMLDetailsElement | null>(null);
  const transcriptImport = useRef<HTMLDetailsElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const boundaryHandled = useRef('');
  const [rate, setRate] = useState(DEFAULT_PREFERENCES.subtitleSpeed);
  const [availableRates, setAvailableRates] = useState<number[]>([1]);
  const [languageMode, setLanguageMode] = useState<SubtitleLanguageMode>(DEFAULT_PREFERENCES.subtitleMode);
  const [sourceLanguage, setSourceLanguage] = useState(DEFAULT_PREFERENCES.sourceLanguage);
  const [targetLanguage, setTargetLanguage] = useState(DEFAULT_PREFERENCES.targetLanguage);
  const [secondaryLanguage, setSecondaryLanguage] = useState(DEFAULT_PREFERENCES.subtitleSecondaryLanguage);
  const secondaryLanguageOptions = getLanguageOptions(secondaryLanguage).filter(
    ({ code }) => code === secondaryLanguage || (code !== sourceLanguage && code !== targetLanguage),
  );
  function languageOption({ code, label }: ReturnType<typeof getLanguageOptions>[number]) {
    const isSelectable = isSelectableLanguageCode(code);
    return (
      <option key={code} value={code} hidden={!isSelectable} disabled={!isSelectable}>
        {ui(label)}
      </option>
    );
  }
  const [autoPause, setAutoPause] = useState(DEFAULT_PREFERENCES.autoPauseSubtitle);
  const [loopCue, setLoopCue] = useState(false);
  const [dictationHintCount, setDictationHintCount] = useState(0);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('watch');
  const [attempt, setAttempt] = useState('');
  const [evaluation, setEvaluation] = useState<{
    cueId: string;
    mode: PracticeMode;
    value: DictationEvaluationResult | ShadowingEvaluationResult;
  } | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const translationConfiguration = useRef('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [copiedCueId, setCopiedCueId] = useState('');
  const [savedCueIds, setSavedCueIds] = useState<Set<string>>(() => new Set());
  const [savingCueIds, setSavingCueIds] = useState<Set<string>>(() => new Set());
  const savingCueIdsRef = useRef(new Set<string>());
  const sentenceMutationIds = useRef(new Map<string, string>());
  const studyRevision = useRef(0);
  const catalogLoad = useRef<AbortController | null>(null);
  const [transcriptDetached, setTranscriptDetached] = useState(false);
  const shadowResultRef = useRef<HTMLDivElement | null>(null);
  const lookupRequest = useRef<AbortController | null>(null);
  const savingLookups = useRef(new Set<AbortController>());
  const deckSelectionRevision = useRef(0);
  const lookupTrigger = useRef<HTMLButtonElement | null>(null);
  const lookupPopup = useRef<HTMLElement | null>(null);
  const [lookupPosition, setLookupPosition] = useState<LookupPosition | null>(null);
  const videoSwitcher = useRef<HTMLDetailsElement | null>(null);
  const transcriptList = useRef<HTMLDivElement | null>(null);
  const [lookup, setLookup] = useState<WordLookup | null>(null);
  const lookupPronunciation = selectPronunciation(lookup?.pronunciations, preferences.pronunciationAccent);
  const lookupPhonetic = formatPhonetic(lookupPronunciation?.phonetic || lookup?.phonetic);
  const previousVideoId = useRef(videoId);
  useEffect(() => {
    if (sidebarVisible && sidebarTab === 'sources' && focusSource.current) {
      focusSource.current = false;
      if (transcriptImport.current) transcriptImport.current.open = true;
      sourceInput.current?.focus();
    }
  }, [sidebarVisible, sidebarTab]);
  useEffect(() => {
    const selector =
      '.lc-youtube-page details.yt-mode-picker[open], .lc-youtube-page details.lc-cue-settings[open], .lc-youtube-page details.lc-video-switcher[open]';
    const closeMenus = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      document.querySelectorAll<HTMLDetailsElement>(selector).forEach((menu) => {
        if (event instanceof KeyboardEvent || !(event.target instanceof Node) || !menu.contains(event.target)) {
          if (event instanceof KeyboardEvent && menu.contains(document.activeElement))
            menu.querySelector('summary')?.focus();
          menu.open = false;
        }
      });
    };
    document.addEventListener('pointerdown', closeMenus);
    document.addEventListener('keydown', closeMenus);
    return () => {
      document.removeEventListener('pointerdown', closeMenus);
      document.removeEventListener('keydown', closeMenus);
    };
  }, []);
  const viewScope = useRef({ owner: user?.id, videoId, generation: 0 });
  if (viewScope.current.owner !== user?.id || viewScope.current.videoId !== videoId) {
    viewScope.current = { owner: user?.id, videoId, generation: viewScope.current.generation + 1 };
  }

  const cue = cues[activeIndex] || null;
  const {
    speechAvailable,
    audioCaptureAvailable,
    listening,
    startingRecording,
    recordedAudioUrl,
    recordedAudioPlayer,
    resetShadowingCapture,
    disposeShadowingCapture,
    toggleShadowingRecording,
    playOwnRecording,
  } = useShadowingRecorder({
    context: `${videoId}:${cue?.id || ''}:${practiceMode}`,
    enabled: Boolean(cue),
    sourceLanguage,
    player,
    setAttempt,
    clearEvaluation: () => setEvaluation(null),
    setError,
  });

  useEffect(() => {
    if (!ready || user) return;
    const destination = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    router.replace(
      window.location.hash.startsWith('#lingora-transfer=') ? `/?returnTo=${encodeURIComponent(destination)}` : '/',
    );
  }, [ready, router, user]);
  useEffect(() => {
    const committed = (event: Event) => {
      const detail = (event as CustomEvent<{ owner: string; kind: string; id: string }>).detail;
      if (detail?.owner !== user?.id) return;
      if (detail.kind === 'words') setSavedVideoWords((items) => items.filter((item) => item.id !== detail.id));
      if (detail.kind === 'sentences') setSavedVideoSentences((items) => items.filter((item) => item.id !== detail.id));
    };
    window.addEventListener('vocamori-deletion-committed', committed);
    return () => window.removeEventListener('vocamori-deletion-committed', committed);
  }, [user?.id]);
  useEffect(() => {
    const onRestored = (event: Event) => {
      const detail = (event as CustomEvent<{ owner: string; kind: string }>).detail;
      if (detail?.owner && detail.owner === user?.id && detail.kind === 'words') setWordsRevision((value) => value + 1);
    };
    window.addEventListener('vocamori-deletion-superseded', onRestored);
    return () => window.removeEventListener('vocamori-deletion-superseded', onRestored);
  }, [user?.id]);
  useEffect(() => {
    if (!transcriptOrigin) setSourceLanguage(preferences.sourceLanguage);
    if (!captionInput) setImportLanguage(importLanguageDefault);
    setTargetLanguage(preferences.targetLanguage);
    setSecondaryLanguage(preferences.subtitleSecondaryLanguage);
    setLanguageMode(preferences.subtitleMode);
    setAutoPause(preferences.autoPauseSubtitle);
  }, [preferences, transcriptOrigin]);
  useEffect(() => {
    if (player && availableRates.includes(preferences.subtitleSpeed)) player.setPlaybackRate(preferences.subtitleSpeed);
  }, [player, availableRates, preferences.subtitleSpeed]);
  function savePreference(patch: Parameters<typeof updatePreferences>[0]) {
    void updatePreferences(patch).catch((failure) =>
      setError(failure instanceof Error ? failure.message : 'Unable to save preferences.'),
    );
  }
  useEffect(() => {
    if (previousVideoId.current === videoId) return;
    previousVideoId.current = videoId;
    resetShadowingCapture();
    lookupRequest.current?.abort();
    setLookup(null);
    setVideoInput('');
    setVideoInputError(false);
    setPlayer(null);
    setCues([]);
    setCaptionInput('');
    setCaptionFileName('');
    setDraftRows([]);
    setImportError('');
    fileReadVersion.current++;
    setTranscriptOrigin(null);
    setTranslations({});
    setSavedCueIds(new Set());
    setCopiedCueId('');
    setTranscriptDetached(false);
    setSidebarTab('subtitles');
    setSavedVideoWords([]);
    setSavedVideoSentences([]);
    removeDialog.current?.close();
    transcriptOperationRef.current = null;
    setTranscriptOperation(null);
    setTranscriptFeedback(null);
    setTranscriptError(null);
    setPendingTranscriptSave(null);
    setPlayerError('');
    setSavingCueIds(new Set());
    savingCueIdsRef.current.clear();
    sentenceMutationIds.current.clear();
    studyRevision.current += 1;
    setActiveIndex(0);
    activeIndexRef.current = 0;
    setPracticeMode('watch');
    setLoopCue(false);
    setError('');
    setMessage('');
  }, [videoId]);
  useEffect(() => {
    if (!user || transcriptOperationRef.current) return;
    const controller = new AbortController();
    catalogLoad.current = controller;
    const catalog = YOUTUBE_RECOMMENDATIONS.find((item) => item.id === videoId);
    setTranscriptLoading(true);
    setCues([]);
    setTranscriptOrigin(null);
    setTranscriptSaved(false);
    setActiveIndex(0);
    activeIndexRef.current = 0;
    let localSaved: ReturnType<typeof loadSavedTranscript> = null;
    const openTrack = (track: SavedTranscript) => {
      setCues(track.cues);
      setSourceLanguage(track.language);
      setTranscriptOrigin('user');
      setTranscriptSaved(true);
      setTranscriptSourceKind(track.sourceKind);
      setTranscriptLoading(false);
    };
    try {
      localSaved = loadSavedTranscript(window.localStorage, user.id, videoId);
      if (localSaved) openTrack(localSaved);
    } catch {
      /* Storage may be disabled; cloud and catalog lessons can still load. */
    }
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token && !controller.signal.aborted) throw new Error('Sign in to check synced captions.');
        if (token && !controller.signal.aborted) {
          const remote = await fetchCloudTranscript(
            { Authorization: `Bearer ${token}` },
            videoId,
            AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
          );
          if (controller.signal.aborted) return;
          if (
            remote &&
            (!localSaved ||
              remote.savedAt > localSaved.savedAt ||
              (localSaved.cloudSaved &&
                (remote.savedAt !== localSaved.savedAt ||
                  remote.language !== localSaved.language ||
                  remote.sourceKind !== localSaved.sourceKind)))
          ) {
            try {
              saveTranscript(window.localStorage, user.id, { ...remote, cloudSaved: true }, remote.savedAt);
            } catch {
              /* Local cache is best-effort. */
            }
            openTrack(remote);
            return;
          }
          if (!remote && localSaved?.cloudSaved) {
            try {
              removeSyncedTranscriptCache(window.localStorage, user.id, videoId);
              localSaved = loadSavedTranscript(window.localStorage, user.id, videoId);
            } catch {
              localSaved = null;
            }
            if (localSaved) openTrack(localSaved);
            else {
              setCues([]);
              setTranscriptOrigin(null);
              setTranscriptSaved(false);
            }
          }
        }
      } catch {
        if (!controller.signal.aborted && !localSaved && !catalog?.transcriptPath) setTranscriptError('load');
      }
      if (localSaved || controller.signal.aborted) return;
      if (!catalog?.transcriptPath) {
        setTranscriptLoading(false);
        return;
      }
      try {
        const response = await fetch(catalog.transcriptPath, { signal: controller.signal });
        if (!response.ok) throw new Error('Unable to load the curated transcript.');
        const parsed = parseUserCaptions(await response.text());
        if (controller.signal.aborted) return;
        setCues(parsed);
        setSourceLanguage('en');
        setTranscriptOrigin('catalog');
        setError('');
      } catch {
        if (!controller.signal.aborted) setTranscriptError('load');
      } finally {
        if (!controller.signal.aborted) setTranscriptLoading(false);
      }
    })();
    return () => {
      controller.abort();
      if (catalogLoad.current === controller) catalogLoad.current = null;
    };
  }, [user?.id, videoId, reloadTranscript, getAccessToken]);
  useEffect(() => {
    if (!user || transcriptLoading) return;
    const id = new URLSearchParams(window.location.hash.slice(1)).get('lingora-transfer');
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    let active = true;
    void (async () => {
      let transfer: StudioCaptionSnapshot | null = null;
      for (let attempt = 0; active && attempt < 8 && !transfer; attempt++) {
        transfer = await requestStudioBridge('read-studio-caption-transfer', id, user.id);
        if (!transfer && active) await new Promise((resolve) => window.setTimeout(resolve, 500));
      }
      if (!active) return;
      if (!transfer || transfer.data.videoId !== videoId) {
        setError('Caption transfer unavailable. You can import a transcript instead.');
        return;
      }
      setPendingTransfer({ id, ownerId: user.id, ...transfer });
    })();
    return () => {
      active = false;
    };
  }, [user?.id, videoId, transcriptLoading]);

  function applyStudioTransfer(transfer: StudioCaptionSnapshot & { id: string; ownerId: string }) {
    if (!user || transcriptOperationRef.current || transfer.ownerId !== user.id || transfer.data.videoId !== videoId)
      return;
    if (transfer.expiresAt <= Date.now()) {
      setPendingTransfer(null);
      setError('Caption transfer unavailable. You can import a transcript instead.');
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      return;
    }
    const { data } = transfer;
    if (!data.cues.length) {
      setMessage('No captions have been captured yet. Turn on captions and watch a little, or import a transcript.');
    } else {
      const parsed = validateTranscriptDraft(
        data.cues.map((cue) => ({
          start: formatCueTime(cue.startMs),
          end: formatCueTime(cue.endMs),
          text: cue.sourceText,
        })),
      );
      catalogLoad.current?.abort();
      setCues(parsed);
      setSourceLanguage(data.language);
      setTranscriptOrigin('user');
      setTranscriptSourceKind('extension');
      setActiveIndex(0);
      activeIndexRef.current = 0;
      setTranslations({});
      void persistTranscript({ videoId, language: data.language, sourceKind: 'extension', cues: parsed });
      setMessage(
        `${ui('Partial captions captured on YouTube')}: ${parsed.length} · ${formatCueTime(parsed[0]!.startMs)}–${formatCueTime(parsed[parsed.length - 1]!.endMs)} · ${ui('Times are estimated')}${data.truncated ? ` · ${ui('Capture limit reached')}` : ''}`,
      );
    }
    setPendingTransfer(null);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    void requestStudioBridge('ack-studio-caption-transfer', transfer.id, user.id);
  }

  useEffect(() => {
    if (pendingTransfer && (pendingTransfer.ownerId !== user?.id || pendingTransfer.data.videoId !== videoId)) {
      setPendingTransfer(null);
      return;
    }
    if (pendingTransfer && !transcriptLoading && !cues.length && !transcriptOperation)
      applyStudioTransfer(pendingTransfer);
  }, [pendingTransfer, transcriptLoading, transcriptOperation, cues.length, user?.id, videoId]);
  useEffect(() => {
    if (!user || !videoId) return;
    const controller = new AbortController();
    setWordsStatus('loading');
    void (async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in to load saved items.');
      if (controller.signal.aborted) return;
      const headers = { Authorization: `Bearer ${token}` };
      const words = await loadSavedWords(headers, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setSavedVideoWords(words.filter((item) => videoIdFromUrl(item.url) === videoId));
        setWordsStatus('ready');
      }
    })().catch(() => {
      if (!controller.signal.aborted) setWordsStatus('error');
    });
    return () => controller.abort();
  }, [getAccessToken, user?.id, videoId, wordsRevision]);
  useEffect(() => {
    if (!user || !videoId) return;
    const controller = new AbortController();
    setSentencesStatus('loading');
    void (async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in to load saved items.');
      if (controller.signal.aborted) return;
      const headers = { Authorization: `Bearer ${token}` };
      const sentences = await loadSavedSentences(headers, controller.signal);
      if (!controller.signal.aborted) {
        setSavedVideoSentences(sentences.filter((item) => videoIdFromUrl(item.sourceUrl) === videoId));
        setSentencesStatus('ready');
      }
    })().catch(() => {
      if (!controller.signal.aborted) setSentencesStatus('error');
    });
    return () => controller.abort();
  }, [getAccessToken, user?.id, videoId, sentencesRevision]);
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    void (async () => {
      const token = await getAccessToken();
      if (!token || controller.signal.aborted) return;
      const response = await fetch('/api/decks', {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      const result = (await response.json()) as { decks?: Array<{ name: string }> };
      if (!controller.signal.aborted && response.ok && Array.isArray(result.decks))
        setSaveDecks(result.decks.map((deck) => deck.name));
    })().catch(() => {});
    return () => controller.abort();
  }, [getAccessToken, user?.id, lookup?.word]);
  useEffect(() => {
    const ids = cues
      .filter((cue) =>
        savedVideoSentences.some(
          (sentence) =>
            sentence.timestampMs !== null &&
            Math.abs(sentence.timestampMs - cue.startMs) < 500 &&
            sentence.sourceText.trim() === cue.sourceText.trim(),
        ),
      )
      .map((cue) => cue.id);
    setSavedCueIds((previous) =>
      previous.size === ids.length && ids.every((id) => previous.has(id)) ? previous : new Set(ids),
    );
  }, [cues, savedVideoSentences]);
  useEffect(() => {
    if (!player) return;
    const seconds = Number(new URLSearchParams(window.location.search).get('t'));
    if (Number.isFinite(seconds) && seconds > 0 && seconds < 864000) player.seekTo(seconds, true);
  }, [player, videoId]);
  useEffect(() => () => lookupRequest.current?.abort(), []);
  useEffect(() => {
    if (!player) return;
    setAvailableRates(player.getAvailablePlaybackRates());
    const timer = window.setInterval(() => {
      const playerState = player.getPlayerState();
      const ended = playerState === 0;
      const duration = Math.max(0, player.getDuration());
      const reportedSeconds = Math.max(0, player.getCurrentTime());
      // After a seek to the end, YouTube can still report the previous current time.
      const seconds = ended && duration > 0 ? duration : reportedSeconds;
      const progress = progressRef.current;
      if (progress) {
        const max = Math.max(1, Math.ceil(duration * SEEK_STEPS_PER_SECOND) / SEEK_STEPS_PER_SECOND);
        progress.max = String(max);
        progress.value = String(ended && duration > 0 ? max : Math.min(seconds, max));
      }
      if (timeLabelRef.current)
        timeLabelRef.current.textContent = `${formatPlaybackTime(seconds)} / ${formatPlaybackTime(duration)}`;
      const playing = playerState === 1;
      setIsPlaying((current) => (current === playing ? current : playing));
      if (practiceMode === 'shadowing' && (listening || startingRecording)) return;
      const currentTime = reportedSeconds * 1000;
      const previous = cues[activeIndexRef.current];
      if (
        previous &&
        currentTime >= previous.endMs &&
        currentTime < previous.endMs + 1000 &&
        boundaryHandled.current !== previous.id
      ) {
        boundaryHandled.current = previous.id;
        if (loopCue) {
          player.seekTo(previous.startMs / 1000, true);
          player.playVideo();
          boundaryHandled.current = '';
          return;
        }
        if (autoPause) player.pauseVideo();
      }
      const index = cueIndexForStudyTime(cues, seconds * 1000);
      if (index !== activeIndexRef.current) {
        activeIndexRef.current = index;
        boundaryHandled.current = '';
        setActiveIndex(index);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [autoPause, cues, listening, loopCue, player, practiceMode, startingRecording]);

  const result = evaluation?.cueId === cue?.id && evaluation?.mode === practiceMode ? evaluation.value : null;
  useEffect(() => {
    if (practiceMode === 'shadowing' && result) shadowResultRef.current?.scrollIntoView({ block: 'nearest' });
  }, [practiceMode, result]);
  useEffect(() => {
    resetShadowingCapture();
    setAttempt('');
    setEvaluation(null);
    setDictationHintCount(0);
    return disposeShadowingCapture;
  }, [cue?.id, practiceMode, videoId]);
  useEffect(() => {
    if (!lookup) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      lookupRequest.current?.abort();
      setLookup(null);
      lookupTrigger.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lookup]);
  useLayoutEffect(() => {
    if (!lookup) return;
    const popup = lookupPopup.current;
    if (!popup) return;
    const position = () => {
      const trigger = lookupTrigger.current;
      if (!trigger?.isConnected) {
        setLookup(null);
        return;
      }
      const anchor = trigger.getBoundingClientRect();
      const scrollArea = trigger.closest('.transcript-list, .lc-media-area');
      const visibleArea = scrollArea?.getBoundingClientRect();
      if (
        anchor.bottom <= 0 ||
        anchor.top >= window.innerHeight ||
        anchor.right <= 0 ||
        anchor.left >= window.innerWidth ||
        (visibleArea && (anchor.bottom <= visibleArea.top || anchor.top >= visibleArea.bottom))
      ) {
        setLookup(null);
        return;
      }
      const card = popup.getBoundingClientRect();
      const contentHeight = Math.max(card.height, popup.scrollHeight + 2);
      const margin = 12;
      const gap = 10;
      const left = Math.max(margin, Math.min(anchor.left, window.innerWidth - card.width - margin));
      const belowSpace = Math.max(0, window.innerHeight - anchor.bottom - gap - margin);
      const aboveSpace = Math.max(0, anchor.top - gap - margin);
      const effectiveHeight = Math.max(contentHeight, 260);
      const placeBelow = belowSpace >= effectiveHeight || belowSpace >= aboveSpace;
      const maxHeight = Math.min(500, placeBelow ? belowSpace : aboveSpace);
      const top = placeBelow
        ? anchor.bottom + gap
        : Math.max(margin, anchor.top - Math.min(contentHeight, maxHeight) - gap);
      setLookupPosition((current) =>
        current?.left === left && current.top === top && current.maxHeight === maxHeight
          ? current
          : { left, top, maxHeight },
      );
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(popup);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [lookup]);
  useEffect(() => {
    if (!lookup) return;
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (lookupPopup.current?.contains(event.target) || lookupTrigger.current?.contains(event.target)) return;
      lookupRequest.current?.abort();
      setLookup(null);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [lookup]);
  useEffect(() => {
    const list = transcriptList.current;
    if (!list || transcriptDetached) return;
    const active = list.querySelector<HTMLElement>("[data-active-cue='true']");
    if (!active) return;
    list.scrollTo({
      top:
        list.scrollTop + active.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [activeIndex, cues.length, transcriptDetached]);
  function returnToActiveCue() {
    const list = transcriptList.current;
    const active = list?.querySelector<HTMLElement>("[data-active-cue='true']");
    if (!list || !active) return;
    list.scrollTo({
      top:
        list.scrollTop + active.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
    setTranscriptDetached(false);
    active.querySelector<HTMLElement>('button')?.focus();
  }
  useEffect(() => {
    if (
      languageMode === 'multilingual' &&
      (secondaryLanguage === sourceLanguage || secondaryLanguage === targetLanguage)
    ) {
      const fallback = SELECTABLE_LANGUAGES.find(
        (lang) => lang.code !== sourceLanguage && lang.code !== targetLanguage,
      );
      if (fallback) setSecondaryLanguage(fallback.code);
    }
  }, [languageMode, secondaryLanguage, sourceLanguage, targetLanguage]);
  useEffect(() => {
    setTranslations({});
  }, [preferences.captionEngine, preferences.siliconflowModel]);
  useEffect(() => {
    if (!cue || languageMode === 'original') return;
    const nearby = cues.slice(Math.max(0, activeIndex - 1), activeIndex + 2);
    const configuration = JSON.stringify([preferences.captionEngine, preferences.siliconflowModel]);
    const configurationChanged = translationConfiguration.current !== configuration;
    translationConfiguration.current = configuration;
    const requests = nearby.map((item) => ({ item, language: targetLanguage }));
    if (languageMode === 'multilingual') requests.push({ item: cue, language: secondaryLanguage });
    const pending = requests.filter(
      ({ item, language }, index, all) =>
        language !== sourceLanguage &&
        (configurationChanged || !translations[`${item.id}:${language}`]) &&
        all.findIndex((candidate) => candidate.item.id === item.id && candidate.language === language) === index,
    );
    const tokenPromise =
      preferences.captionEngine === 'siliconflow' ? getAccessToken().catch(() => null) : Promise.resolve(null);
    const controllers = pending.map(({ item, language }) => {
      const controller = new AbortController();
      void tokenPromise
        .then((token) =>
          fetch('/api/translate', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            signal: controller.signal,
            body: JSON.stringify({
              text: item.sourceText,
              sourceLanguage,
              targetLanguage: language,
              engine: preferences.captionEngine,
              ...translationModel(preferences.captionEngine, preferences.siliconflowModel),
            }),
          }),
        )
        .then(async (response) => {
          const body = (await response.json()) as { translation?: string };
          return response.ok ? body.translation : undefined;
        })
        .then((value) => {
          if (!controller.signal.aborted)
            setTranslations((current) => ({
              ...current,
              [`${item.id}:${language}`]: value || 'Translation unavailable',
            }));
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setTranslations((current) => ({ ...current, [`${item.id}:${language}`]: 'Translation unavailable' }));
        });
      return controller;
    });
    return () => controllers.forEach((controller) => controller.abort());
  }, [
    activeIndex,
    cue?.id,
    cues,
    languageMode,
    secondaryLanguage,
    sourceLanguage,
    targetLanguage,
    preferences.captionEngine,
    preferences.siliconflowModel,
    getAccessToken,
  ]);

  function openVideo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = youtubeWatchUrl(String(new FormData(event.currentTarget).get('video') ?? ''));
    if (!url) {
      setVideoInputError(true);
      videoSwitcher.current?.querySelector('input')?.focus();
      return;
    }
    setVideoInputError(false);
    setError('');
    setMessage('');
    const id = new URL(url).searchParams.get('v') || '';
    videoSwitcher.current?.querySelector('summary')?.focus();
    videoSwitcher.current?.removeAttribute('open');
    if (id !== videoId) router.push(`/learning/youtube/${encodeURIComponent(id)}`);
  }
  useEffect(() => resetLookupSession(user?.id), [user?.id]);
  async function lookupWord(raw: string) {
    const word = raw.replace(/^[^\p{L}]+|[^\p{L}\p{M}]+$/gu, '');
    if (!word || word.length > 100 || !cue) return;
    player?.pauseVideo();
    lookupRequest.current?.abort();
    const controller = new AbortController();
    lookupRequest.current = controller;
    setLookupPosition(null);
    const base: WordLookup = {
      word,
      context: cue.sourceText,
      timestampMs: cue.startMs,
      phonetic: '',
      audioUrl: '',
      partOfSpeech: '',
      translation: '',
      definition: '',
      example: '',
      loading: true,
      saving: false,
      sourceLanguage,
      targetLanguage,
      saved: savedVideoWords.some((item) => item.word.toLocaleLowerCase() === word.toLocaleLowerCase()),
      error: '',
    };
    setLookup(base);
    try {
      const token = preferences.translationEngine === 'siliconflow' ? await getAccessToken().catch(() => null) : null;
      if (controller.signal.aborted) return;
      const result = await lookupBilingual(
        {
          word,
          sourceLanguage,
          targetLanguage,
          owner: user?.id,
          engine: preferences.translationEngine,
          ...translationModel(preferences.translationEngine, preferences.siliconflowModel),
          token,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result) {
        const { entry, senses, translation } = result;
        const selected = visibleSenses(senses)[0];
        const definition = entry?.definitions[0];
        setLookup({
          ...base,
          loading: false,
          selected,
          senses,
          phonetic: entry?.phonetic || '',
          audioUrl: entry?.audio || '',
          pronunciations: entry?.pronunciations,
          definition: definition?.definition || '',
          example: definition?.example || '',
          ...(selected
            ? senseFields(selected, word)
            : { translation, partOfSpeech: definition?.partOfSpeech || '', lemma: entry?.lemma }),
        });
        return;
      }
      const [{ entry: dictionary, available }, translationResponse] = await Promise.all([
        lookupDictionary(word, controller.signal),
        fetch('/api/translate', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({
            text: word,
            sourceLanguage,
            targetLanguage,
            engine: preferences.translationEngine,
            ...translationModel(preferences.translationEngine, preferences.siliconflowModel),
          }),
          signal: controller.signal,
        }),
      ]);
      const translated = (await translationResponse.json()) as { translation?: string };
      if (controller.signal.aborted) return;
      const definition = dictionary?.definitions[0];
      const loadFailed = !translationResponse.ok && !available;
      setLookup({
        ...base,
        phonetic: dictionary?.phonetic || '',
        audioUrl: dictionary?.audio || '',
        pronunciations: dictionary?.pronunciations,
        partOfSpeech: definition?.partOfSpeech || '',
        translation: translationResponse.ok ? translated.translation || '' : '',
        definition: definition?.definition || '',
        example: definition?.example || '',
        loading: false,
        loadFailed,
        error: loadFailed ? 'Lookup unavailable. Try again.' : '',
      });
    } catch {
      if (!controller.signal.aborted)
        setLookup({ ...base, loading: false, loadFailed: true, error: 'Lookup unavailable. Try again.' });
    }
  }

  async function saveLookupWord() {
    const request = lookupRequest.current;
    if (
      !lookup ||
      !request ||
      request.signal.aborted ||
      lookup.loading ||
      lookup.saved ||
      savingLookups.current.has(request)
    )
      return;
    const { sourceLanguage, targetLanguage } = lookup;
    const generation = viewScope.current.generation;
    const isCurrentLookup = () =>
      lookupRequest.current === request && !request.signal.aborted && viewScope.current.generation === generation;
    savingLookups.current.add(request);
    setLookup({ ...lookup, saving: true, error: '' });
    // Bound the whole action, including token refresh and the local Undo check.
    // A delayed previous attempt must never release a newer retry's lock.
    const deadline = new AbortController();
    const timer = window.setTimeout(() => {
      deadline.abort();
      savingLookups.current.delete(request);
      setLookup((value) =>
        value && isCurrentLookup()
          ? { ...value, saving: false, error: 'Save not confirmed. Check your Deck before retrying.' }
          : value,
      );
    }, 15000);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in again to save this word.');
      if (deadline.signal.aborted || viewScope.current.generation !== generation) return;
      await undoDeletion.prepareWordSave({
        word: lookup.word,
        ...(lookup.lemma ? { lemma: lookup.lemma } : {}),
        sourceLanguage,
        targetLanguage,
        partOfSpeech: lookup.partOfSpeech || 'unknown',
      });
      if (deadline.signal.aborted || viewScope.current.generation !== generation) return;
      const response = await fetch('/api/words', {
        method: 'POST',
        signal: deadline.signal,
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          word: lookup.word,
          lemma: lookup.lemma,
          deletionId: lookup.deletionId,
          context: lookup.context,
          translation: lookup.translation,
          phonetic: lookupPhonetic,
          partOfSpeech: lookup.partOfSpeech || 'unknown',
          sourceLanguage,
          targetLanguage,
          url: `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(lookup.timestampMs / 1000)}s`,
          savedAt: Date.now(),
          deck: activeDeck,
        }),
      });
      if (response.status === 409) {
        const deletionId = readDeletionId(await response.json().catch(() => null));
        if (deletionId && !deadline.signal.aborted) {
          setLookup((value) => (value && isCurrentLookup() ? { ...value, deletionId } : value));
          return;
        }
      }
      if (!response.ok) throw new Error('Unable to save word.');
      if (response.redirected || !confirmsWordSave(await response.json().catch(() => null)))
        throw new Error('Save not confirmed. Check your Deck before retrying.');
      if (deadline.signal.aborted || viewScope.current.generation !== generation) return;
      setLookup((value) => (value && isCurrentLookup() ? { ...value, saved: true, deletionId: undefined } : value));
      setWordsRevision((value) => value + 1);
    } catch (failure) {
      if (deadline.signal.aborted) return;
      setLookup((value) =>
        value && isCurrentLookup()
          ? { ...value, error: failure instanceof Error ? failure.message : 'Unable to save word.' }
          : value,
      );
    } finally {
      window.clearTimeout(timer);
      if (!deadline.signal.aborted) {
        savingLookups.current.delete(request);
        setLookup((value) => (value && isCurrentLookup() ? { ...value, saving: false } : value));
      }
    }
  }

  async function selectLookupDeck(deck: string) {
    if (!lookupDecks.includes(deck)) return;
    const generation = viewScope.current.generation;
    const revision = ++deckSelectionRevision.current;
    try {
      await updatePreferences({ activeDeck: deck });
    } catch {
      if (viewScope.current.generation === generation && deckSelectionRevision.current === revision) {
        setError('Unable to sync the selected Deck.');
      }
    }
  }
  function wordButtons(text: string) {
    return segmentCaptionTokens(text, sourceLanguage).map((part, index) =>
      part.isWord ? (
        <button
          key={`${index}-${part.text}`}
          type="button"
          className="lc-lookup-token"
          aria-haspopup="dialog"
          onClick={(event) => {
            lookupTrigger.current = event.currentTarget;
            void lookupWord(part.text);
          }}
        >
          {part.text}
        </button>
      ) : (
        <span key={`${index}-${part.text}`}>{part.text}</span>
      ),
    );
  }
  function showTranscriptSource() {
    if (sidebarVisible && sidebarTab === 'sources') {
      if (transcriptImport.current) transcriptImport.current.open = true;
      sourceInput.current?.focus();
      return;
    }
    focusSource.current = true;
    setSidebarVisible(true);
    setSidebarTab('sources');
  }

  function retryTranscript() {
    if (transcriptOperationRef.current) return;
    setTranscriptError(null);
    setReloadTranscript((value) => value + 1);
  }

  async function persistTranscript(track: Omit<SavedTranscript, 'savedAt'>) {
    if (!user || transcriptOperationRef.current) return;
    const operation = Symbol();
    transcriptOperationRef.current = operation;
    setTranscriptOperation('saving');
    setTranscriptError(null);
    setTranscriptFeedback(null);
    setPendingTranscriptSave(null);
    let localSaved = false;
    try {
      const saved = saveTranscript(window.localStorage, user.id, track);
      localSaved = true;
      if (saved.evictedCount)
        setMessage(
          copy(
            'This browser reached its eight-track limit and replaced the oldest track.',
            'Trình duyệt đã đủ tám bản phụ đề và đã thay bản cũ nhất.',
          ),
        );
    } catch {
      /* A browser may block storage while cloud persistence is available. */
    }
    setTranscriptSaved(localSaved);
    try {
      const token = await getAccessToken();
      if (!token || transcriptOperationRef.current !== operation) throw new Error('Session unavailable');
      const result = await saveCloudTranscript({ Authorization: `Bearer ${token}` }, track);
      if (transcriptOperationRef.current !== operation) return;
      try {
        saveTranscript(window.localStorage, user.id, { ...track, cloudSaved: true }, result.savedAt);
      } catch {
        /* The account copy remains available when browser storage is disabled. */
      }
      setTranscriptSaved(true);
      setTranscriptFeedback('saved');
      if (result.evictedCount)
        setMessage(
          copy(
            'Your account reached its eight-track limit and replaced the oldest track.',
            'Tài khoản đã đủ tám bản phụ đề và đã thay bản cũ nhất.',
          ),
        );
    } catch {
      if (transcriptOperationRef.current !== operation) return;
      setPendingTranscriptSave(track);
      setTranscriptFeedback(localSaved ? 'local' : 'session');
    } finally {
      if (transcriptOperationRef.current === operation) {
        transcriptOperationRef.current = null;
        setTranscriptOperation(null);
      }
    }
  }

  function prepareCaptions(event: React.FormEvent) {
    event.preventDefault();
    try {
      const rows = parseTranscriptInput(captionInput);
      setDraftRows(rows);
      setError('');
      setMessage('');
      setImportError('');
      requestAnimationFrame(() => previewHeading.current?.focus());
    } catch (failure) {
      setImportError(failure instanceof Error ? failure.message : 'Invalid caption file.');
    }
  }

  async function uploadCaptionFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = '';
    const version = ++fileReadVersion.current;
    setImportError('');
    const sizeError = 'Transcript is too large (200,000 characters maximum).';
    if (file.size > 800_000) {
      setImportError(sizeError);
      return;
    }
    try {
      const value = await file.text();
      if (version !== fileReadVersion.current) return;
      if (value.length > 200_000) {
        setImportError(sizeError);
        return;
      }
      setCaptionInput(value);
      setCaptionFileName(file.name);
      setDraftRows([]);
      setImportSourceKind('file');
    } catch {
      if (version === fileReadVersion.current) setImportError('Unable to read subtitle file.');
    }
  }

  function applyCaptions() {
    if (!user || transcriptOperationRef.current) return;
    try {
      const parsed = validateTranscriptDraft(draftRows);
      catalogLoad.current?.abort();
      setTranscriptLoading(false);
      resetShadowingCapture();
      setCues(parsed);
      setActiveIndex(0);
      activeIndexRef.current = 0;
      setSavedCueIds(new Set());
      setCopiedCueId('');
      setTranscriptDetached(false);
      studyRevision.current += 1;
      setSavingCueIds(new Set());
      savingCueIdsRef.current.clear();
      sentenceMutationIds.current.clear();
      setTranslations({});
      setError('');
      setMessage('');
      setImportError('');
      setTranscriptOrigin('user');
      setTranscriptSourceKind(importSourceKind);
      setSourceLanguage(importLanguage);
      setDraftRows([]);
      setCaptionInput('');
      setCaptionFileName('');
      setSidebarTab('subtitles');
      requestAnimationFrame(() => document.getElementById('studio-tab-subtitles')?.focus());
      void persistTranscript({ videoId, language: importLanguage, sourceKind: importSourceKind, cues: parsed });
    } catch (failure) {
      setImportError(failure instanceof Error ? failure.message : 'Invalid transcript.');
    }
  }

  async function removeTranscript() {
    if (!user || transcriptOperationRef.current) return;
    const operation = Symbol();
    transcriptOperationRef.current = operation;
    catalogLoad.current?.abort();
    setTranscriptLoading(false);
    setTranscriptOperation('removing');
    let accountRemoved = transcriptError === 'local-remove';
    setTranscriptError(null);
    try {
      if (transcriptSaved) {
        if (!accountRemoved) {
          const token = await getAccessToken();
          if (!token || transcriptOperationRef.current !== operation) throw new Error('Session unavailable');
          await deleteCloudTranscript({ Authorization: `Bearer ${token}` }, videoId);
          accountRemoved = true;
        }
        removeSavedTranscript(window.localStorage, user.id, videoId);
      }
      if (transcriptOperationRef.current !== operation) return;
      removeDialog.current?.close();
      resetShadowingCapture();
      setDraftRows([]);
      setCaptionInput('');
      setCaptionFileName('');
      setTranslations({});
      setSavedCueIds(new Set());
      setCopiedCueId('');
      setTranscriptDetached(false);
      studyRevision.current += 1;
      setSavingCueIds(new Set());
      savingCueIdsRef.current.clear();
      sentenceMutationIds.current.clear();
      setCues([]);
      setTranscriptOrigin(null);
      setTranscriptSaved(false);
      setActiveIndex(0);
      activeIndexRef.current = 0;
      setPracticeMode('watch');
      setLoopCue(false);
      setPendingTranscriptSave(null);
      setError('');
      setMessage('');
      setTranscriptFeedback(transcriptSaved ? 'removed' : null);
      setReloadTranscript((value) => value + 1);
      requestAnimationFrame(() => document.getElementById('studio-tab-subtitles')?.focus());
    } catch {
      if (transcriptOperationRef.current === operation) setTranscriptError(accountRemoved ? 'local-remove' : 'remove');
    } finally {
      if (transcriptOperationRef.current === operation) {
        transcriptOperationRef.current = null;
        setTranscriptOperation(null);
      }
    }
  }
  function seekCue(index: number) {
    const selected = cues[index];
    if (!selected) return;
    resetShadowingCapture();
    activeIndexRef.current = index;
    boundaryHandled.current = '';
    setActiveIndex(index);
    player?.seekTo(selected.startMs / 1000, true);
  }
  function replayCue() {
    if (!cue) return;
    recordedAudioPlayer.current?.pause();
    boundaryHandled.current = '';
    player?.seekTo(cue.startMs / 1000, true);
    player?.playVideo();
  }
  function seekVideo(seconds: number) {
    if (!player) return;
    const duration = player.getDuration();
    const position = duration > 0 ? Math.min(seconds, duration) : seconds;
    player.seekTo(position, true);
    if (timeLabelRef.current)
      timeLabelRef.current.textContent = `${formatPlaybackTime(position)} / ${formatPlaybackTime(duration)}`;
  }
  function formatPlaybackTime(seconds: number) {
    const value = Math.floor(Math.max(0, seconds));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  }
  function resizeSidebar(clientX: number) {
    const bounds = workspaceRef.current?.getBoundingClientRect();
    if (!bounds) return;
    setSidebarPercent(Math.max(26, Math.min(57, ((bounds.right - clientX) / bounds.width) * 100)));
  }
  function stepCue(delta: -1 | 1) {
    const next = activeIndex + delta;
    if (next < 0 || next >= cues.length) return;
    seekCue(next);
    player?.playVideo();
  }
  function switchPractice(mode: PracticeMode) {
    modePicker.current?.querySelector('summary')?.focus();
    modePicker.current?.removeAttribute('open');
    if (mode === practiceMode) return;
    lookupRequest.current?.abort();
    setLookup(null);
    resetShadowingCapture();
    setPracticeMode(mode);
    setEvaluation(null);
    setAttempt('');
    setLoopCue(false);
    if (mode !== 'watch') player?.pauseVideo();
  }
  function checkAttempt(event: React.FormEvent) {
    event.preventDefault();
    if (!cue || !attempt.trim()) return;
    setEvaluation({
      cueId: cue.id,
      mode: practiceMode,
      value:
        practiceMode === 'dictation'
          ? evaluateDictationAttempt(cue.sourceText, attempt)
          : evaluateShadowingAttempt(cue.sourceText, attempt),
    });
  }
  function speakSaved(text: string, language: string) {
    if (!('speechSynthesis' in window)) {
      setError('Speech playback is unavailable.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = resolveSpeechLocale(language, preferences.pronunciationAccent);
    window.speechSynthesis.speak(utterance);
  }
  async function deleteSaved(kind: 'words' | 'sentences', id: string | undefined) {
    if (!id) {
      setError('This item is not yet available to delete. Reload the lesson.');
      return;
    }
    try {
      const label =
        kind === 'words'
          ? storedVideoWords.find((item) => item.id === id)?.word
          : storedVideoSentences.find((item) => item.id === id)?.sourceText;
      const target = kind === 'words' ? storedVideoWords.find((item) => item.id === id)?.targetLanguage : undefined;
      const word = kind === 'words' ? storedVideoWords.find((item) => item.id === id) : undefined;
      await undoDeletion.stage(
        kind,
        id,
        label || ui('Saved item'),
        target,
        word ? vocabularyIdentity(word) : undefined,
        word?.revision,
        user?.id ?? null,
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to delete this item.');
    }
  }
  async function copyCue(selected: LearningSubtitleCue) {
    try {
      await navigator.clipboard.writeText(selected.sourceText);
      setCopiedCueId(selected.id);
    } catch {
      setError('Unable to copy this sentence. Check clipboard access.');
    }
  }
  async function saveCue(selected: LearningSubtitleCue | null = cue) {
    if (!selected || !videoId || savedCueIds.has(selected.id) || savingCueIdsRef.current.has(selected.id)) return;
    savingCueIdsRef.current.add(selected.id);
    setSavingCueIds((current) => new Set(current).add(selected.id));
    const revision = studyRevision.current;
    const mutationId = sentenceMutationIds.current.get(selected.id) || crypto.randomUUID();
    sentenceMutationIds.current.set(selected.id, mutationId);
    setMessage('');
    setError('');
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in again to save this sentence.');
      const translationKey = `${selected.id}:${targetLanguage}`;
      let translatedText: string =
        targetLanguage === sourceLanguage ? selected.sourceText : translations[translationKey] || '';
      if (!translatedText || translatedText === 'Translation unavailable') {
        const translationResponse = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            text: selected.sourceText,
            sourceLanguage,
            targetLanguage,
            engine: preferences.captionEngine,
            ...translationModel(preferences.captionEngine, preferences.siliconflowModel),
          }),
        });
        const body = (await translationResponse.json().catch(() => ({}))) as { translation?: string };
        translatedText = translationResponse.ok ? body.translation?.trim() || '' : '';
        if (!translatedText) throw new Error('Translation unavailable. Try again before saving this sentence.');
        if (revision === studyRevision.current)
          setTranslations((current) => ({ ...current, [translationKey]: translatedText }));
      }
      const response = await fetch('/api/sentences', {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          sourceText: selected.sourceText,
          translatedText,
          sourceLanguage,
          targetLanguage,
          sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
          timestampMs: selected.startMs,
          clientMutationId: mutationId,
        }),
      });
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error || 'Unable to save this sentence.');
      }
      if (revision === studyRevision.current) {
        const body = (await response.json()) as { sentence?: SavedSentence };
        if (body.sentence) setSavedVideoSentences((items) => [...items, body.sentence!]);
        setSavedCueIds((current) => new Set(current).add(selected.id));
        setMessage('Sentence saved to your collection.');
      }
    } catch (failure) {
      if (revision === studyRevision.current)
        setError(failure instanceof Error ? failure.message : 'Unable to save this sentence.');
    } finally {
      if (revision === studyRevision.current) {
        savingCueIdsRef.current.delete(selected.id);
        setSavingCueIds((current) => {
          const next = new Set(current);
          next.delete(selected.id);
          return next;
        });
      }
    }
  }

  if (!ready)
    return (
      <main className="lc-shell lc-youtube-page lc-studio-wait">
        <p role="status">{copy('Opening your lesson…', 'Đang mở bài học…')}</p>
      </main>
    );
  if (!user) return null;
  const transcriptNotice =
    transcriptOperation === 'saving'
      ? copy('Saving captions to your account…', 'Đang lưu phụ đề vào tài khoản…')
      : transcriptFeedback === 'saved'
        ? copy('Captions saved to your account.', 'Đã lưu phụ đề vào tài khoản.')
        : transcriptFeedback === 'local'
          ? copy(
              'Captions are saved in this browser. Account sync failed.',
              'Phụ đề đã lưu trên trình duyệt này. Không thể đồng bộ vào tài khoản.',
            )
          : transcriptFeedback === 'session'
            ? copy(
                'Captions are available for this session. Saving failed.',
                'Bạn có thể dùng phụ đề trong phiên này. Không thể lưu phụ đề.',
              )
            : transcriptFeedback === 'removed'
              ? copy(
                  'Saved captions removed from your account and this browser.',
                  'Đã xóa phụ đề đã lưu khỏi tài khoản và trình duyệt này.',
                )
              : '';
  const savedItemsNotice = (status: CollectionStatus, retry: () => void) =>
    status === 'loading' ? (
      <p className="lc-saved-empty" role="status">
        {copy('Loading saved items…', 'Đang tải mục đã lưu…')}
      </p>
    ) : status === 'error' ? (
      <div className="lc-panel-feedback">
        <p role="alert">{copy('Saved items could not load.', 'Không thể tải mục đã lưu.')}</p>
        <button type="button" onClick={retry}>
          {t(uiLanguage, 'tryAgain')}
        </button>
      </div>
    ) : null;
  const targetText = cue
    ? targetLanguage === sourceLanguage
      ? cue.sourceText
      : translations[`${cue.id}:${targetLanguage}`] || 'Translating…'
    : '';
  const secondaryText = cue
    ? secondaryLanguage === sourceLanguage
      ? cue.sourceText
      : translations[`${cue.id}:${secondaryLanguage}`] || 'Translating…'
    : '';
  const hideAnswer = practiceMode === 'dictation' && !result;
  return (
    <main className={`lc-shell lc-youtube-page${practiceMode === 'shadowing' ? ' lc-shadowing-page' : ''}`}>
      <header className="lc-topbar lc-youtube-heading">
        <div className="lc-youtube-heading-main">
          <Link href="/learning/youtube" aria-label={ui('Back to YouTube videos')} className="lc-study-back">
            <ArrowLeft aria-hidden="true" size={18} />
          </Link>
          <div>
            <h1 title={videoTitle}>{videoTitle}</h1>
            <span className="lc-study-channel">{videoChannel}</span>
          </div>
        </div>
        <div className="lc-youtube-heading-actions">
          <LearningCenterMenu />
          <details className="lc-video-switcher" ref={videoSwitcher}>
            <summary title={ui('Change video')}>
              <Video aria-hidden="true" size={16} />
              <span>{ui('Change video')}</span>
            </summary>
            <form className="yt-import-card lc-video-form" onSubmit={openVideo}>
              <label htmlFor="youtube-video-url">{ui('YouTube URL or video ID')}</label>
              <input
                id="youtube-video-url"
                name="video"
                value={videoInput}
                onChange={(event) => {
                  setVideoInput(event.target.value);
                  setVideoInputError(false);
                }}
                placeholder={ui('Paste a YouTube link or video ID')}
                aria-invalid={videoInputError}
                aria-describedby={videoInputError ? 'studio-video-error' : undefined}
              />
              {videoInputError && (
                <p id="studio-video-error" role="alert">
                  {ui('Enter a valid YouTube video URL or ID.')}
                </p>
              )}
              <button className="btn-solid" type="submit">
                {ui('Open video')} <Play aria-hidden="true" size={15} />
              </button>
            </form>
          </details>
          <a
            href={`https://www.youtube.com/watch?v=${videoId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="lc-youtube-external"
            aria-label={ui('Open video on YouTube')}
            title={ui('Open on YouTube')}
          >
            <ExternalLink aria-hidden="true" size={17} />
          </a>
          <button
            type="button"
            className="lc-youtube-sidebar-toggle"
            aria-label={sidebarVisible ? ui('Hide transcript sidebar') : ui('Show transcript sidebar')}
            aria-pressed={sidebarVisible}
            onClick={() => setSidebarVisible((value) => !value)}
          >
            {sidebarVisible ? (
              <PanelRightClose aria-hidden="true" size={17} />
            ) : (
              <PanelRightOpen aria-hidden="true" size={17} />
            )}
          </button>
        </div>
      </header>
      {(error ||
        message ||
        (pendingTransfer &&
          pendingTransfer.ownerId === user.id &&
          pendingTransfer.data.videoId === videoId &&
          cues.length > 0)) && (
        <div className="lc-studio-feedback">
          {error && (
            <div className="lc-panel-feedback">
              <p role="alert">{ui(error)}</p>
              <button type="button" onClick={() => setError('')}>
                {t(uiLanguage, 'dismiss')}
              </button>
            </div>
          )}
          {message && (
            <div className="lc-panel-feedback">
              <p role="status">{ui(message)}</p>
              <button type="button" onClick={() => setMessage('')}>
                {t(uiLanguage, 'dismiss')}
              </button>
            </div>
          )}
          {pendingTransfer &&
            pendingTransfer.ownerId === user.id &&
            pendingTransfer.data.videoId === videoId &&
            cues.length > 0 && (
              <div className="lc-panel-feedback">
                <p role="status">{ui('A partial transcript was captured on YouTube.')}</p>
                <button
                  type="button"
                  disabled={!!transcriptOperation}
                  onClick={() => applyStudioTransfer(pendingTransfer)}
                >
                  {ui('Use captured captions')}
                </button>
              </div>
            )}
        </div>
      )}
      {videoId && (
        <div
          className={`lc-youtube-layout lc-youtube-workspace${sidebarVisible ? '' : ' sidebar-hidden'}`}
          ref={workspaceRef}
          style={{ '--yt-sidebar-width': `${sidebarPercent}%` } as React.CSSProperties}
        >
          <div className="lc-player-column">
            <div className="lc-media-area">
              <div className="lc-media-inner">
                <YouTubePlayer
                  key={playerRevision}
                  uiLanguage={uiLanguage}
                  videoId={videoId}
                  onPlayer={(player) => {
                    setPlayer(player);
                    if (player) setPlayerError('');
                  }}
                  onError={setPlayerError}
                  onRateChange={setRate}
                />
                {playerError && (
                  <div className="lc-panel-feedback">
                    <p role="alert">
                      {playerError === 'YouTube player did not load.'
                        ? copy('The YouTube player could not load.', 'Không thể tải trình phát YouTube.')
                        : ui(playerError)}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayerError('');
                        setPlayerRevision((value) => value + 1);
                      }}
                    >
                      {t(uiLanguage, 'tryAgain')}
                    </button>
                    <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer">
                      {ui('Open on YouTube')} <ExternalLink aria-hidden="true" size={14} />
                    </a>
                  </div>
                )}
                {!cue && (
                  <div className="lc-caption-empty">
                    <Captions aria-hidden="true" size={21} />
                    {transcriptLoading ? (
                      <strong role="status">{ui('Loading lesson transcript…')}</strong>
                    ) : cues.length ? (
                      <>
                        <strong>{ui('Press play to follow the transcript.')}</strong>
                        <p>{ui('Choose a timestamp in the transcript panel to jump to a line.')}</p>
                      </>
                    ) : (
                      <>
                        <strong>
                          {copy('Add captions to practice with this video', 'Thêm phụ đề để luyện tập với video này')}
                        </strong>
                        <p>
                          {copy(
                            'Use an SRT or VTT file, or paste a transcript with timestamps.',
                            'Dùng tệp SRT hoặc VTT, hoặc dán bản chép lời có mốc thời gian.',
                          )}
                        </p>
                        <button type="button" className="btn-solid" onClick={showTranscriptSource}>
                          {ui('Add a transcript')}
                        </button>
                        {transcriptError === 'load' && (
                          <div className="lc-panel-feedback">
                            <p role="alert">
                              {copy('Could not check for saved captions.', 'Không thể kiểm tra phụ đề đã lưu.')}
                            </p>
                            <button type="button" onClick={retryTranscript}>
                              {t(uiLanguage, 'tryAgain')}
                            </button>
                          </div>
                        )}
                        <Link href="/learning/youtube#ready-lessons">
                          {copy('Choose a video with captions', 'Chọn video có sẵn phụ đề')}
                        </Link>
                      </>
                    )}
                  </div>
                )}
                {cue && (
                  <>
                    <div
                      className={`yt-subtitle-overlay font-${preferences.subtitleFontSize}${practiceMode === 'dictation' ? ' is-dictation' : ''}`}
                      aria-live={practiceMode === 'dictation' ? 'off' : 'polite'}
                    >
                      <div className="yt-cue-badge-row">
                        <span className="cue-time-pill">{cue.timestampLabel}</span>
                        <span className="cue-speed-pill">{rate}×</span>
                      </div>
                      {practiceMode === 'dictation' ? (
                        <form className="lc-dictation-editor" onSubmit={checkAttempt}>
                          {hideAnswer ? (
                            <div className="lc-dictation-target">
                              <DictationMask source={cue.sourceText} attempt={attempt} hintCount={dictationHintCount} />
                              <input
                                className="lc-dictation-input"
                                value={attempt}
                                onChange={(event) => {
                                  setAttempt(event.target.value);
                                  setEvaluation(null);
                                }}
                                aria-label={ui('Type the caption you hear')}
                                aria-describedby="lc-dictation-status"
                                autoComplete="off"
                                autoCapitalize="off"
                                spellCheck={false}
                                required
                              />
                            </div>
                          ) : (
                            <p className="yt-sub-source">{wordButtons(cue.sourceText)}</p>
                          )}
                          <div className="lc-dictation-footer">
                            <p id="lc-dictation-status" role="status">
                              {result
                                ? t(uiLanguage, 'textAccuracy', { score: result.accuracyScore })
                                : ui('Type below the hints. Tap the text to move the cursor.')}
                            </p>
                            {result ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setAttempt('');
                                  setEvaluation(null);
                                }}
                              >
                                {ui('Try again')}
                              </button>
                            ) : (
                              <button type="submit" disabled={!attempt.trim()}>
                                {ui('Check')}
                              </button>
                            )}
                          </div>
                          {result && (
                            <div className="lc-dictation-result" role="status">
                              <div className="token-diff-row">
                                {result.tokens.map((token, index) => (
                                  <span
                                    key={`${index}-${token.expected}`}
                                    className={`diff-token diff-${token.status}`}
                                  >
                                    {token.status === 'extra'
                                      ? `+ ${token.actual}`
                                      : token.status === 'correct'
                                        ? token.expected
                                        : `${token.actual || '___'} → ${token.expected}`}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </form>
                      ) : (
                        <>
                          {languageMode !== 'target' && <p className="yt-sub-source">{wordButtons(cue.sourceText)}</p>}
                          {languageMode !== 'original' && (
                            <div className="yt-sub-translations">
                              <p
                                className={`yt-sub-target${languageMode === 'blur' ? ' blurred-caption' : ''}`}
                                tabIndex={languageMode === 'blur' ? 0 : undefined}
                              >
                                {targetText}
                              </p>
                              {languageMode === 'multilingual' &&
                                secondaryLanguage !== targetLanguage &&
                                secondaryLanguage !== sourceLanguage && (
                                  <p className="yt-sub-target secondary-target">
                                    <span className="lang-mini-tag">{secondaryLanguage.toUpperCase()}</span>
                                    {secondaryText}
                                  </p>
                                )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    {practiceMode === 'shadowing' && (
                      <section className="practice-mode-panel" aria-label={ui('Shadowing practice')}>
                        <div className="practice-panel-head">
                          <h2>{ui('Speak after the original')}</h2>
                        </div>
                        <div className="lc-shadow-instructions" aria-label={ui('Shadowing steps')}>
                          <span>
                            <b>01</b> {ui('Listen')}
                          </span>
                          <span>
                            <b>02</b> {ui('Record')}
                          </span>
                          <span>
                            <b>03</b> {ui('Compare')}
                          </span>
                        </div>
                        <p className="workspace-sub lc-shadow-note">
                          {listening
                            ? ui('Recording now. Press Stop when you finish.')
                            : audioCaptureAvailable
                              ? ui('Record your voice, then listen back. You can edit the transcript before comparing.')
                              : speechAvailable
                                ? ui(
                                    'Your browser can transcribe speech, but cannot save audio here. You can also type below.',
                                  )
                                : ui('Microphone recording is unavailable in this browser. Type what you said below.')}
                        </p>
                        <form className="shadow-input-row" onSubmit={checkAttempt}>
                          <input
                            value={attempt}
                            onChange={(event) => {
                              setAttempt(event.target.value);
                              setEvaluation(null);
                            }}
                            aria-label={ui('Transcript of what you said')}
                            placeholder={ui('What did you say? Edit or type your transcript…')}
                            required
                          />
                          <button className="btn-solid compact-btn" type="submit" disabled={listening}>
                            {ui('Compare')}
                          </button>
                        </form>
                        {result && (
                          <div className="shadow-evaluation-card" ref={shadowResultRef} role="status">
                            <strong>
                              {ui('Text match:')} {result.accuracyScore}%
                            </strong>
                            <div className="token-diff-row">
                              {result.tokens.map((token, index) => (
                                <span key={`${index}-${token.expected}`} className={`diff-token diff-${token.status}`}>
                                  {token.status === 'extra'
                                    ? `+ ${token.actual}`
                                    : token.status === 'correct'
                                      ? token.expected
                                      : `${token.actual || '___'} → ${token.expected}`}
                                </span>
                              ))}
                            </div>
                            {'feedback' in result && (
                              <>
                                <p>
                                  {result.overallScore >= 60 && result.overallScore < 85
                                    ? t(uiLanguage, 'checkWords', {
                                        words: result.wordsToPractice.slice(0, 3).join(', '),
                                      })
                                    : ui(result.feedback)}
                                </p>
                                <small>
                                  {ui('This compares words in the transcript, not pronunciation or fluency.')}
                                </small>
                              </>
                            )}
                          </div>
                        )}
                      </section>
                    )}
                  </>
                )}
              </div>
            </div>
            <div
              className={'lc-player-controls ' + (practiceMode === 'watch' ? 'is-watch' : 'is-practice')}
              aria-label={ui('Practice controls')}
            >
              {practiceMode === 'watch' && (
                <div className="lc-video-progress">
                  <input
                    ref={progressRef}
                    type="range"
                    min={0}
                    max={1}
                    defaultValue={0}
                    step={1 / SEEK_STEPS_PER_SECOND}
                    disabled={!player}
                    onChange={(event) => seekVideo(Number(event.target.value))}
                    aria-label={ui('Seek video')}
                  />
                </div>
              )}
              <div className="lc-controls-row">
                {practiceMode === 'watch' ? (
                  <div className="lc-controls-left" role="group" aria-label={ui('Video playback')}>
                    <button
                      type="button"
                      disabled={!player}
                      onClick={() => (isPlaying ? player?.pauseVideo() : player?.playVideo())}
                      aria-label={isPlaying ? ui('Pause video') : ui('Play video')}
                    >
                      {isPlaying ? <Pause aria-hidden="true" size={18} /> : <Play aria-hidden="true" size={18} />}
                    </button>
                    <button
                      type="button"
                      disabled={!cue || activeIndex <= 0}
                      onClick={() => stepCue(-1)}
                      aria-label={ui('Previous caption')}
                    >
                      <SkipBack aria-hidden="true" size={17} />
                    </button>
                    <button
                      type="button"
                      disabled={!cue || activeIndex >= cues.length - 1}
                      onClick={() => stepCue(1)}
                      aria-label={ui('Next caption')}
                    >
                      <SkipForward aria-hidden="true" size={17} />
                    </button>
                    <button
                      type="button"
                      className={autoPause ? 'active' : ''}
                      disabled={!cue}
                      aria-pressed={autoPause}
                      onClick={() => {
                        setAutoPause(!autoPause);
                        savePreference({ autoPauseSubtitle: !autoPause });
                      }}
                      aria-label={ui('Auto-pause after caption')}
                    >
                      <Repeat aria-hidden="true" size={17} />
                    </button>
                    <span className="lc-control-time" ref={timeLabelRef}>
                      0:00 / 0:00
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="lc-controls-left" role="group" aria-label={ui('Caption loop')}>
                      <button
                        type="button"
                        className={loopCue ? 'active' : ''}
                        disabled={!cue}
                        aria-pressed={loopCue}
                        onClick={() => setLoopCue((value) => !value)}
                        aria-label={ui('Loop this caption')}
                      >
                        <Repeat aria-hidden="true" size={17} />
                      </button>
                      <span
                        className="lc-control-time"
                        aria-label={t(uiLanguage, 'captionPosition', {
                          current: cue ? activeIndex + 1 : 0,
                          total: cues.length,
                        })}
                      >
                        {String(cue ? activeIndex + 1 : 0).padStart(2, '0')} / {cues.length}
                      </span>
                      {listening && <span className="lc-record-indicator">{ui('REC')}</span>}
                    </div>
                    <div className="lc-controls-center" role="group" aria-label={ui('Practice playback')}>
                      <button
                        type="button"
                        disabled={!cue || activeIndex <= 0}
                        onClick={() => stepCue(-1)}
                        aria-label={ui('Previous caption')}
                      >
                        <SkipBack aria-hidden="true" size={17} />
                      </button>
                      <button
                        type="button"
                        disabled={!player || !cue || listening}
                        onClick={replayCue}
                        aria-label={ui('Play original caption')}
                      >
                        <Play aria-hidden="true" size={17} />
                      </button>
                      {practiceMode === 'shadowing' ? (
                        <>
                          <button
                            type="button"
                            className={'lc-shadow-record' + (listening ? ' recording' : '')}
                            disabled={!cue || startingRecording || (!audioCaptureAvailable && !speechAvailable)}
                            aria-pressed={listening}
                            aria-label={listening ? ui('Stop recording') : ui('Record your voice')}
                            onClick={() => void toggleShadowingRecording()}
                          >
                            {listening ? (
                              <CircleStop aria-hidden="true" size={17} />
                            ) : (
                              <Mic aria-hidden="true" size={17} />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={!recordedAudioUrl || listening}
                            onClick={() => void playOwnRecording()}
                            aria-label={ui('Play your recording')}
                          >
                            <AudioLines aria-hidden="true" size={17} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            !cue || dictationHintCount >= cue.sourceText.trim().split(/\s+/u).length || Boolean(result)
                          }
                          onClick={() => setDictationHintCount((value) => value + 1)}
                          aria-label={ui('Reveal next word hint')}
                        >
                          <Lightbulb aria-hidden="true" size={17} />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!cue || activeIndex >= cues.length - 1}
                        onClick={() => stepCue(1)}
                        aria-label={ui('Next caption')}
                      >
                        <SkipForward aria-hidden="true" size={17} />
                      </button>
                    </div>
                  </>
                )}
                <div className="lc-controls-right">
                  <label className="lc-rate-select">
                    <span className="lc-sr-only">{ui('Playback speed')}</span>
                    <select
                      aria-label={ui('Playback speed')}
                      value={rate}
                      disabled={!player || availableRates.length < 2}
                      onChange={(event) => {
                        const speed = Number(event.target.value);
                        player?.setPlaybackRate(speed);
                        savePreference({ subtitleSpeed: speed });
                      }}
                    >
                      {availableRates.map((speed) => (
                        <option key={speed} value={speed}>
                          {speed}×
                        </option>
                      ))}
                    </select>
                  </label>
                  {cue && (
                    <details className="lc-cue-settings">
                      <summary aria-label={ui('Subtitle settings')} title={ui('Subtitle settings')}>
                        <Captions aria-hidden="true" size={18} />
                      </summary>
                      <div className="subtitle-config-bar">
                        <div className="config-group">
                          <span className="config-label">{ui('Subtitle display')}</span>
                          <div className="speed-pills">
                            {SUBTITLE_LANGUAGE_MODES.filter(
                              (mode) => mode !== 'multilingual' || languageMode === 'multilingual',
                            ).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                className={'speed-pill' + (languageMode === mode ? ' active' : '')}
                                aria-pressed={languageMode === mode}
                                onClick={() => {
                                  setLanguageMode(mode);
                                  savePreference({ subtitleMode: mode });
                                }}
                              >
                                {ui(SUBTITLE_MODE_LABELS[mode])}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="config-group">
                          <span className="config-label">{ui('Font size')}</span>
                          <div className="speed-pills">
                            {(
                              [
                                ['sm', copy('Small', 'Nhỏ')],
                                ['md', copy('Medium', 'Vừa')],
                                ['lg', copy('Large', 'Lớn')],
                              ] as const
                            ).map(([size, label]) => (
                              <button
                                key={size}
                                type="button"
                                aria-pressed={preferences.subtitleFontSize === size}
                                className={'speed-pill' + (preferences.subtitleFontSize === size ? ' active' : '')}
                                onClick={() => savePreference({ subtitleFontSize: size })}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="config-group lc-language-controls">
                          <label>
                            {ui('Original')}
                            <select
                              value={sourceLanguage}
                              onChange={(event) => {
                                setSourceLanguage(event.target.value);
                                setTranslations({});
                                savePreference({ sourceLanguage: event.target.value });
                              }}
                            >
                              {getLanguageOptions(sourceLanguage).map(languageOption)}
                            </select>
                          </label>
                          <label>
                            {ui('Translation')}
                            <select
                              value={targetLanguage}
                              onChange={(event) => {
                                setTargetLanguage(event.target.value);
                                savePreference({ targetLanguage: event.target.value });
                              }}
                            >
                              {getLanguageOptions(targetLanguage).map(languageOption)}
                            </select>
                          </label>
                          {languageMode === 'multilingual' && (
                            <label>
                              {ui('Additional')}
                              <select
                                value={secondaryLanguage}
                                disabled={!secondaryLanguageOptions.some(({ code }) => isSelectableLanguageCode(code))}
                                onChange={(event) => {
                                  setSecondaryLanguage(event.target.value);
                                  savePreference({ subtitleSecondaryLanguage: event.target.value });
                                }}
                              >
                                {secondaryLanguageOptions.map(languageOption)}
                              </select>
                            </label>
                          )}
                        </div>
                      </div>
                    </details>
                  )}
                  <details className="yt-mode-picker" ref={modePicker}>
                    <summary
                      aria-label={t(uiLanguage, 'currentMode', {
                        mode: ui(
                          practiceMode === 'watch' ? 'Video' : practiceMode === 'shadowing' ? 'Shadowing' : 'Dictation',
                        ),
                      })}
                      title={ui('Choose learning mode')}
                    >
                      <PracticeModeIcon mode={practiceMode} />
                      <span className="lc-mode-label">
                        {ui(
                          practiceMode === 'watch' ? 'Video' : practiceMode === 'shadowing' ? 'Shadowing' : 'Dictation',
                        )}
                      </span>
                      <ChevronDown aria-hidden="true" size={13} />
                    </summary>
                    <div className="yt-mode-switcher" role="group" aria-label={ui('Learning mode')}>
                      {(['watch', 'shadowing', 'dictation'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={'yt-mode-btn' + (practiceMode === mode ? ' active' : '')}
                          disabled={!cue && mode !== 'watch'}
                          onClick={() => switchPractice(mode)}
                          aria-pressed={practiceMode === mode}
                        >
                          <PracticeModeIcon mode={mode} />
                          <span>
                            {ui(mode === 'watch' ? 'Video' : mode === 'shadowing' ? 'Shadowing' : 'Dictation')}
                          </span>
                          <small>
                            {mode === 'watch'
                              ? ui('Follow captions')
                              : mode === 'shadowing'
                                ? ui('Compare a speech transcript')
                                : ui('Listen and type')}
                          </small>
                        </button>
                      ))}
                    </div>
                  </details>
                </div>
              </div>
              <audio
                ref={recordedAudioPlayer}
                src={recordedAudioUrl || undefined}
                preload="none"
                aria-label={ui('Your shadowing recording')}
              />
            </div>
          </div>
          {sidebarVisible && (
            <aside className="lc-transcript-sidebar" aria-label={ui('Study content')}>
              <div
                className="lc-sidebar-resizer"
                role="separator"
                tabIndex={0}
                aria-label={ui('Resize transcript sidebar')}
                aria-orientation="vertical"
                aria-valuemin={26}
                aria-valuemax={57}
                aria-valuenow={Math.round(sidebarPercent)}
                onPointerDown={(event) => {
                  if (window.innerWidth <= 700) return;
                  resizingSidebar.current = true;
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  if (resizingSidebar.current) resizeSidebar(event.clientX);
                }}
                onPointerUp={(event) => {
                  resizingSidebar.current = false;
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }}
                onPointerCancel={() => {
                  resizingSidebar.current = false;
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault();
                    setSidebarPercent((value) =>
                      Math.max(26, Math.min(57, value + (event.key === 'ArrowLeft' ? 2 : -2))),
                    );
                  }
                }}
              />
              <div className="transcript-box">
                <div
                  className="lc-study-sidebar-tabs"
                  role="tablist"
                  aria-label={ui('Study collections')}
                  onKeyDown={(event) => {
                    const index = SIDEBAR_TABS.indexOf(sidebarTab);
                    const next =
                      event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? SIDEBAR_TABS.length - 1
                          : event.key === 'ArrowLeft'
                            ? (index + SIDEBAR_TABS.length - 1) % SIDEBAR_TABS.length
                            : event.key === 'ArrowRight'
                              ? (index + 1) % SIDEBAR_TABS.length
                              : -1;
                    const tab = SIDEBAR_TABS[next];
                    if (!tab) return;
                    event.preventDefault();
                    setSidebarTab(tab);
                    document.getElementById(`studio-tab-${tab}`)?.focus();
                  }}
                >
                  {(
                    [
                      ['subtitles', Captions, ui('Subtitles'), cues.length],
                      ['words', BookOpen, ui('Words'), savedVideoWords.length],
                      ['sentences', Bookmark, ui('Sentences'), savedVideoSentences.length],
                      ['sources', FileText, ui('Sources'), null],
                    ] as const
                  ).map(([id, Icon, label, count]) => (
                    <button
                      key={id}
                      id={`studio-tab-${id}`}
                      type="button"
                      role="tab"
                      aria-controls={`studio-panel-${id}`}
                      aria-selected={sidebarTab === id}
                      tabIndex={sidebarTab === id ? 0 : -1}
                      onClick={() => setSidebarTab(id)}
                    >
                      <Icon aria-hidden="true" size={18} />
                      <span>
                        {label}
                        {!!count && <b> {count}</b>}
                      </span>
                    </button>
                  ))}
                </div>
                {SIDEBAR_TABS.filter((tab) => tab !== sidebarTab).map((tab) => (
                  <div
                    key={tab}
                    id={`studio-panel-${tab}`}
                    role="tabpanel"
                    aria-labelledby={`studio-tab-${tab}`}
                    hidden
                  />
                ))}
                {sidebarTab === 'subtitles' && (
                  <section
                    className="lc-sidebar-panel"
                    role="tabpanel"
                    id="studio-panel-subtitles"
                    aria-labelledby="studio-tab-subtitles"
                  >
                    {cues.length > 0 && (
                      <div className="lc-transcript-source">
                        <span>
                          {transcriptOrigin === 'catalog' ? (
                            <>
                              {ui('Transcript:')}{' '}
                              <a href="https://svs.gsfc.nasa.gov/10116/" target="_blank" rel="noopener noreferrer">
                                NASA/Goddard <ExternalLink aria-hidden="true" size={12} />
                              </a>
                            </>
                          ) : transcriptSourceKind === 'extension' ? (
                            ui('Partial captions captured on YouTube')
                          ) : (
                            copy('Imported captions', 'Phụ đề đã nhập')
                          )}
                        </span>
                        {transcriptOrigin === 'user' && (
                          <button
                            type="button"
                            disabled={!!transcriptOperation}
                            onClick={() =>
                              transcriptSaved ? removeDialog.current?.showModal() : void removeTranscript()
                            }
                          >
                            {transcriptSaved
                              ? copy('Remove saved captions', 'Xóa phụ đề đã lưu')
                              : ui('Discard transcript')}
                          </button>
                        )}
                      </div>
                    )}
                    {transcriptNotice && (
                      <div className="lc-panel-feedback lc-transcript-feedback">
                        <p role="status">{transcriptNotice}</p>
                        {pendingTranscriptSave && (
                          <button type="button" onClick={() => void persistTranscript(pendingTranscriptSave)}>
                            {copy('Retry sync', 'Thử đồng bộ lại')}
                          </button>
                        )}
                      </div>
                    )}
                    {!cues.length ? (
                      <div className="lc-transcript-empty">
                        <Captions aria-hidden="true" size={21} />
                        <strong>{transcriptLoading ? ui('Loading transcript…') : ui('No transcript yet')}</strong>
                        <p>
                          {transcriptLoading
                            ? ui('The lesson will be ready shortly.')
                            : ui(
                                'Import subtitles you have permission to use. Lines will appear here with timestamps, like a reading companion.',
                              )}
                        </p>
                        <button
                          type="button"
                          className="lc-empty-transcript-link"
                          disabled={transcriptLoading}
                          onClick={showTranscriptSource}
                        >
                          {ui('Add a transcript')}
                        </button>
                      </div>
                    ) : (
                      <div
                        className="transcript-list"
                        ref={transcriptList}
                        tabIndex={0}
                        aria-label={ui('Transcript lines')}
                        onWheel={() => setTranscriptDetached(true)}
                        onTouchStart={() => setTranscriptDetached(true)}
                        onKeyDown={(event) => {
                          if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp'].includes(event.key))
                            setTranscriptDetached(true);
                        }}
                      >
                        {cues.map((item, index) => (
                          <article
                            key={item.id}
                            data-active-cue={index === activeIndex ? 'true' : undefined}
                            className={`transcript-cue-item${index === activeIndex ? ' active' : ''}`}
                          >
                            <div className="lc-transcript-row-head">
                              <button
                                type="button"
                                className="tc-meta lc-cue-seek"
                                onClick={() => seekCue(index)}
                                aria-label={t(uiLanguage, 'seekTo', { time: item.timestampLabel })}
                              >
                                <Play aria-hidden="true" size={12} />
                                {item.timestampLabel}
                              </button>
                              <div className="lc-transcript-row-actions">
                                <button
                                  type="button"
                                  disabled={hideAnswer}
                                  onClick={() => void copyCue(item)}
                                  aria-label={t(uiLanguage, 'copyCaption', { time: item.timestampLabel })}
                                >
                                  {copiedCueId === item.id ? (
                                    <>
                                      <Check aria-hidden="true" size={13} />
                                      {ui('Copied')}
                                    </>
                                  ) : (
                                    <>
                                      <Copy aria-hidden="true" size={13} />
                                      {ui('Copy')}
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={hideAnswer || savedCueIds.has(item.id) || savingCueIds.has(item.id)}
                                  onClick={() => void saveCue(item)}
                                  aria-label={t(uiLanguage, 'saveCaption', { time: item.timestampLabel })}
                                >
                                  {savedCueIds.has(item.id) ? (
                                    <Check aria-hidden="true" size={13} />
                                  ) : (
                                    <Bookmark aria-hidden="true" size={13} />
                                  )}
                                  {savedCueIds.has(item.id)
                                    ? ui('Saved')
                                    : savingCueIds.has(item.id)
                                      ? ui('Saving…')
                                      : ui('Save')}
                                </button>
                              </div>
                            </div>
                            {index === activeIndex && !hideAnswer ? (
                              <p className="tc-source">{wordButtons(item.sourceText)}</p>
                            ) : (
                              <button
                                type="button"
                                className="tc-source lc-transcript-line"
                                onClick={() => seekCue(index)}
                              >
                                {practiceMode === 'dictation'
                                  ? `${ui('Cue')} ${index + 1} · ${item.sourceText.trim().split(/\s+/u).filter(Boolean).length} ${uiLanguage === 'vi' ? 'từ' : item.sourceText.trim().split(/\s+/u).filter(Boolean).length === 1 ? 'word' : 'words'}`
                                  : item.sourceText}
                              </button>
                            )}
                            {index === activeIndex && !hideAnswer && languageMode !== 'original' && (
                              <p
                                className={`tc-target${languageMode === 'blur' ? ' blurred-caption' : ''}`}
                                tabIndex={languageMode === 'blur' ? 0 : undefined}
                              >
                                {targetText}
                              </p>
                            )}
                            {index !== activeIndex &&
                              practiceMode !== 'dictation' &&
                              languageMode !== 'original' &&
                              translations[`${item.id}:${targetLanguage}`] &&
                              translations[`${item.id}:${targetLanguage}`] !== 'Translation unavailable' && (
                                <p
                                  className={`tc-target${languageMode === 'blur' ? ' blurred-caption' : ''}`}
                                  tabIndex={languageMode === 'blur' ? 0 : undefined}
                                >
                                  {translations[`${item.id}:${targetLanguage}`]}
                                </p>
                              )}
                          </article>
                        ))}
                      </div>
                    )}
                    {transcriptDetached && cues.length > 0 && (
                      <button type="button" className="lc-back-to-active" onClick={returnToActiveCue}>
                        <Captions aria-hidden="true" size={14} />
                        {ui('Back to current line')}
                      </button>
                    )}
                  </section>
                )}
                {sidebarTab === 'words' && (
                  <section
                    className="lc-sidebar-panel lc-saved-list"
                    role="tabpanel"
                    id="studio-panel-words"
                    aria-labelledby="studio-tab-words"
                  >
                    <header>
                      <strong>{ui('Words from this video')}</strong>
                      <Link href="/learning/vocab">
                        {ui('Open library')} <ExternalLink aria-hidden="true" size={13} />
                      </Link>
                    </header>
                    {savedItemsNotice(wordsStatus, () => setWordsRevision((value) => value + 1))}
                    {savedVideoWords.length
                      ? savedVideoWords.map((item, index) => (
                          <article key={item.id || `${item.word}-${index}`}>
                            <strong>{item.word}</strong>
                            <p>{item.translation || item.context}</p>
                            <small>{item.deck}</small>
                            <button
                              type="button"
                              aria-label={t(uiLanguage, 'pronunciationFor', { word: item.word })}
                              onClick={() => speakSaved(item.word, item.sourceLanguage || sourceLanguage)}
                            >
                              <Volume2 size={16} />
                            </button>
                            <button
                              type="button"
                              aria-label={t(uiLanguage, 'deleteWord', { word: item.word })}
                              onClick={() => void deleteSaved('words', item.id)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </article>
                        ))
                      : wordsStatus === 'ready' && (
                          <p className="lc-saved-empty">
                            {ui('No words saved from this video yet. Select a word in the transcript to save it.')}
                          </p>
                        )}
                  </section>
                )}
                {sidebarTab === 'sentences' && (
                  <section
                    className="lc-sidebar-panel lc-saved-list"
                    role="tabpanel"
                    id="studio-panel-sentences"
                    aria-labelledby="studio-tab-sentences"
                  >
                    <header>
                      <strong>{ui('Sentences from this video')}</strong>
                      <Link href="/learning/vocab?tab=sentences">
                        {ui('Open library')} <ExternalLink aria-hidden="true" size={13} />
                      </Link>
                    </header>
                    {savedItemsNotice(sentencesStatus, () => setSentencesRevision((value) => value + 1))}
                    {savedVideoSentences.length
                      ? savedVideoSentences.map((item) => (
                          <article key={item.id}>
                            <button
                              type="button"
                              className="lc-saved-seek"
                              onClick={() => {
                                if (item.timestampMs !== null) player?.seekTo(item.timestampMs / 1000, true);
                              }}
                            >
                              {item.timestampMs !== null ? formatPlaybackTime(item.timestampMs / 1000) : ui('Saved')}
                            </button>
                            <strong>{item.sourceText}</strong>
                            {item.translatedText && <p>{item.translatedText}</p>}
                            <button
                              type="button"
                              aria-label={ui('Listen to sentence')}
                              onClick={() => speakSaved(item.sourceText, item.sourceLanguage)}
                            >
                              <Volume2 size={16} />
                            </button>
                            <button
                              type="button"
                              aria-label={ui('Delete sentence')}
                              onClick={() => void deleteSaved('sentences', item.id)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </article>
                        ))
                      : sentencesStatus === 'ready' && (
                          <p className="lc-saved-empty">
                            {ui('No sentences saved from this video yet. Use Save beside a transcript line.')}
                          </p>
                        )}
                  </section>
                )}
                {sidebarTab === 'sources' && (
                  <section
                    className="lc-sidebar-panel lc-sources-panel"
                    role="tabpanel"
                    id="studio-panel-sources"
                    aria-labelledby="studio-tab-sources"
                  >
                    <p className="lc-sources-summary">
                      {transcriptOrigin === 'catalog'
                        ? ui('Curated transcript · NASA/Goddard')
                        : transcriptOrigin === 'user'
                          ? transcriptSourceKind === 'extension'
                            ? ui('Partial captions captured on YouTube')
                            : t(uiLanguage, 'transcriptOrigin', {
                                kind: t(
                                  uiLanguage,
                                  transcriptSourceKind === 'file' ? 'transcriptFile' : 'transcriptPasted',
                                ),
                                storage: t(uiLanguage, transcriptSaved ? 'transcriptSaved' : 'transcriptSession'),
                              })
                          : ui('Add a transcript for this video.')}
                    </p>
                    <details className="lc-transcript-import" ref={transcriptImport} open={!cues.length}>
                      <summary>
                        {cues.length ? ui('Replace transcript') : ui('Add a transcript')}{' '}
                        <ChevronDown aria-hidden="true" size={14} />
                      </summary>
                      <form className="yt-import-card" onSubmit={prepareCaptions}>
                        <p>
                          {copy(
                            'Add an SRT or VTT file, or paste lines that start with a timestamp.',
                            'Thêm tệp SRT hoặc VTT, hoặc dán các dòng bắt đầu bằng mốc thời gian.',
                          )}
                        </p>
                        <label>
                          {ui('Original language')}
                          <select value={importLanguage} onChange={(event) => setImportLanguage(event.target.value)}>
                            {SELECTABLE_LANGUAGES.map(languageOption)}
                          </select>
                        </label>
                        <label htmlFor="studio-transcript-input">
                          {copy('Transcript text', 'Nội dung bản chép lời')}
                        </label>
                        <textarea
                          ref={sourceInput}
                          id="studio-transcript-input"
                          value={captionInput}
                          onChange={(event) => {
                            fileReadVersion.current++;
                            setCaptionInput(event.target.value);
                            setCaptionFileName('');
                            setDraftRows([]);
                            setImportError('');
                            setImportSourceKind('paste');
                          }}
                          placeholder={t(uiLanguage, 'captionExample')}
                          rows={5}
                        />
                        <label className="lc-transcript-file">
                          <span className="lc-file-picker">
                            <span className="lc-file-picker-action">
                              {copy('Choose subtitle file', 'Chọn tệp phụ đề')}
                            </span>
                            <span className="lc-file-picker-name" title={captionFileName || undefined}>
                              {captionFileName || copy('No file chosen', 'Chưa chọn tệp')}
                            </span>
                            <input
                              type="file"
                              accept=".srt,.vtt,text/plain"
                              aria-label={ui('Choose subtitle file')}
                              onChange={uploadCaptionFile}
                            />
                          </span>
                        </label>
                        <button type="submit" className="btn-solid">
                          {ui('Preview transcript')}
                        </button>
                      </form>
                      {importError && (
                        <p className="lc-transcript-import-error" role="alert">
                          {ui(importError)}
                        </p>
                      )}
                      {draftRows.length > 0 && (
                        <div className="lc-transcript-preview" aria-label={ui('Transcript preview')}>
                          <div className="lc-preview-head">
                            <strong ref={previewHeading} tabIndex={-1}>
                              {copy(`Check ${draftRows.length} lines`, `Kiểm tra ${draftRows.length} dòng`)}
                            </strong>
                            <small>{ui('Start and end times are editable.')}</small>
                          </div>
                          {draftRows.some((row) => row.inferredEnd) && (
                            <p>
                              {ui('End times were estimated from the next start time. Check them against the video.')}
                            </p>
                          )}
                          <div className="lc-preview-list">
                            {draftRows.map((row, index) => (
                              <div key={index} className="lc-preview-row">
                                <span>{index + 1}</span>
                                <label>
                                  {ui('Start')}
                                  <input
                                    aria-label={t(uiLanguage, 'lineStart', { index: index + 1 })}
                                    value={row.start}
                                    onChange={(event) =>
                                      setDraftRows((current) =>
                                        current.map((item, i) =>
                                          i === index ? { ...item, start: event.target.value } : item,
                                        ),
                                      )
                                    }
                                  />
                                </label>
                                <label>
                                  {ui('End')}
                                  <input
                                    aria-label={t(uiLanguage, 'lineEnd', { index: index + 1 })}
                                    value={row.end}
                                    onChange={(event) =>
                                      setDraftRows((current) =>
                                        current.map((item, i) =>
                                          i === index ? { ...item, end: event.target.value } : item,
                                        ),
                                      )
                                    }
                                  />
                                </label>
                                <label>
                                  {ui('Text')}
                                  <textarea
                                    aria-label={t(uiLanguage, 'lineText', { index: index + 1 })}
                                    rows={2}
                                    value={row.text}
                                    onChange={(event) =>
                                      setDraftRows((current) =>
                                        current.map((item, i) =>
                                          i === index ? { ...item, text: event.target.value } : item,
                                        ),
                                      )
                                    }
                                  />
                                </label>
                              </div>
                            ))}
                          </div>
                          <button
                            type="button"
                            className="btn-solid"
                            disabled={!!transcriptOperation}
                            onClick={applyCaptions}
                          >
                            {ui('Apply')} {draftRows.length} {ui('lines')}
                          </button>
                        </div>
                      )}
                    </details>
                  </section>
                )}
              </div>
            </aside>
          )}
        </div>
      )}
      <dialog
        className="lc-transcript-dialog"
        ref={removeDialog}
        aria-labelledby="remove-captions-title"
        onCancel={(event) => {
          if (transcriptOperationRef.current) event.preventDefault();
        }}
      >
        <h2 id="remove-captions-title">
          {copy('Remove saved captions for this video?', 'Xóa phụ đề đã lưu của video này?')}
        </h2>
        <p>
          {copy(
            'All saved caption tracks for this video will be removed from your account and this browser.',
            'Tất cả bản phụ đề đã lưu của video này sẽ bị xóa khỏi tài khoản và trình duyệt này.',
          )}
        </p>
        {(transcriptError === 'remove' || transcriptError === 'local-remove') && (
          <p role="alert">
            {transcriptError === 'local-remove'
              ? copy(
                  'Account copies were removed. Could not clear this browser’s copy. Try again.',
                  'Đã xóa bản lưu trên tài khoản. Chưa thể xóa bản trên trình duyệt. Hãy thử lại.',
                )
              : copy(
                  'Could not confirm removal from your account. Try again.',
                  'Chưa thể xác nhận đã xóa khỏi tài khoản. Hãy thử lại.',
                )}
          </p>
        )}
        {transcriptOperation === 'removing' && (
          <p role="status">{copy('Removing saved captions…', 'Đang xóa phụ đề đã lưu…')}</p>
        )}
        <div className="lc-transcript-dialog-actions">
          <button
            type="button"
            autoFocus
            disabled={!!transcriptOperation}
            onClick={() => removeDialog.current?.close()}
          >
            {copy('Cancel', 'Hủy')}
          </button>
          <button
            type="button"
            className="lc-remove-confirm"
            disabled={!!transcriptOperation}
            onClick={() => void removeTranscript()}
          >
            {copy('Remove captions', 'Xóa phụ đề')}
          </button>
        </div>
      </dialog>
      {lookup &&
        createPortal(
          <section
            ref={lookupPopup}
            className="lc-word-popover"
            role="dialog"
            aria-label={t(uiLanguage, 'lookup', { word: lookup.word })}
            style={
              lookupPosition
                ? { left: lookupPosition.left, top: lookupPosition.top, maxHeight: lookupPosition.maxHeight }
                : { left: 0, top: 0, visibility: 'hidden' }
            }
          >
            <header className="lc-word-popover-head">
              <div>
                <small>{ui('WORD LOOKUP')}</small>
                <strong>{lookup.word}</strong>
              </div>
              <button
                type="button"
                aria-label={ui('Close word lookup')}
                onClick={() => {
                  lookupRequest.current?.abort();
                  setLookup(null);
                  lookupTrigger.current?.focus();
                }}
              >
                <X aria-hidden="true" size={17} />
              </button>
            </header>
            <div className="lc-word-phonetic">
              {lookupPhonetic && <span>{lookupPhonetic}</span>}
              <button
                type="button"
                aria-label={t(uiLanguage, 'pronunciationFor', { word: lookup.word })}
                onClick={() => {
                  const request = lookupRequest.current;
                  const fallback = () => {
                    if (!request || request.signal.aborted || lookupRequest.current !== request) return;
                    if (
                      typeof window !== 'undefined' &&
                      'speechSynthesis' in window &&
                      typeof SpeechSynthesisUtterance !== 'undefined'
                    ) {
                      const utterance = new SpeechSynthesisUtterance(lookup.word);
                      utterance.lang = resolveSpeechLocale(
                        lookup.sourceLanguage,
                        lookupPronunciation?.accent ?? preferences.pronunciationAccent,
                      );
                      window.speechSynthesis.speak(utterance);
                    } else
                      setLookup((current) =>
                        current?.word === lookup.word ? { ...current, error: 'Audio unavailable.' } : current,
                      );
                  };
                  const audio = lookupPronunciation?.audio || lookup.audioUrl;
                  if (!audio) fallback();
                  else {
                    try {
                      void new Audio(audio).play().catch(fallback);
                    } catch {
                      fallback();
                    }
                  }
                }}
              >
                <Volume2 aria-hidden="true" size={16} />
              </button>
            </div>
            {lookup.loading ? (
              <p className="lc-word-loading" role="status">
                {ui('Looking up this word…')}
              </p>
            ) : (
              <>
                {lookup.translation ? (
                  <LookupMeaning
                    className="lc-word-translation-row"
                    meaning={lookup.translation}
                    language={lookup.targetLanguage}
                    badge={lookup.targetLanguage.toUpperCase()}
                  />
                ) : (
                  !lookup.error && <p className="lc-word-empty">{ui('No translation found for this word.')}</p>
                )}
                {!!lookup.senses?.length && (
                  <WebSenses
                    key={`${lookup.word}:${lookup.sourceLanguage}:${lookup.targetLanguage}`}
                    senses={lookup.senses}
                    selected={lookup.selected}
                    disabled={lookup.saving || lookup.saved}
                    vi={uiLanguage === 'vi'}
                    getAccessToken={getAccessToken}
                    options={{
                      word: lookup.word,
                      sourceLanguage: lookup.sourceLanguage,
                      targetLanguage: lookup.targetLanguage,
                      owner: user?.id,
                      engine: preferences.translationEngine,
                      ...translationModel(preferences.translationEngine, preferences.siliconflowModel),
                    }}
                    onSelect={(sense) =>
                      setLookup({
                        ...lookup,
                        ...senseFields(sense, lookup.word),
                        selected: sense,
                        deletionId: undefined,
                        error: '',
                      })
                    }
                  />
                )}
                {lookup.error && (
                  <p className="lc-word-error" role="alert">
                    {ui(lookup.error)}
                  </p>
                )}
                {lookup.loadFailed && (
                  <button type="button" onClick={() => void lookupWord(lookup.word)}>
                    {t(uiLanguage, 'tryAgain')}
                  </button>
                )}
                {(lookup.definition || lookup.example || lookup.context) && (
                  <details key={lookup.word} className="lc-word-details">
                    <summary>
                      {ui('Details')} <ChevronDown aria-hidden="true" size={16} />
                    </summary>
                    <div>
                      {lookup.definition && (
                        <LookupDefinition
                          className="lc-word-definition"
                          definition={{
                            definition: lookup.definition,
                            partOfSpeech: lookup.partOfSpeech,
                            example: lookup.example,
                          }}
                        />
                      )}
                      {lookup.example && <blockquote>“{lookup.example}”</blockquote>}
                      {lookup.context && (
                        <p className="lc-word-context">
                          <small>{ui('IN THIS LESSON')}</small>“{lookup.context}”
                        </p>
                      )}
                    </div>
                  </details>
                )}
                {lookup.deletionId && (
                  <p className="lc-word-error" role="alert">
                    {ui(deletedWordNotice)}
                  </p>
                )}
                <DeckSaveControl
                  className="lc-word-popover-actions"
                  buttonClassName="lc-word-save"
                  decks={lookupDecks}
                  deck={activeDeck}
                  deckLabel={ui('Save to Deck')}
                  saveLabel={
                    lookup.saving
                      ? t(uiLanguage, 'saving')
                      : lookup.saved
                        ? ui('Saved')
                        : lookup.deletionId
                          ? ui('Save again')
                          : ui('Save word')
                  }
                  state={lookup.saving ? 'saving' : lookup.saved ? 'saved' : 'idle'}
                  showDeckLabel
                  icon={
                    lookup.saved ? <Check aria-hidden="true" size={15} /> : <Bookmark aria-hidden="true" size={15} />
                  }
                  onDeckChange={selectLookupDeck}
                  onSave={saveLookupWord}
                />
              </>
            )}
          </section>,
          document.body,
        )}
    </main>
  );
}
