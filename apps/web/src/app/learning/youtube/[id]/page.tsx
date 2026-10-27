"use client";

import { evaluateDictationAttempt, evaluateShadowingAttempt,
  SUPPORTED_LANGUAGES } from "@lingora/shared";
import type { DictationEvaluationResult, LearningSubtitleCue, SavedSentence, SavedWord, ShadowingEvaluationResult,
  SubtitleLanguageMode } from "@lingora/shared";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, AudioLines, BookOpen, Bookmark, Captions, Check, ChevronDown, CircleStop, Copy, ExternalLink, FileText, Keyboard, Lightbulb, Mic, MicVocal, PanelRightClose, PanelRightOpen, Pause, Play, Repeat, SkipBack, SkipForward, Video, Volume2, X } from "lucide-react";
import { useLearningCenter } from "../../../../features/learning-center/LearningCenterContext";
import { LearningCenterMenu } from "../../../../features/learning-center/LearningCenterMenu";
import { YouTubePlayer } from "../../../../features/learning-center/YouTubePlayer";
import type { YouTubePlayerApi } from "../../../../features/learning-center/YouTubePlayer";
import { cueIndexForStudyTime, parseTranscriptInput, parseUserCaptions, validateTranscriptDraft } from "../../../../features/learning-center/captions";
import type { TranscriptDraftRow } from "../../../../features/learning-center/captions";
import { loadSavedTranscript, removeSavedTranscript, saveTranscript } from "../../../../features/learning-center/transcript-storage";
import type { TranscriptSourceKind } from "../../../../features/learning-center/transcript-storage";
import { youtubeWatchUrl } from "../../../../features/learning-center/youtube";
import { YOUTUBE_RECOMMENDATIONS } from "../../../../features/learning-center/youtube-recommendations";

type PracticeMode = "watch" | "shadowing" | "dictation";
type SidebarTab = "subtitles" | "words" | "sentences" | "sources";

function videoIdFromUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.hostname === "youtu.be") return url.pathname.slice(1);
    if (/(^|\.)youtube\.com$/.test(url.hostname)) return url.searchParams.get("v") ||
      url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1] || null;
  } catch { /* Sources without a valid URL do not belong to a video. */ }
  return null;
}

function PracticeModeIcon({ mode }: { mode: PracticeMode }) {
  if (mode === "watch") return <Video aria-hidden="true" size={15} />;
  if (mode === "shadowing") return <MicVocal aria-hidden="true" size={15} />;
  return <Keyboard aria-hidden="true" size={15} />;
}

function DictationMask({ source, attempt, hintCount }: { source: string; attempt: string; hintCount: number }) {
  const typedWords = attempt.trimStart().split(/\s+/u);
  let wordNumber = 0;
  return <span className="lc-dictation-words" aria-hidden="true">{(source.match(/\S+|\s+/gu) || []).map((part, wordIndex) => {
    if (/^\s+$/u.test(part)) return <span key={wordIndex} className="lc-dictation-space"> </span>;
    const typed = Array.from(typedWords[wordNumber] || "");
    const revealed = wordNumber < hintCount;
    wordNumber += 1;
    return <span key={wordIndex} className="lc-dictation-word">{Array.from(part).map((character, characterIndex) => {
      if (!/[\p{L}\p{N}]/u.test(character)) return <span key={characterIndex} className="lc-dictation-punctuation">{character}</span>;
      const value = typed[characterIndex];
      const shown = revealed ? character : value || "·";
      const className = revealed ? "is-hint" : value
        ? value.toLocaleLowerCase() === character.toLocaleLowerCase() ? "is-typed" : "is-mismatch" : "";
      return <span key={characterIndex} className={`lc-dictation-letter ${className}`}>{shown}</span>;
    })}</span>;
  })}</span>;
}

type SpeechRecognitionApi = {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionApi;
  webkitSpeechRecognition?: new () => SpeechRecognitionApi;
};
type WordLookup = {
  word: string; context: string; phonetic: string; audioUrl: string; partOfSpeech: string;
  translation: string; definition: string; example: string; loading: boolean; saved: boolean; error: string;
};
type LookupPosition = { left: number; top: number; maxHeight: number };

