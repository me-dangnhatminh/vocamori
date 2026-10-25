"use client";

import { evaluateDictationAttempt, evaluateShadowingAttempt, SUBTITLE_SPEED_OPTIONS,
  SUPPORTED_LANGUAGES } from "@lingora/shared";
import type { DictationEvaluationResult, LearningSubtitleCue, ShadowingEvaluationResult,
  SubtitleLanguageMode } from "@lingora/shared";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLearningCenter } from "../../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../../features/learning-center/LearningCenterNav";
import { YouTubePlayer } from "../../../features/learning-center/YouTubePlayer";
import type { YouTubePlayerApi } from "../../../features/learning-center/YouTubePlayer";
import { cueIndexAtTime, parseUserCaptions } from "../../../features/learning-center/captions";
import { youtubeWatchUrl } from "../../../features/learning-center/youtube";

type PracticeMode = "watch" | "shadowing" | "dictation";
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

export default function YouTubeLearningPage() {
  const router = useRouter();
  const { user, ready, getAccessToken } = useLearningCenter();
  const [videoInput, setVideoInput] = useState("");
  const [videoId, setVideoId] = useState("");
  const [captionInput, setCaptionInput] = useState("");
  const [cues, setCues] = useState<LearningSubtitleCue[]>([]);
  const [player, setPlayer] = useState<YouTubePlayerApi | null>(null);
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
  const [practiceMode, setPracticeMode] = useState<PracticeMode>("watch");
  const [attempt, setAttempt] = useState("");
  const [evaluation, setEvaluation] = useState<{
    cueId: string; mode: PracticeMode; value: DictationEvaluationResult | ShadowingEvaluationResult;
  } | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionApi | null>(null);

  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  useEffect(() => {
    const browser = window as SpeechWindow;
    setSpeechAvailable(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
    return () => recognitionRef.current?.stop();
  }, []);
  useEffect(() => {
    if (!player) return;
    setAvailableRates(player.getAvailablePlaybackRates());
    const timer = window.setInterval(() => {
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
      const index = cueIndexAtTime(cues, currentTime);
      if (index !== activeIndexRef.current) {
        activeIndexRef.current = index;
        boundaryHandled.current = "";
        setActiveIndex(index);
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [autoPause, cues, loopCue, player]);

  const cue = cues[activeIndex] || null;
  const result = evaluation?.cueId === cue?.id && evaluation?.mode === practiceMode ? evaluation.value : null;
  useEffect(() => { setAttempt(""); setEvaluation(null); setMessage(""); }, [cue?.id, practiceMode]);
  useEffect(() => {
    if (secondaryLanguage === sourceLanguage || secondaryLanguage === targetLanguage) {
      const fallback = SUPPORTED_LANGUAGES.find(lang => lang.code !== sourceLanguage && lang.code !== targetLanguage);
      if (fallback) setSecondaryLanguage(fallback.code);
    }
  }, [secondaryLanguage, sourceLanguage, targetLanguage]);
  useEffect(() => {
    if (!cue || languageMode === "original") return;
    const languages = [targetLanguage, ...(languageMode === "multilingual" ? [secondaryLanguage] : [])]
      .filter((language, index, all) => language !== sourceLanguage && all.indexOf(language) === index);
    const controllers = languages.filter(language => !translations[`${cue.id}:${language}`]).map(language => {
      const controller = new AbortController();
      void fetch("/api/translate", {
        method: "POST", headers: { "content-type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ text: cue.sourceText, sourceLanguage, targetLanguage: language, engine: "google" }),
      }).then(async response => {
        const body = (await response.json()) as { translation?: string };
        return response.ok ? body.translation : undefined;
      }).then(value => { if (!controller.signal.aborted) setTranslations(current => ({ ...current,
        [`${cue.id}:${language}`]: value || "Translation unavailable" })); })
        .catch(() => { if (!controller.signal.aborted) setTranslations(current => ({ ...current,
          [`${cue.id}:${language}`]: "Translation unavailable" })); });
      return controller;
    });
    return () => controllers.forEach(controller => controller.abort());
  }, [cue?.id, languageMode, secondaryLanguage, sourceLanguage, targetLanguage]);

  function openVideo(event: React.FormEvent) {
    event.preventDefault();
    const url = youtubeWatchUrl(videoInput);
    if (!url) { setError("Enter a valid YouTube video URL or ID."); return; }
    setError(""); setMessage("");
    setVideoId(new URL(url).searchParams.get("v") || "");
    setTranslations({}); setCues([]); setCaptionInput("");
    setActiveIndex(0); activeIndexRef.current = 0;
  }
  function importCaptions(event: React.FormEvent) {
    event.preventDefault();
    try {
      const parsed = parseUserCaptions(captionInput);
      setCues(parsed); setActiveIndex(0); activeIndexRef.current = 0;
      setTranslations({}); setError(""); setMessage(`${parsed.length} captions loaded.`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Invalid caption file."); }
  }
  function seekCue(index: number) {
    const selected = cues[index];
    if (!selected) return;
    activeIndexRef.current = index; boundaryHandled.current = "";
    setActiveIndex(index);
    player?.seekTo(selected.startMs / 1000, true);
  }
  function replayCue() {
    if (!cue) return;
    boundaryHandled.current = "";
    player?.seekTo(cue.startMs / 1000, true);
    player?.playVideo();
  }
  function switchPractice(mode: PracticeMode) {
    setPracticeMode(mode); setEvaluation(null); setAttempt("");
    if (mode !== "watch") player?.pauseVideo();
  }
  function recordShadowing() {
    const browser = window as SpeechWindow;
    const Constructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Constructor) return;
    const recognition = new Constructor();
    recognitionRef.current = recognition;
    recognition.lang = sourceLanguage;
    recognition.onresult = event => { setAttempt(event.results[0]?.[0]?.transcript || ""); setListening(false); };
    recognition.onerror = () => { setError("Microphone transcription unavailable. Type your transcript instead."); setListening(false); };
    recognition.onend = () => setListening(false);
    try { recognition.start(); setListening(true); } catch { setError("Microphone unavailable. Type your transcript instead."); }
  }
  function checkAttempt(event: React.FormEvent) {
    event.preventDefault();
    if (!cue || !attempt.trim()) return;
    setEvaluation({ cueId: cue.id, mode: practiceMode,
      value: practiceMode === "dictation" ? evaluateDictationAttempt(cue.sourceText, attempt)
        : evaluateShadowingAttempt(cue.sourceText, attempt) });
  }
  async function saveCue() {
    if (!cue || !videoId) return;
    setMessage(""); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to save this sentence.");
      const response = await fetch("/api/sentences", {
        method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sourceText: cue.sourceText,
          translatedText: translations[`${cue.id}:${targetLanguage}`] === "Translation unavailable"
            ? "" : translations[`${cue.id}:${targetLanguage}`] || "", sourceLanguage,
          targetLanguage, sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
          timestampMs: cue.startMs, clientMutationId: crypto.randomUUID() }),
      });
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error || "Unable to save this sentence.");
      }
      setMessage("Sentence saved to your collection.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save this sentence."); }
  }

  if (!ready || !user) return null;
  const targetText = cue ? targetLanguage === sourceLanguage ? cue.sourceText
    : translations[`${cue.id}:${targetLanguage}`] || "Translating…" : "";
  const secondaryText = cue ? secondaryLanguage === sourceLanguage ? cue.sourceText
    : translations[`${cue.id}:${secondaryLanguage}`] || "Translating…" : "";
  const hideAnswer = practiceMode === "dictation" && !result;
  return <main className="lc-shell">
    <LearningCenterNav />
    <div className="lc-topbar"><div><span className="eyebrow-badge">LEARNING CENTER / YOUTUBE</span>
      <h1>Learn with a video</h1>
      <p className="workspace-sub">Bring a YouTube video and an SRT/VTT transcript you are allowed to use. Practice each caption here.</p>
    </div></div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    <form className="yt-import-card lc-video-form" onSubmit={openVideo}>
      <label htmlFor="youtube-video-url">YouTube video URL or ID</label>
      <input id="youtube-video-url" value={videoInput} onChange={event => setVideoInput(event.target.value)}
        placeholder="https://www.youtube.com/watch?v=…" required />
      <button className="btn-solid" type="submit">Load video</button>
    </form>
    {videoId && <div className="lc-youtube-layout lc-youtube-workspace"><div className="lc-player-column">
      <YouTubePlayer videoId={videoId} onPlayer={setPlayer} onError={setError} onRateChange={setRate} />
      <form className="yt-import-card" onSubmit={importCaptions}>
        <h2>Import your transcript</h2>
        <p className="workspace-sub">Paste SRT/VTT text or choose a local subtitle file. This page does not download YouTube captions.</p>
        <textarea value={captionInput} onChange={event => setCaptionInput(event.target.value)}
          placeholder={"1\n00:00:01,000 --> 00:00:03,000\nA sentence to practice."}
          rows={5} aria-label="SRT or VTT transcript" />
        <input type="file" accept=".srt,.vtt,text/plain" aria-label="Choose subtitle file"
          onChange={event => { const file = event.target.files?.[0]; if (file) void file.text()
            .then(setCaptionInput).catch(() => setError("Unable to read subtitle file.")); }} />
        <button type="submit" className="btn-solid">Use transcript</button>
      </form>
      {cue && <>
        <div className="subtitle-config-bar">
          <div className="config-group"><span className="config-label">Playback speed</span><div className="speed-pills">
            {SUBTITLE_SPEED_OPTIONS.map(speed => <button key={speed} type="button"
              disabled={!availableRates.includes(speed)} className={`speed-pill${rate === speed ? " active" : ""}`}
              onClick={() => player?.setPlaybackRate(speed)}>{speed}×</button>)}
          </div></div>
          <div className="config-group"><span className="config-label">Subtitle display</span><div className="speed-pills">
            {(["original", "target", "bilingual", "multilingual", "blur"] as const).map(mode =>
              <button key={mode} type="button" className={`speed-pill${languageMode === mode ? " active" : ""}`}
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
          <div className="config-group"><div className="hud-group">
            <button className="hud-pill" type="button" onClick={replayCue}>Replay cue</button>
            <button className={`hud-pill${autoPause ? " active" : ""}`} type="button" onClick={() => setAutoPause(value => !value)}>Auto-pause</button>
            <button className={`hud-pill${loopCue ? " active" : ""}`} type="button" onClick={() => setLoopCue(value => !value)}>Loop cue</button>
            <button className="hud-pill" type="button" onClick={() => void saveCue()}>Save sentence</button>
          </div></div>
        </div>
        <div className="yt-mode-switcher" role="group" aria-label="Learning mode">
          {(["watch", "shadowing", "dictation"] as const).map(mode => <button key={mode}
            type="button" className={`yt-mode-btn${practiceMode === mode ? " active" : ""}`}
            onClick={() => switchPractice(mode)}><span>{mode === "watch" ? "Watch" : mode === "shadowing" ? "Shadowing" : "Dictation"}</span>
            <small>{mode === "watch" ? "Follow captions" : mode === "shadowing" ? "Compare a speech transcript" : "Listen and type"}</small></button>)}
        </div>
        <div className="yt-subtitle-overlay font-md" aria-live="polite">
          <div className="yt-cue-badge-row"><span className="cue-time-pill">{cue.timestampLabel}</span>
            <span className="cue-speed-pill">{rate}×</span></div>
          {hideAnswer ? <p className="dictation-masked-banner">Listen and type {cue.sourceText.split(/\s+/).length} words. Turn off YouTube CC if captions appear in the player.</p> : <>
            {languageMode !== "target" && <p className="yt-sub-source">{cue.sourceText}</p>}
            {languageMode !== "original" && <div className="yt-sub-translations"><p className={`yt-sub-target${languageMode === "blur" ? " blurred-caption" : ""}`}>{targetText}</p>
              {languageMode === "multilingual" && secondaryLanguage !== targetLanguage && secondaryLanguage !== sourceLanguage &&
                <p className="yt-sub-target secondary-target"><span className="lang-mini-tag">{secondaryLanguage.toUpperCase()}</span>{secondaryText}</p>}</div>}
          </>}
        </div>
        {practiceMode !== "watch" && <section className="practice-mode-panel" aria-label={`${practiceMode} practice`}>
          <div className="practice-panel-head"><h2>{practiceMode === "shadowing" ? "Shadow this caption" : "Dictate this caption"}</h2>
            <button type="button" className="btn-outline compact-btn" onClick={replayCue}>Listen again</button></div>
          <p className="workspace-sub">{practiceMode === "shadowing"
            ? "Say the line, then type the words you said or use browser speech transcription. This checks text, not pronunciation."
            : "Listen and type the sentence. Punctuation is ignored."}</p>
          <form className="shadow-input-row" onSubmit={checkAttempt}>
            <input value={attempt} onChange={event => setAttempt(event.target.value)}
              placeholder={practiceMode === "dictation" ? "Type what you hear…" : "Transcript of what you said…"} required />
            {practiceMode === "shadowing" && speechAvailable && <button type="button"
              className="btn-outline compact-btn" onClick={recordShadowing} disabled={listening}>{listening ? "Listening…" : "Use mic"}</button>}
            <button className="btn-solid compact-btn" type="submit">Check</button>
          </form>
          {result && <div className="shadow-evaluation-card" role="status">
            <strong>{practiceMode === "shadowing" ? "Transcript match" : "Dictation accuracy"}: {result.accuracyScore}%</strong>
            <div className="token-diff-row">{result.tokens.map((token, index) => <span key={`${index}-${token.expected}`}
              className={`diff-token diff-${token.status}`}>
              {token.status === "extra" ? `+ ${token.actual}` : token.status === "correct" ? token.expected
                : `${token.actual || "___"} → ${token.expected}`}</span>)}</div>
            {"feedback" in result && <p>{result.feedback}</p>}
          </div>}
        </section>}
      </>}
    </div><aside className="lc-transcript-sidebar"><div className="transcript-box">
      <div className="transcript-head"><strong>Transcript</strong><small>{cues.length} cues</small></div>
      {!cues.length ? <p>Import a transcript to practice with this video.</p> : <div className="transcript-list">
        {cues.map((item, index) => <button key={item.id} type="button"
          className={`transcript-cue-item${index === activeIndex ? " active" : ""}`}
          onClick={() => seekCue(index)}><span className="tc-meta">{item.timestampLabel}</span>
          <span className="tc-source">{practiceMode === "dictation" && (index !== activeIndex || !result)
            ? `Cue ${index + 1} · ${item.sourceText.split(/\s+/).length} words` : item.sourceText}</span></button>)}
      </div>}
    </div></aside></div>}
  </main>;
}