export default function YouTubeLearningPage() {
  const router = useRouter();
  const { id: videoId } = useParams<{ id: string }>();
  const { user, ready, getAccessToken } = useLearningCenter();
  const [videoInput, setVideoInput] = useState("");
  const recommendation = YOUTUBE_RECOMMENDATIONS.find(item => item.id === videoId);
  const videoTitle = recommendation?.title || "Your YouTube video";
  const videoChannel = recommendation?.channel || "YouTube";
  const [captionInput, setCaptionInput] = useState("");
  const [draftRows, setDraftRows] = useState<TranscriptDraftRow[]>([]);
  const [importSourceKind, setImportSourceKind] = useState<TranscriptSourceKind>("paste");
  const [transcriptOrigin, setTranscriptOrigin] = useState<"catalog" | "user" | null>(null);
  const [transcriptSaved, setTranscriptSaved] = useState(false);
  const [transcriptSourceKind, setTranscriptSourceKind] = useState<TranscriptSourceKind>("paste");
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [reloadTranscript, setReloadTranscript] = useState(0);
  const [cues, setCues] = useState<LearningSubtitleCue[]>([]);
  const [player, setPlayer] = useState<YouTubePlayerApi | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const progressRef = useRef<HTMLInputElement | null>(null);
  const timeLabelRef = useRef<HTMLSpanElement | null>(null);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("subtitles");
  const [savedVideoWords, setSavedVideoWords] = useState<SavedWord[]>([]);
  const [savedVideoSentences, setSavedVideoSentences] = useState<SavedSentence[]>([]);
  const [sidebarPercent, setSidebarPercent] = useState(36.07);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const resizingSidebar = useRef(false);
  const modePicker = useRef<HTMLDetailsElement | null>(null);
  const transcriptImport = useRef<HTMLDetailsElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const boundaryHandled = useRef("");
  const [rate, setRate] = useState(1);
  const [availableRates, setAvailableRates] = useState<number[]>([1]);
  const [languageMode, setLanguageMode] = useState<SubtitleLanguageMode>("bilingual");
  const [sourceLanguage, setSourceLanguage] = useState("en");
  const [targetLanguage, setTargetLanguage] = useState("vi");
  const [secondaryLanguage, setSecondaryLanguage] = useState("ja");
  const [autoPause, setAutoPause] = useState(false);
  const [loopCue, setLoopCue] = useState(false);
  const [dictationHintCount, setDictationHintCount] = useState(0);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>("watch");
  const [attempt, setAttempt] = useState("");
  const [evaluation, setEvaluation] = useState<{
    cueId: string; mode: PracticeMode; value: DictationEvaluationResult | ShadowingEvaluationResult;
  } | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [copiedCueId, setCopiedCueId] = useState("");
  const [savedCueIds, setSavedCueIds] = useState<Set<string>>(() => new Set());
  const [savingCueIds, setSavingCueIds] = useState<Set<string>>(() => new Set());
  const savingCueIdsRef = useRef(new Set<string>());
  const sentenceMutationIds = useRef(new Map<string, string>());
  const studyRevision = useRef(0);
  const catalogLoad = useRef<AbortController | null>(null);
  const [transcriptDetached, setTranscriptDetached] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [audioCaptureAvailable, setAudioCaptureAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const [startingRecording, setStartingRecording] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionApi | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingPendingRef = useRef(false);
  const recordingGeneration = useRef(0);
  const recordedAudioUrlRef = useRef<string | null>(null);
  const recordedAudioPlayer = useRef<HTMLAudioElement | null>(null);
  const shadowResultRef = useRef<HTMLDivElement | null>(null);
  const shadowContext = useRef("");
  const lookupRequest = useRef<AbortController | null>(null);
  const lookupTrigger = useRef<HTMLButtonElement | null>(null);
  const lookupPopup = useRef<HTMLElement | null>(null);
  const [lookupPosition, setLookupPosition] = useState<LookupPosition | null>(null);
  const videoSwitcher = useRef<HTMLDetailsElement | null>(null);
  const transcriptList = useRef<HTMLDivElement | null>(null);
  const [lookup, setLookup] = useState<WordLookup | null>(null);
  const previousVideoId = useRef(videoId);

  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  useEffect(() => {
    if (previousVideoId.current === videoId) return;
    previousVideoId.current = videoId;
    resetShadowingCapture();
    setVideoInput(""); setPlayer(null); setCues([]); setCaptionInput(""); setDraftRows([]);
    setTranscriptOrigin(null); setTranslations({}); setSavedCueIds(new Set()); setCopiedCueId("");
    setTranscriptDetached(false); setSidebarTab("subtitles"); setSavedVideoWords([]); setSavedVideoSentences([]);
    setSavingCueIds(new Set()); savingCueIdsRef.current.clear();
    sentenceMutationIds.current.clear(); studyRevision.current += 1;
    setActiveIndex(0); activeIndexRef.current = 0;
    setPracticeMode("watch"); setLoopCue(false);
    setError(""); setMessage("");
  }, [videoId]);
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    catalogLoad.current = controller;
    const catalog = YOUTUBE_RECOMMENDATIONS.find(item => item.id === videoId);
    setTranscriptLoading(true);
    setCues([]); setTranscriptOrigin(null); setTranscriptSaved(false); setActiveIndex(0); activeIndexRef.current = 0;
    try {
      const saved = loadSavedTranscript(window.localStorage, user.id, videoId);
      if (saved) {
        setCues(saved.cues); setSourceLanguage(saved.language); setTranscriptOrigin("user");
        setTranscriptSaved(true); setTranscriptSourceKind(saved.sourceKind);
        setTranscriptLoading(false);
        return () => { controller.abort(); if (catalogLoad.current === controller) catalogLoad.current = null; };
      }
    } catch { /* Storage may be disabled; catalog lessons can still load. */ }
    if (!catalog?.transcriptPath) {
      setTranscriptLoading(false);
      return () => { controller.abort(); if (catalogLoad.current === controller) catalogLoad.current = null; };
    }
    void fetch(catalog.transcriptPath, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Unable to load the curated transcript.");
        return parseUserCaptions(await response.text());
      }).then(parsed => {
        if (controller.signal.aborted) return;
        setCues(parsed); setSourceLanguage("en"); setTranscriptOrigin("catalog"); setError("");
      }).catch(() => {
        if (!controller.signal.aborted) setError("The curated transcript could not load. You can still add your own.");
      }).finally(() => { if (!controller.signal.aborted) setTranscriptLoading(false); });
    return () => { controller.abort(); if (catalogLoad.current === controller) catalogLoad.current = null; };
  }, [user?.id, videoId, reloadTranscript]);
  useEffect(() => {
    if (!user || !videoId) return;
    let active = true;
    void (async () => {
      const token = await getAccessToken();
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };
      const sentencesResponse = await fetch("/api/sentences", { headers });
      if (!sentencesResponse.ok) throw new Error("Saved sentences unavailable");
      const sentenceData = await sentencesResponse.json() as { sentences?: SavedSentence[] };
      const words: SavedWord[] = [];
      let offset: number | null = 0;
      while (offset !== null) {
        const response = await fetch(`/api/words?offset=${offset}`, { headers });
        if (!response.ok) throw new Error("Saved words unavailable");
        const data = await response.json() as { words?: SavedWord[]; nextOffset?: number | null };
        words.push(...data.words || []);
        offset = data.nextOffset ?? null;
      }
      if (active) {
        setSavedVideoWords(words.filter(item => videoIdFromUrl(item.url) === videoId));
        setSavedVideoSentences((sentenceData.sentences || []).filter(item => videoIdFromUrl(item.sourceUrl) === videoId));
      }
    })().catch(() => { if (active) setError("Saved lesson items could not load. Retry by reopening the lesson."); });
    return () => { active = false; };
  }, [getAccessToken, user?.id, videoId]);
  useEffect(() => {
    setSavedCueIds(new Set(cues.filter(cue => savedVideoSentences.some(sentence =>
      sentence.timestampMs !== null && Math.abs(sentence.timestampMs - cue.startMs) < 500 &&
      sentence.sourceText.trim() === cue.sourceText.trim())).map(cue => cue.id)));
  }, [cues, savedVideoSentences]);
  useEffect(() => {
    if (!player) return;
    const seconds = Number(new URLSearchParams(window.location.search).get("t"));
    if (Number.isFinite(seconds) && seconds > 0 && seconds < 864000) player.seekTo(seconds, true);
  }, [player, videoId]);
  useEffect(() => {
    const browser = window as SpeechWindow;
    setSpeechAvailable(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
    setAudioCaptureAvailable(typeof navigator.mediaDevices?.getUserMedia === "function" && typeof window.MediaRecorder === "function");
    return () => { recordingGeneration.current += 1; recordingPendingRef.current = false; releaseShadowingSession(); discardRecordedAudio(false); lookupRequest.current?.abort(); };
  }, []);
  useEffect(() => {
    if (!player) return;
    setAvailableRates(player.getAvailablePlaybackRates());
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, player.getCurrentTime());
      const duration = Math.max(0, player.getDuration());
      const progress = progressRef.current;
      if (progress) {
        progress.max = String(Math.max(1, duration));
        progress.value = String(Math.min(seconds, Math.max(1, duration)));
      }
      if (timeLabelRef.current) timeLabelRef.current.textContent = `${formatPlaybackTime(seconds)} / ${formatPlaybackTime(duration)}`;
      const playing = player.getPlayerState() === 1;
      setIsPlaying(current => current === playing ? current : playing);
      if (practiceMode === "shadowing" && (listening || startingRecording)) return;
      const currentTime = Math.max(0, player.getCurrentTime() * 1000);
      const previous = cues[activeIndexRef.current];
      if (previous && currentTime >= previous.endMs && currentTime < previous.endMs + 1000 &&
          boundaryHandled.current !== previous.id) {
        boundaryHandled.current = previous.id;
        if (loopCue) {
          player.seekTo(previous.startMs / 1000, true);
          player.playVideo();
          boundaryHandled.current = "";
          return;
        }
        if (autoPause) player.pauseVideo();
      }
      const index = cueIndexForStudyTime(cues, currentTime);
      if (index !== activeIndexRef.current) {
        activeIndexRef.current = index;
        boundaryHandled.current = "";
        setActiveIndex(index);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [autoPause, cues, listening, loopCue, player, practiceMode, startingRecording]);

  const cue = cues[activeIndex] || null;
  shadowContext.current = `${videoId}:${cue?.id || ""}:${practiceMode}`;
  const result = evaluation?.cueId === cue?.id && evaluation?.mode === practiceMode ? evaluation.value : null;
  useEffect(() => {
    if (practiceMode === "shadowing" && result) shadowResultRef.current?.scrollIntoView({ block: "nearest" });
  }, [practiceMode, result]);
  useEffect(() => {
    resetShadowingCapture();
    setAttempt(""); setEvaluation(null); setDictationHintCount(0); setLookup(null); lookupRequest.current?.abort();
    return () => { recordingGeneration.current += 1; recordingPendingRef.current = false; releaseShadowingSession(); discardRecordedAudio(false); };
  }, [cue?.id, practiceMode, videoId]);
  useEffect(() => {
    if (!lookup) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      lookupRequest.current?.abort();
      setLookup(null);
      lookupTrigger.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lookup]);
  useLayoutEffect(() => {
    if (!lookup) return;
    const popup = lookupPopup.current;
    if (!popup) return;
    const position = () => {
      const trigger = lookupTrigger.current;
      if (!trigger?.isConnected) { setLookup(null); return; }
      const anchor = trigger.getBoundingClientRect();
      const scrollArea = trigger.closest(".transcript-list, .lc-media-area");
      const visibleArea = scrollArea?.getBoundingClientRect();
      if (anchor.bottom <= 0 || anchor.top >= window.innerHeight || anchor.right <= 0 || anchor.left >= window.innerWidth ||
          (visibleArea && (anchor.bottom <= visibleArea.top || anchor.top >= visibleArea.bottom))) {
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
      const placeBelow = contentHeight <= belowSpace || (contentHeight > aboveSpace && belowSpace >= aboveSpace);
      const maxHeight = Math.min(500, placeBelow ? belowSpace : aboveSpace);
      const top = placeBelow ? anchor.bottom + gap : anchor.top - Math.min(contentHeight, maxHeight) - gap;
      setLookupPosition(current => current?.left === left && current.top === top && current.maxHeight === maxHeight
        ? current : { left, top, maxHeight });
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(popup);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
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
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [lookup]);
  useEffect(() => {
    const list = transcriptList.current;
    if (!list || transcriptDetached) return;
    const active = list.querySelector<HTMLElement>("[data-active-cue='true']");
    if (!active) return;
    list.scrollTo({ top: list.scrollTop + active.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3,
      behavior: "smooth" });
  }, [activeIndex, cues.length, transcriptDetached]);
  function returnToActiveCue() {
    const list = transcriptList.current;
    const active = list?.querySelector<HTMLElement>("[data-active-cue='true']");
    if (!list || !active) return;
    list.scrollTo({ top: list.scrollTop + active.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3,
      behavior: "smooth" });
    setTranscriptDetached(false);
    active.querySelector<HTMLElement>("button")?.focus();
  }
  useEffect(() => {
    if (secondaryLanguage === sourceLanguage || secondaryLanguage === targetLanguage) {
      const fallback = SUPPORTED_LANGUAGES.find(lang => lang.code !== sourceLanguage && lang.code !== targetLanguage);
      if (fallback) setSecondaryLanguage(fallback.code);
    }
  }, [secondaryLanguage, sourceLanguage, targetLanguage]);
  useEffect(() => {
    if (!cue || languageMode === "original") return;
    const nearby = cues.slice(Math.max(0, activeIndex - 1), activeIndex + 2);
    const requests = nearby.map(item => ({ item, language: targetLanguage }));
    if (languageMode === "multilingual") requests.push({ item: cue, language: secondaryLanguage });
    const pending = requests.filter(({ item, language }, index, all) => language !== sourceLanguage &&
      !translations[`${item.id}:${language}`] && all.findIndex(candidate =>
        candidate.item.id === item.id && candidate.language === language) === index);
    const controllers = pending.map(({ item, language }) => {
      const controller = new AbortController();
      void fetch("/api/translate", {
        method: "POST", headers: { "content-type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ text: item.sourceText, sourceLanguage, targetLanguage: language, engine: "google" }),
      }).then(async response => {
        const body = (await response.json()) as { translation?: string };
        return response.ok ? body.translation : undefined;
      }).then(value => { if (!controller.signal.aborted) setTranslations(current => ({ ...current,
        [`${item.id}:${language}`]: value || "Translation unavailable" })); })
        .catch(() => { if (!controller.signal.aborted) setTranslations(current => ({ ...current,
          [`${item.id}:${language}`]: "Translation unavailable" })); });
      return controller;
    });
    return () => controllers.forEach(controller => controller.abort());
  }, [activeIndex, cue?.id, cues, languageMode, secondaryLanguage, sourceLanguage, targetLanguage]);

  function openVideo(event: React.FormEvent) {
    event.preventDefault();
    const url = youtubeWatchUrl(videoInput);
    if (!url) { setError("Enter a valid YouTube video URL or ID."); return; }
    setError(""); setMessage("");
    const id = new URL(url).searchParams.get("v") || "";
    videoSwitcher.current?.removeAttribute("open");
    if (id === videoId) setReloadTranscript(value => value + 1);
    else router.push(`/learning/youtube/${encodeURIComponent(id)}`);
  }
  async function lookupWord(raw: string) {
    const word = raw.replace(/^[^\p{L}]+|[^\p{L}\p{M}]+$/gu, "");
    if (!word || word.length > 100) return;
    player?.pauseVideo();
    lookupRequest.current?.abort();
    const controller = new AbortController();
    lookupRequest.current = controller;
    setLookupPosition(null);
    const base: WordLookup = { word, context: cue?.sourceText || "", phonetic: "", audioUrl: "", partOfSpeech: "",
      translation: "", definition: "", example: "", loading: true,
      saved: savedVideoWords.some(item => item.word.toLocaleLowerCase() === word.toLocaleLowerCase()), error: "" };
    setLookup(base);
    try {
      const [dictionaryResponse, translationResponse] = await Promise.all([
        fetch("/api/dictionary", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ word }), signal: controller.signal }),
        fetch("/api/translate", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: word, sourceLanguage, targetLanguage, engine: "google" }), signal: controller.signal }),
      ]);
      const dictionary = (await dictionaryResponse.json()) as { entry?: {
        phonetic?: string; phonetics?: Array<{ text?: string; audio?: string }>;
        meanings?: Array<{ partOfSpeech?: string; definitions?: Array<{ definition?: string; example?: string }> }>;
      } };
      const translated = (await translationResponse.json()) as { translation?: string };
      if (controller.signal.aborted) return;
      const meaning = dictionary.entry?.meanings?.find(item => item.definitions?.length);
      const definition = meaning?.definitions?.[0];
      setLookup({ ...base, phonetic: dictionaryResponse.ok ? dictionary.entry?.phonetic || dictionary.entry?.phonetics?.find(item => item.text)?.text || "" : "",
        audioUrl: dictionaryResponse.ok ? dictionary.entry?.phonetics?.find(item => item.audio)?.audio || "" : "",
        partOfSpeech: dictionaryResponse.ok ? meaning?.partOfSpeech || "" : "",
        translation: translationResponse.ok ? translated.translation || "" : "",
        definition: dictionaryResponse.ok ? definition?.definition || "" : "",
        example: dictionaryResponse.ok ? definition?.example || "" : "", loading: false });
    } catch {
      if (!controller.signal.aborted) setLookup({ ...base, loading: false, error: "Lookup unavailable. Try again." });
    }
  }
  async function saveLookupWord() {
    if (!lookup || !cue) return;
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to save this word.");
      const response = await fetch("/api/words", { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ word: lookup.word, context: cue.sourceText,
          url: `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(cue.startMs / 1000)}s`,
          savedAt: Date.now(), deck: "YouTube" }) });
      if (!response.ok) throw new Error("Unable to save word.");
      setSavedVideoWords(items => [...items, { word: lookup.word, context: cue.sourceText,
        url: `https://www.youtube.com/watch?v=${videoId}`, savedAt: Date.now(), deck: "YouTube" }]);
      setLookup(value => value ? { ...value, saved: true, error: "" } : null);
    } catch (failure) {
      setLookup(value => value ? { ...value, error: failure instanceof Error ? failure.message : "Unable to save word." } : null);
    }
  }
  function wordButtons(text: string) {
    return text.split(/(\s+)/u).map((part, index) => /\p{L}/u.test(part)
      ? <button key={`${index}-${part}`} type="button" className="lc-lookup-token" aria-haspopup="dialog"
          onClick={event => { lookupTrigger.current = event.currentTarget; void lookupWord(part); }}>{part}</button>
      : <span key={`${index}-${part}`}>{part}</span>);
  }
  function releaseShadowingSession() {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null; recognition.onerror = null; recognition.onend = null;
      try { recognition.stop(); } catch { /* The browser may already have ended recognition. */ }
    }
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder) {
      recorder.ondataavailable = null; recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
    }
    recordingStreamRef.current?.getTracks().forEach(track => track.stop());
    recordingStreamRef.current = null;
  }
  function discardRecordedAudio(updateState = true) {
    recordedAudioPlayer.current?.pause();
    if (recordedAudioUrlRef.current) URL.revokeObjectURL(recordedAudioUrlRef.current);
    recordedAudioUrlRef.current = null;
    if (updateState) setRecordedAudioUrl(null);
  }
  function resetShadowingCapture() {
    recordingGeneration.current += 1;
    recordingPendingRef.current = false;
    releaseShadowingSession(); discardRecordedAudio();
    setListening(false); setStartingRecording(false);
  }
  function startSpeechTranscription(context: string) {
    const browser = window as SpeechWindow;
    const Constructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Constructor) return false;
    const recognition = new Constructor();
    recognition.lang = sourceLanguage;
    recognition.onresult = event => {
      if (shadowContext.current !== context) return;
      setAttempt(event.results[0]?.[0]?.transcript || "");
      setEvaluation(null);
    };
    recognition.onerror = () => {
      if (shadowContext.current === context) setError("Voice transcription unavailable. You can type what you said below.");
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (!recorderRef.current && shadowContext.current === context) setListening(false);
    };
    try { recognition.start(); recognitionRef.current = recognition; return true; }
    catch { setError("Voice transcription unavailable. You can type what you said below."); return false; }
  }
  async function toggleShadowingRecording() {
    if (!cue || startingRecording) return;
    if (listening) {
      const recorder = recorderRef.current;
      if (recorder?.state === "recording") recorder.stop();
      const recognition = recognitionRef.current;
      if (recognition) { try { recognition.stop(); } catch { /* Already stopped. */ } }
      setListening(false);
      return;
    }
    if (recordingPendingRef.current) return;
    const context = shadowContext.current;
    player?.pauseVideo(); setError(""); discardRecordedAudio();
    if (!audioCaptureAvailable) {
      if (startSpeechTranscription(context)) setListening(true);
      else setError("Microphone recording is unavailable here. Type your transcript below to compare it.");
      return;
    }
    const generation = ++recordingGeneration.current;
    recordingPendingRef.current = true; setStartingRecording(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (shadowContext.current !== context || recordingGeneration.current !== generation || !recordingPendingRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      recordingStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = event => { if (event.data.size > 0) chunks.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        if (recorderRef.current !== recorder) return;
        recorderRef.current = null; recordingStreamRef.current = null;
        if (recognitionRef.current) {
          try { recognitionRef.current.stop(); } catch { /* Recognition may already be ending. */ }
        }
        setListening(false);
        if (chunks.length > 0 && shadowContext.current === context) {
          const url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
          discardRecordedAudio(); recordedAudioUrlRef.current = url; setRecordedAudioUrl(url);
        }
      };
      recorder.start(); setListening(true);
      if (speechAvailable) startSpeechTranscription(context);
    } catch {
      if (recordingGeneration.current === generation) {
        releaseShadowingSession();
        if (shadowContext.current === context) setError("Microphone access failed. You can still type what you said below.");
      }
    } finally {
      if (shadowContext.current === context && recordingGeneration.current === generation) {
        recordingPendingRef.current = false; setStartingRecording(false);
      }
    }
  }
  async function playOwnRecording() {
    try {
      const audio = recordedAudioPlayer.current;
      if (!audio) return;
      player?.pauseVideo(); audio.currentTime = 0;
      await audio.play();
    }
    catch { setError("Unable to play this recording. Try recording again."); }
  }
  function prepareCaptions(event: React.FormEvent) {
    event.preventDefault();
    try {
      const rows = parseTranscriptInput(captionInput);
      setDraftRows(rows); setError(""); setMessage(`Review ${rows.length} lines and their times, then apply.`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Invalid caption file."); }
  }
  function applyCaptions() {
    try {
      const parsed = validateTranscriptDraft(draftRows);
      catalogLoad.current?.abort();
      setTranscriptLoading(false);
      resetShadowingCapture();
      setCues(parsed); setActiveIndex(0); activeIndexRef.current = 0;
      setSavedCueIds(new Set()); setCopiedCueId(""); setTranscriptDetached(false);
      studyRevision.current += 1;
      setSavingCueIds(new Set()); savingCueIdsRef.current.clear(); sentenceMutationIds.current.clear();
      setTranslations({}); setError(""); setTranscriptOrigin("user"); setTranscriptSaved(false);
      setTranscriptSourceKind(importSourceKind); setDraftRows([]);
      try {
        if (!user) throw new Error("Sign in to save this transcript.");
        saveTranscript(window.localStorage, user.id, { videoId, language: sourceLanguage, sourceKind: importSourceKind, cues: parsed });
        setTranscriptSaved(true);
        setMessage(`${parsed.length} captions loaded and saved in this browser.`);
      } catch {
        setMessage(`${parsed.length} captions loaded for this session. Browser storage is unavailable.`);
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Invalid transcript."); }
  }
  function removeTranscript() {
    if (!user) return;
    try {
      if (transcriptSaved) removeSavedTranscript(window.localStorage, user.id, videoId);
      resetShadowingCapture(); setDraftRows([]); setCaptionInput(""); setTranslations({});
      setSavedCueIds(new Set()); setCopiedCueId(""); setTranscriptDetached(false);
      studyRevision.current += 1; setSavingCueIds(new Set()); savingCueIdsRef.current.clear(); sentenceMutationIds.current.clear();
      setCues([]); setTranscriptOrigin(null); setTranscriptSaved(false); setActiveIndex(0); activeIndexRef.current = 0;
      setPracticeMode("watch"); setLoopCue(false);
      setReloadTranscript(value => value + 1); setError("");
      setMessage(transcriptSaved ? "Your transcript was removed from this browser." : "Transcript discarded.");
    } catch { setError("Unable to remove the saved transcript from this browser."); }
  }
  function seekCue(index: number) {
    const selected = cues[index];
    if (!selected) return;
    resetShadowingCapture();
    activeIndexRef.current = index; boundaryHandled.current = "";
    setActiveIndex(index);
    player?.seekTo(selected.startMs / 1000, true);
  }
  function replayCue() {
    if (!cue) return;
    recordedAudioPlayer.current?.pause();
    boundaryHandled.current = "";
    player?.seekTo(cue.startMs / 1000, true);
    player?.playVideo();
  }
  function seekVideo(seconds: number) {
    player?.seekTo(seconds, true);
    if (timeLabelRef.current) timeLabelRef.current.textContent = `${formatPlaybackTime(seconds)} / ${formatPlaybackTime(player?.getDuration() || 0)}`;
  }
  function formatPlaybackTime(seconds: number) {
    const value = Math.floor(Math.max(0, seconds));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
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
    modePicker.current?.removeAttribute("open");
    if (mode === practiceMode) return;
    resetShadowingCapture();
    setPracticeMode(mode); setEvaluation(null); setAttempt(""); setLoopCue(false);
    if (mode !== "watch") player?.pauseVideo();
  }
  function checkAttempt(event: React.FormEvent) {
    event.preventDefault();
    if (!cue || !attempt.trim()) return;
    setEvaluation({ cueId: cue.id, mode: practiceMode,
      value: practiceMode === "dictation" ? evaluateDictationAttempt(cue.sourceText, attempt)
        : evaluateShadowingAttempt(cue.sourceText, attempt) });
  }
  async function copyCue(selected: LearningSubtitleCue) {
    try {
      await navigator.clipboard.writeText(selected.sourceText);
      setCopiedCueId(selected.id);
    } catch { setError("Unable to copy this sentence. Check clipboard access."); }
  }
  async function saveCue(selected: LearningSubtitleCue | null = cue) {
    if (!selected || !videoId || savedCueIds.has(selected.id) || savingCueIdsRef.current.has(selected.id)) return;
    savingCueIdsRef.current.add(selected.id);
    setSavingCueIds(current => new Set(current).add(selected.id));
    const revision = studyRevision.current;
    const mutationId = sentenceMutationIds.current.get(selected.id) || crypto.randomUUID();
    sentenceMutationIds.current.set(selected.id, mutationId);
    setMessage(""); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to save this sentence.");
      const response = await fetch("/api/sentences", {
        method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sourceText: selected.sourceText,
          translatedText: translations[`${selected.id}:${targetLanguage}`] === "Translation unavailable"
            ? "" : translations[`${selected.id}:${targetLanguage}`] || "", sourceLanguage,
          targetLanguage, sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
          timestampMs: selected.startMs, clientMutationId: mutationId }),
      });
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error || "Unable to save this sentence.");
      }
      if (revision === studyRevision.current) {
        const body = await response.json() as { sentence?: SavedSentence };
        if (body.sentence) setSavedVideoSentences(items => [...items, body.sentence!]);
        setSavedCueIds(current => new Set(current).add(selected.id));
        setMessage("Sentence saved to your collection.");
      }
    } catch (failure) { if (revision === studyRevision.current) setError(failure instanceof Error ? failure.message : "Unable to save this sentence."); }
    finally {
      if (revision === studyRevision.current) {
        savingCueIdsRef.current.delete(selected.id);
        setSavingCueIds(current => { const next = new Set(current); next.delete(selected.id); return next; });
      }
    }
  }

  if (!ready || !user) return null;
  const targetText = cue ? targetLanguage === sourceLanguage ? cue.sourceText
    : translations[`${cue.id}:${targetLanguage}`] || "Translating…" : "";
  const secondaryText = cue ? secondaryLanguage === sourceLanguage ? cue.sourceText
    : translations[`${cue.id}:${secondaryLanguage}`] || "Translating…" : "";
  const hideAnswer = practiceMode === "dictation" && !result;
  return <main className={`lc-shell lc-youtube-page${practiceMode === "shadowing" ? " lc-shadowing-page" : ""}`}>
    <header className="lc-topbar lc-youtube-heading">
      <div className="lc-youtube-heading-main"><Link href="/learning/youtube" aria-label="Back to YouTube videos" className="lc-study-back"><ArrowLeft aria-hidden="true" size={18} /></Link>
        <div><h1 title={videoTitle}>{videoTitle}</h1><span className="lc-study-channel">{videoChannel}</span></div>
      </div>
      <div className="lc-youtube-heading-actions">
        <LearningCenterMenu />
        <details className="lc-video-switcher" ref={videoSwitcher}><summary title="Change video"><Video aria-hidden="true" size={16} /><span>Change video</span></summary>
          <form className="yt-import-card lc-video-form" onSubmit={openVideo}>
            <label htmlFor="youtube-video-url">YouTube URL or video ID</label>
            <input id="youtube-video-url" value={videoInput} onChange={event => setVideoInput(event.target.value)}
              placeholder="Paste a YouTube link or video ID" required />
            <button className="btn-solid" type="submit">Open video <Play aria-hidden="true" size={15} /></button>
          </form>
        </details>
        <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer" className="lc-youtube-external" aria-label="Open video on YouTube" title="Open on YouTube"><ExternalLink aria-hidden="true" size={17} /></a>
        <button type="button" className="lc-youtube-sidebar-toggle" aria-label={sidebarVisible ? "Hide transcript sidebar" : "Show transcript sidebar"} aria-pressed={sidebarVisible} onClick={() => setSidebarVisible(value => !value)}>{sidebarVisible ? <PanelRightClose aria-hidden="true" size={17} /> : <PanelRightOpen aria-hidden="true" size={17} />}</button>
      </div>
    </header>
    {error && <p className="lc-study-notice error" role="alert">{error}</p>}
    {message && <p className="lc-study-notice" role="status">{message}</p>}
    {videoId && <div className={`lc-youtube-layout lc-youtube-workspace${sidebarVisible ? "" : " sidebar-hidden"}`} ref={workspaceRef} style={{ "--yt-sidebar-width": `${sidebarPercent}%` } as React.CSSProperties}><div className="lc-player-column">
      <div className="lc-media-area"><div className="lc-media-inner">
      <YouTubePlayer videoId={videoId} onPlayer={setPlayer} onError={setError} onRateChange={setRate} />
      {!cue && <div className="lc-caption-empty"><Captions aria-hidden="true" size={21} /><strong>{transcriptLoading ? "Loading lesson transcript…" : cues.length ? "Press play to follow the transcript." : "Ready when your transcript is."}</strong><p>{transcriptLoading ? "Preparing timed captions for this video." : cues.length ? "Choose a timestamp on the right to jump to a line." : "Add subtitles on the right to unlock replay, translation and practice."}</p></div>}
      {cue && <>
        <div className={`yt-subtitle-overlay font-md${practiceMode === "dictation" ? " is-dictation" : ""}`} aria-live={practiceMode === "dictation" ? "off" : "polite"}>
          <div className="yt-cue-badge-row"><span className="cue-time-pill">{cue.timestampLabel}</span>
            <span className="cue-speed-pill">{rate}×</span></div>
          {practiceMode === "dictation" ? <form className="lc-dictation-editor" onSubmit={checkAttempt}>
            {hideAnswer ? <div className="lc-dictation-target">
              <DictationMask source={cue.sourceText} attempt={attempt} hintCount={dictationHintCount} />
              <input className="lc-dictation-input" value={attempt} onChange={event => { setAttempt(event.target.value); setEvaluation(null); }}
                aria-label="Type the caption you hear" aria-describedby="lc-dictation-status" autoComplete="off" autoCapitalize="off" spellCheck={false} required />
            </div> : <p className="yt-sub-source">{wordButtons(cue.sourceText)}</p>}
            <div className="lc-dictation-footer"><p id="lc-dictation-status" role="status">{result ? `Text accuracy: ${result.accuracyScore}%.` : "Type below the hints. Tap the text to move the cursor."}</p>
              {result ? <button type="button" onClick={() => { setAttempt(""); setEvaluation(null); }}>Try again</button>
                : <button type="submit" disabled={!attempt.trim()}>Check</button>}</div>
            {result && <div className="lc-dictation-result" role="status"><div className="token-diff-row">{result.tokens.map((token, index) => <span key={`${index}-${token.expected}`} className={`diff-token diff-${token.status}`}>
              {token.status === "extra" ? `+ ${token.actual}` : token.status === "correct" ? token.expected : `${token.actual || "___"} → ${token.expected}`}</span>)}</div></div>}
          </form> : <>
            {languageMode !== "target" && <p className="yt-sub-source">{wordButtons(cue.sourceText)}</p>}
            {languageMode !== "original" && <div className="yt-sub-translations"><p className={`yt-sub-target${languageMode === "blur" ? " blurred-caption" : ""}`} tabIndex={languageMode === "blur" ? 0 : undefined}>{targetText}</p>
              {languageMode === "multilingual" && secondaryLanguage !== targetLanguage && secondaryLanguage !== sourceLanguage &&
                <p className="yt-sub-target secondary-target"><span className="lang-mini-tag">{secondaryLanguage.toUpperCase()}</span>{secondaryText}</p>}</div>}
          </>}
        </div>
        {practiceMode === "shadowing" && <section className="practice-mode-panel" aria-label="Shadowing practice">
          <div className="practice-panel-head"><h2>Speak after the original</h2></div>
          <div className="lc-shadow-instructions" aria-label="Shadowing steps">
            <span><b>01</b> Listen</span><span><b>02</b> Record</span><span><b>03</b> Compare</span>
          </div>
          <p className="workspace-sub lc-shadow-note">{listening ? "Recording now. Press Stop when you finish." :
            audioCaptureAvailable ? "Record your voice, then listen back. You can edit the transcript before comparing." :
              speechAvailable ? "Your browser can transcribe speech, but cannot save audio here. You can also type below." :
                "Microphone recording is unavailable in this browser. Type what you said below."}</p>
          <form className="shadow-input-row" onSubmit={checkAttempt}>
            <input value={attempt} onChange={event => { setAttempt(event.target.value); setEvaluation(null); }}
              aria-label="Transcript of what you said" placeholder="What did you say? Edit or type your transcript…" required />
            <button className="btn-solid compact-btn" type="submit" disabled={listening}>Compare</button>
          </form>
          {result && <div className="shadow-evaluation-card" ref={shadowResultRef} role="status">
            <strong>Text match: {result.accuracyScore}%</strong>
            <div className="token-diff-row">{result.tokens.map((token, index) => <span key={`${index}-${token.expected}`}
              className={`diff-token diff-${token.status}`}>
              {token.status === "extra" ? `+ ${token.actual}` : token.status === "correct" ? token.expected
                : `${token.actual || "___"} → ${token.expected}`}</span>)}</div>
            {"feedback" in result && <><p>{result.feedback}</p><small>This compares words in the transcript, not pronunciation or fluency.</small></>}
          </div>}
        </section>}
      </>}
      </div></div>
      <div className={"lc-player-controls " + (practiceMode === "watch" ? "is-watch" : "is-practice")} aria-label="Practice controls">
        {practiceMode === "watch" && <div className="lc-video-progress">
          <input ref={progressRef} type="range" min={0} max={1} defaultValue={0} step={0.1}
            onChange={event => seekVideo(Number(event.target.value))} aria-label="Seek video" />
        </div>}
        <div className="lc-controls-row">
          {practiceMode === "watch" ? <div className="lc-controls-left" role="group" aria-label="Video playback">
            <button type="button" onClick={() => isPlaying ? player?.pauseVideo() : player?.playVideo()}
              aria-label={isPlaying ? "Pause video" : "Play video"}>{isPlaying ? <Pause aria-hidden="true" size={18} /> : <Play aria-hidden="true" size={18} />}</button>
            <button type="button" disabled={!cue || activeIndex <= 0} onClick={() => stepCue(-1)} aria-label="Previous caption"><SkipBack aria-hidden="true" size={17} /></button>
            <button type="button" disabled={!cue || activeIndex >= cues.length - 1} onClick={() => stepCue(1)} aria-label="Next caption"><SkipForward aria-hidden="true" size={17} /></button>
            <button type="button" className={autoPause ? "active" : ""} disabled={!cue} aria-pressed={autoPause}
              onClick={() => setAutoPause(value => !value)} aria-label="Auto-pause after caption"><Repeat aria-hidden="true" size={17} /></button>
            <span className="lc-control-time" ref={timeLabelRef}>0:00 / 0:00</span>
          </div> : <>
            <div className="lc-controls-left" role="group" aria-label="Caption loop">
              <button type="button" className={loopCue ? "active" : ""} disabled={!cue} aria-pressed={loopCue}
                onClick={() => setLoopCue(value => !value)} aria-label="Loop this caption"><Repeat aria-hidden="true" size={17} /></button>
              <span className="lc-control-time" aria-label={"Caption " + (cue ? activeIndex + 1 : 0) + " of " + cues.length}>
                {String(cue ? activeIndex + 1 : 0).padStart(2, "0")} / {cues.length}
              </span>
              {listening && <span className="lc-record-indicator">REC</span>}
            </div>
            <div className="lc-controls-center" role="group" aria-label="Practice playback">
              <button type="button" disabled={!cue || activeIndex <= 0} onClick={() => stepCue(-1)} aria-label="Previous caption"><SkipBack aria-hidden="true" size={17} /></button>
              <button type="button" disabled={!cue || listening} onClick={replayCue} aria-label="Play original caption"><Play aria-hidden="true" size={17} /></button>
              {practiceMode === "shadowing" ? <>
                <button type="button" className={"lc-shadow-record" + (listening ? " recording" : "")}
                  disabled={!cue || startingRecording || (!audioCaptureAvailable && !speechAvailable)}
                  aria-pressed={listening} aria-label={listening ? "Stop recording" : "Record your voice"}
                  onClick={() => void toggleShadowingRecording()}>
                  {listening ? <CircleStop aria-hidden="true" size={17} /> : <Mic aria-hidden="true" size={17} />}
                </button>
                <button type="button" disabled={!recordedAudioUrl || listening} onClick={() => void playOwnRecording()}
                  aria-label="Play your recording"><AudioLines aria-hidden="true" size={17} /></button>
              </> : <button type="button" disabled={!cue || dictationHintCount >= cue.sourceText.trim().split(/\s+/u).length || Boolean(result)}
                onClick={() => setDictationHintCount(value => value + 1)} aria-label="Reveal next word hint"><Lightbulb aria-hidden="true" size={17} /></button>}
              <button type="button" disabled={!cue || activeIndex >= cues.length - 1} onClick={() => stepCue(1)} aria-label="Next caption"><SkipForward aria-hidden="true" size={17} /></button>
            </div>
          </>}
          <div className="lc-controls-right">
            <label className="lc-rate-select"><span className="lc-sr-only">Playback speed</span>
              <select aria-label="Playback speed" value={rate} onChange={event => player?.setPlaybackRate(Number(event.target.value))}>
                {availableRates.map(speed => <option key={speed} value={speed}>{speed}×</option>)}
              </select>
            </label>
            {cue && <details className="lc-cue-settings"><summary aria-label="Subtitle settings" title="Subtitle settings"><Captions aria-hidden="true" size={18} /></summary>
              <div className="subtitle-config-bar">
                <div className="config-group"><span className="config-label">Subtitle display</span><div className="speed-pills">
                  {(["original", "target", "bilingual", "multilingual", "blur"] as const).map(mode =>
                    <button key={mode} type="button" className={"speed-pill" + (languageMode === mode ? " active" : "")}
                      onClick={() => setLanguageMode(mode)}>{mode}</button>)}
                </div></div>
                <div className="config-group lc-language-controls">
                  <label>Original<select value={sourceLanguage} onChange={event => { setSourceLanguage(event.target.value); setTranslations({}); }}>
                    {SUPPORTED_LANGUAGES.map(lang => <option key={lang.code} value={lang.code}>{lang.label}</option>)}</select></label>
                  <label>Translation<select value={targetLanguage} onChange={event => setTargetLanguage(event.target.value)}>
                    {SUPPORTED_LANGUAGES.map(lang => <option key={lang.code} value={lang.code}>{lang.label}</option>)}</select></label>
                  {languageMode === "multilingual" && <label>Additional<select value={secondaryLanguage}
                    onChange={event => setSecondaryLanguage(event.target.value)}>
                    {SUPPORTED_LANGUAGES.filter(lang => lang.code !== sourceLanguage && lang.code !== targetLanguage)
                      .map(lang => <option key={lang.code} value={lang.code}>{lang.label}</option>)}</select></label>}
                </div>
              </div>
            </details>}
            <details className="yt-mode-picker" ref={modePicker}>
              <summary aria-label={"Choose learning mode, current: " + (practiceMode === "watch" ? "Video" : practiceMode)}
                title="Choose learning mode"><PracticeModeIcon mode={practiceMode} /><ChevronDown aria-hidden="true" size={13} /></summary>
              <div className="yt-mode-switcher" role="group" aria-label="Learning mode">
                {(["watch", "shadowing", "dictation"] as const).map(mode => <button key={mode} type="button"
                  className={"yt-mode-btn" + (practiceMode === mode ? " active" : "")}
                  disabled={!cue && mode !== "watch"} onClick={() => switchPractice(mode)} aria-pressed={practiceMode === mode}>
                  <PracticeModeIcon mode={mode} /><span>{mode === "watch" ? "Video" : mode === "shadowing" ? "Shadowing" : "Dictation"}</span>
                  <small>{mode === "watch" ? "Follow captions" : mode === "shadowing" ? "Compare a speech transcript" : "Listen and type"}</small>
                </button>)}
              </div>
            </details>
          </div>
        </div>
        <audio ref={recordedAudioPlayer} src={recordedAudioUrl || undefined} preload="none" aria-label="Your shadowing recording" />
      </div>
    </div>{sidebarVisible && <aside className="lc-transcript-sidebar" aria-label="Study content"><div className="lc-sidebar-resizer" role="separator" tabIndex={0} aria-label="Resize transcript sidebar" aria-orientation="vertical" aria-valuemin={26} aria-valuemax={57} aria-valuenow={Math.round(sidebarPercent)}
      onPointerDown={event => { if (window.innerWidth <= 700) return; resizingSidebar.current = true; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={event => { if (resizingSidebar.current) resizeSidebar(event.clientX); }}
      onPointerUp={event => { resizingSidebar.current = false; event.currentTarget.releasePointerCapture(event.pointerId); }}
      onPointerCancel={() => { resizingSidebar.current = false; }}
      onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); setSidebarPercent(value => Math.max(26, Math.min(57, value + (event.key === "ArrowLeft" ? 2 : -2)))); } }} />
      <div className="transcript-box">
      <nav className="lc-study-sidebar-tabs" role="tablist" aria-label="Study collections">
        {([ ["subtitles", Captions, "Subtitles", cues.length], ["words", BookOpen, "Words", savedVideoWords.length],
          ["sentences", Bookmark, "Sentences", savedVideoSentences.length], ["sources", FileText, "Sources", null] ] as const)
          .map(([id, Icon, label, count]) => <button key={id} type="button" role="tab" aria-selected={sidebarTab === id}
            onClick={() => setSidebarTab(id)}><Icon aria-hidden="true" size={18} /><span>{label}{count !== null && <b>{count || "—"}</b>}</span></button>)}
      </nav>
      {sidebarTab === "subtitles" && <section className="lc-sidebar-panel" role="tabpanel" aria-label="Subtitles">
      {cues.length > 0 && <div className="lc-transcript-source"><span>{transcriptOrigin === "catalog" ? <>Transcript: <a href="https://svs.gsfc.nasa.gov/10116/" target="_blank" rel="noopener noreferrer">NASA/Goddard <ExternalLink aria-hidden="true" size={12} /></a></> :
        `Your ${transcriptSourceKind === "file" ? "file" : "pasted"} transcript · ${transcriptSaved ? "saved in this browser" : "this session only"}`}</span>
        {transcriptOrigin === "user" && <button type="button" onClick={removeTranscript}>{transcriptSaved ? "Remove saved track" : "Discard transcript"}</button>}</div>}
      {!cues.length ? <div className="lc-transcript-empty"><Captions aria-hidden="true" size={21} /><strong>{transcriptLoading ? "Loading transcript…" : "No transcript yet"}</strong><p>{transcriptLoading ? "The lesson will be ready shortly." : "Import subtitles you have permission to use. Lines will appear here with timestamps, like a reading companion."}</p>
        <button type="button" className="lc-empty-transcript-link" onClick={() => setSidebarTab("sources")}>Add a transcript</button>
      </div> : <div className="transcript-list" ref={transcriptList} tabIndex={0} aria-label="Transcript lines"
        onWheel={() => setTranscriptDetached(true)}
        onTouchStart={() => setTranscriptDetached(true)}
        onKeyDown={event => { if (["PageDown", "PageUp", "Home", "End", "ArrowDown", "ArrowUp"].includes(event.key)) setTranscriptDetached(true); }}>
        {cues.map((item, index) => <article key={item.id} data-active-cue={index === activeIndex ? "true" : undefined}
          className={`transcript-cue-item${index === activeIndex ? " active" : ""}`}>
          <div className="lc-transcript-row-head">
            <button type="button" className="tc-meta lc-cue-seek" onClick={() => seekCue(index)} aria-label={`Seek to ${item.timestampLabel}`}><Play aria-hidden="true" size={12} />{item.timestampLabel}</button>
            <div className="lc-transcript-row-actions">
              <button type="button" disabled={hideAnswer} onClick={() => void copyCue(item)} aria-label={`Copy caption at ${item.timestampLabel}`}>{copiedCueId === item.id ? <><Check aria-hidden="true" size={13} />Copied</> : <><Copy aria-hidden="true" size={13} />Copy</>}</button>
              <button type="button" disabled={savedCueIds.has(item.id) || savingCueIds.has(item.id)} onClick={() => void saveCue(item)} aria-label={`Save caption at ${item.timestampLabel}`}>{savedCueIds.has(item.id) ? <Check aria-hidden="true" size={13} /> : <Bookmark aria-hidden="true" size={13} />}{savedCueIds.has(item.id) ? "Saved" : savingCueIds.has(item.id) ? "Saving…" : "Save"}</button>
            </div>
          </div>
          {index === activeIndex && !hideAnswer ? <p className="tc-source">{wordButtons(item.sourceText)}</p> :
            <button type="button" className="tc-source lc-transcript-line" onClick={() => seekCue(index)}>
              {practiceMode === "dictation" ? `Cue ${index + 1} · ${item.sourceText.split(/\s+/).length} words` : item.sourceText}
            </button>}
          {index === activeIndex && !hideAnswer && languageMode !== "original" &&
            <p className={`tc-target${languageMode === "blur" ? " blurred-caption" : ""}`} tabIndex={languageMode === "blur" ? 0 : undefined}>{targetText}</p>}
          {index !== activeIndex && practiceMode !== "dictation" && languageMode !== "original" &&
            translations[`${item.id}:${targetLanguage}`] && translations[`${item.id}:${targetLanguage}`] !== "Translation unavailable" &&
            <p className={`tc-target${languageMode === "blur" ? " blurred-caption" : ""}`} tabIndex={languageMode === "blur" ? 0 : undefined}>{translations[`${item.id}:${targetLanguage}`]}</p>}
        </article>)}
      </div>}
      {transcriptDetached && cues.length > 0 && <button type="button" className="lc-back-to-active" onClick={returnToActiveCue}><Captions aria-hidden="true" size={14} />Back to current line</button>}
      </section>}
      {sidebarTab === "words" && <section className="lc-sidebar-panel lc-saved-list" role="tabpanel" aria-label="Saved words in this video">
        <header><strong>Words from this video</strong><Link href="/learning/vocab">Open library <ExternalLink aria-hidden="true" size={13} /></Link></header>
        {savedVideoWords.length ? savedVideoWords.map((item, index) => <article key={item.id || `${item.word}-${index}`}>
          <strong>{item.word}</strong><p>{item.context}</p><small>{item.deck}</small>
        </article>) : <p className="lc-saved-empty">No words saved from this video yet. Select a word in the transcript to save it.</p>}
      </section>}
      {sidebarTab === "sentences" && <section className="lc-sidebar-panel lc-saved-list" role="tabpanel" aria-label="Saved sentences in this video">
        <header><strong>Sentences from this video</strong><Link href="/learning/vocab?tab=sentences">Open library <ExternalLink aria-hidden="true" size={13} /></Link></header>
        {savedVideoSentences.length ? savedVideoSentences.map(item => <article key={item.id}>
          <button type="button" className="lc-saved-seek" onClick={() => { if (item.timestampMs !== null) player?.seekTo(item.timestampMs / 1000, true); }}>
            {item.timestampMs !== null ? formatPlaybackTime(item.timestampMs / 1000) : "Saved"}</button>
          <strong>{item.sourceText}</strong>{item.translatedText && <p>{item.translatedText}</p>}
        </article>) : <p className="lc-saved-empty">No sentences saved from this video yet. Use Save beside a transcript line.</p>}
      </section>}
      {sidebarTab === "sources" && <section className="lc-sidebar-panel lc-sources-panel" role="tabpanel" aria-label="Transcript sources">
        <p className="lc-sources-summary">{transcriptOrigin === "catalog" ? "Curated transcript · NASA/Goddard" : transcriptOrigin === "user" ?
          `Your ${transcriptSourceKind === "file" ? "file" : "pasted"} transcript` : "Add a transcript for this video."}</p>
      <details className="lc-transcript-import" ref={transcriptImport} open={!cues.length}>
        <summary>{cues.length ? "Replace transcript" : "Add a transcript"} <ChevronDown aria-hidden="true" size={14} /></summary>
        <form className="yt-import-card" onSubmit={prepareCaptions}>
          <p>Paste SRT/VTT or timestamped text copied from a transcript. Lingora does not fetch captions from YouTube.</p>
          <label>Original language<select value={sourceLanguage} onChange={event => { setSourceLanguage(event.target.value); setTranslations({}); }}>
            {SUPPORTED_LANGUAGES.map(lang => <option key={lang.code} value={lang.code}>{lang.label}</option>)}</select></label>
          <textarea value={captionInput} onChange={event => { setCaptionInput(event.target.value); setDraftRows([]); setImportSourceKind("paste"); }}
            placeholder={"0:04 A sentence to practice.\n0:08 Another sentence.\n\nOr paste SRT/VTT captions."}
            rows={5} aria-label="SRT, VTT or timestamped transcript" />
          <input type="file" accept=".srt,.vtt,text/plain" aria-label="Choose subtitle file"
            onChange={event => { const file = event.target.files?.[0]; if (file) void file.text()
              .then(value => { setCaptionInput(value); setDraftRows([]); setImportSourceKind("file"); }).catch(() => setError("Unable to read subtitle file.")); }} />
          <button type="submit" className="btn-solid">Preview transcript</button>
        </form>
        {draftRows.length > 0 && <div className="lc-transcript-preview" aria-label="Transcript preview">
          <div className="lc-preview-head"><strong>Review {draftRows.length} lines</strong><small>Start and end times are editable.</small></div>
          {draftRows.some(row => row.inferredEnd) && <p>End times were estimated from the next start time. Check them against the video.</p>}
          <div className="lc-preview-list">{draftRows.map((row, index) => <div key={index} className="lc-preview-row">
            <span>{index + 1}</span>
            <label>Start<input aria-label={`Start time for line ${index + 1}`} value={row.start} onChange={event => setDraftRows(current => current.map((item, i) => i === index ? { ...item, start: event.target.value } : item))} /></label>
            <label>End<input aria-label={`End time for line ${index + 1}`} value={row.end} onChange={event => setDraftRows(current => current.map((item, i) => i === index ? { ...item, end: event.target.value } : item))} /></label>
            <label>Text<textarea aria-label={`Text for line ${index + 1}`} rows={2} value={row.text} onChange={event => setDraftRows(current => current.map((item, i) => i === index ? { ...item, text: event.target.value } : item))} /></label>
          </div>)}</div>
          <button type="button" className="btn-solid" onClick={applyCaptions}>Apply {draftRows.length} lines</button>
        </div>}
      </details></section>}
    </div></aside>}</div>}
    {lookup && createPortal(<section ref={lookupPopup} className="lc-word-popover" role="dialog"
      aria-label={`Lookup ${lookup.word}`}
      style={lookupPosition ? { left: lookupPosition.left, top: lookupPosition.top, maxHeight: lookupPosition.maxHeight } : { left: 0, top: 0, visibility: "hidden" }}>
      <header className="lc-word-popover-head">
        <div><small>WORD LOOKUP</small><strong>{lookup.word}</strong></div>
        <button type="button" aria-label="Close word lookup" onClick={() => { lookupRequest.current?.abort(); setLookup(null); lookupTrigger.current?.focus(); }}><X aria-hidden="true" size={17} /></button>
      </header>
      {(lookup.phonetic || lookup.audioUrl) && <div className="lc-word-phonetic">
        {lookup.phonetic && <span>{lookup.phonetic}</span>}
        {lookup.audioUrl && <button type="button" aria-label={`Play pronunciation of ${lookup.word}`} onClick={() => {
          void new Audio(lookup.audioUrl).play().catch(() => setLookup(current => current ? { ...current, error: "Audio unavailable." } : null));
        }}><Volume2 aria-hidden="true" size={16} /></button>}
      </div>}
      {lookup.loading ? <p className="lc-word-loading" role="status">Looking up this word…</p> : <>
        {lookup.translation ? <div className="lc-word-translation-row"><span>{targetLanguage.toUpperCase()}</span><p>{lookup.translation}</p></div> :
          !lookup.error && <p className="lc-word-empty">No translation found for this word.</p>}
        {lookup.error && <p className="lc-word-error" role="alert">{lookup.error}</p>}
        {(lookup.definition || lookup.example || lookup.context) && <details key={lookup.word} className="lc-word-details">
          <summary>Details <ChevronDown aria-hidden="true" size={16} /></summary>
          <div>
            {lookup.definition && <div className="lc-word-definition">
              {lookup.partOfSpeech && <span>{lookup.partOfSpeech}</span>}
              <p>{lookup.definition}</p>
            </div>}
            {lookup.example && <blockquote>“{lookup.example}”</blockquote>}
            {lookup.context && <p className="lc-word-context"><small>IN THIS LESSON</small>“{lookup.context}”</p>}
          </div>
        </details>}
        <div className="lc-word-popover-actions">
          <button type="button" className="lc-word-save" disabled={lookup.saved} onClick={() => void saveLookupWord()}>
            {lookup.saved ? <Check aria-hidden="true" size={15} /> : <Bookmark aria-hidden="true" size={15} />}
            {lookup.saved ? "Saved" : "Save word"}
          </button>
        </div>
      </>}
    </section>, document.body)}
  </main>;
}
