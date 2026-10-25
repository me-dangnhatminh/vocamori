"use client";

import { useEffect, useMemo, useState } from "react";

interface WordItem {
  word: string;
  lemma: string;
  partOfSpeech: string;
  pronunciation: string;
  meaning: string;
  definitionEn: string;
  synonyms: string[];
  line: string;
  book: string;
  srsStage: "new" | "learning" | "review" | "mastered";
  reps: number;
  intervalDays: number;
}

const INITIAL_WORDS: WordItem[] = [
  {
    word: "subtle",
    lemma: "subtle",
    partOfSpeech: "adjective",
    pronunciation: "/ˈsʌtəl/",
    meaning: "tinh tế; khó nhận ra",
    definitionEn: "So delicate or precise as to be difficult to analyze or describe.",
    synonyms: ["nuanced", "delicate", "understated"],
    line: "There is a subtle difference in the way they tell the story.",
    book: "My words",
    srsStage: "review",
    reps: 2,
    intervalDays: 3,
  },
  {
    word: "approach",
    lemma: "approach",
    partOfSpeech: "noun / verb",
    pronunciation: "/əˈproʊtʃ/",
    meaning: "cách tiếp cận; phương pháp",
    definitionEn: "A way of dealing with a situation or problem.",
    synonyms: ["method", "strategy", "perspective"],
    line: "I wanted to try a different approach to contextual language learning.",
    book: "IELTS",
    srsStage: "learning",
    reps: 1,
    intervalDays: 1,
  },
  {
    word: "gesture",
    lemma: "gesture",
    partOfSpeech: "noun",
    pronunciation: "/ˈdʒestʃər/",
    meaning: "cử chỉ; hành động biểu đạt",
    definitionEn: "A movement of part of the body, especially a hand or the head, to express an idea or meaning.",
    synonyms: ["signal", "motion", "expression"],
    line: "It was a small gesture, but it meant a lot to the entire team.",
    book: "My words",
    srsStage: "new",
    reps: 0,
    intervalDays: 0,
  },
  {
    word: "resilient",
    lemma: "resilient",
    partOfSpeech: "adjective",
    pronunciation: "/rɪˈzɪliənt/",
    meaning: "kiên cường; có khả năng phục hồi nhanh",
    definitionEn: "Able to withstand or recover quickly from difficult conditions.",
    synonyms: ["adaptable", "strong", "buoyant"],
    line: "Building a resilient architecture requires automatic fallback across translation engines.",
    book: "Tech",
    srsStage: "new",
    reps: 0,
    intervalDays: 0,
  },
];

interface VideoCue {
  id: number;
  time: string;
  en: string;
  translations: Record<string, string>;
  grammarNote: string;
}

const VIDEO_CUES: VideoCue[] = [
  {
    id: 0,
    time: "04:18",
    en: "There is a subtle difference in the way they tell the story.",
    translations: {
      vi: "Có một khác biệt tinh tế trong cách họ kể câu chuyện.",
      en: "There is a subtle difference in the way they tell the story.",
      ja: "物語の語り方には、微妙な違いがあります。",
      ko: "이야기를 풀어가는 방식에는 미묘한 차이가 있어요.",
      fr: "Il y a une différence subtile dans leur façon de raconter l’histoire.",
    },
    grammarNote: "There is + Noun Phrase + in the way [that] + Clause (Cấu trúc nhấn mạnh cách thức).",
  },
  {
    id: 1,
    time: "04:24",
    en: "I wanted to try a different approach that keeps every word in context.",
    translations: {
      vi: "Tôi muốn thử một cách tiếp cận khác giúp giữ mọi từ vựng trong ngữ cảnh.",
      en: "I wanted to try a different approach that keeps every word in context.",
      ja: "すべての単語を文脈の中で保つ別のアプローチを試したかったのです。",
      ko: "모든 단어를 문맥 속에 유지하는 다른 접근 방식을 시도하고 싶었습니다.",
      fr: "Je voulais essayer une approche différente qui garde chaque mot dans son contexte.",
    },
    grammarNote: "Relative clause 'that keeps...' bổ nghĩa cho danh từ 'approach'.",
  },
  {
    id: 2,
    time: "04:31",
    en: "It was a small gesture, but it made the entire conversation feel resilient and natural.",
    translations: {
      vi: "Đó là một cử chỉ nhỏ, nhưng nó khiến cả cuộc trò chuyện trở nên bền bỉ và tự nhiên.",
      en: "It was a small gesture, but it made the entire conversation feel resilient and natural.",
      ja: "小さなジェスチャーでしたが、会話全体がしなやかで自然に感じられました。",
      ko: "작은 제스처였지만 대화 전체를 유연하고 자연스럽게 만들었습니다.",
      fr: "C'était un petit geste, mais cela a rendu toute la conversation résiliente et naturelle.",
    },
    grammarNote: "Causative structure: make + Object + bare infinitive (feel + Adjective).",
  },
];

const ENGINE_OPTIONS = [
  { id: "google", label: "Google Translate (Free GTX)", badge: "Free" },
  { id: "siliconflow", label: "SiliconFlow AI (Qwen / DeepSeek)", badge: "AI Free" },
  { id: "mymemory", label: "MyMemory (Smart Chunking)", badge: "Free" },
  { id: "libretranslate", label: "LibreTranslate / Lingva", badge: "Open Free" },
  { id: "microsoft", label: "Microsoft Edge Translate", badge: "Free" },
];

export default function Home() {
  const [activeWorkspace, setActiveWorkspace] = useState<"video" | "reader" | "shelf">("video");
  const [isOn, setIsOn] = useState(true);
  const [subtitleMode, setSubtitleMode] = useState<"bilingual" | "blur" | "original">("bilingual");
  const [cueIndex, setCueIndex] = useState(0);
  const [autoPause, setAutoPause] = useState(false);
  const [loopCue, setLoopCue] = useState(false);
  const [targetLang, setTargetLang] = useState("vi");
  const [engine, setEngine] = useState("google");

  const [words, setWords] = useState<WordItem[]>(INITIAL_WORDS);
  const [savedNames, setSavedNames] = useState<string[]>(["subtle", "approach"]);
  const [selectedBook, setSelectedBook] = useState("all");
  const [shelfFilter, setShelfFilter] = useState<"all" | "due" | "mastered">("all");
  const [shelfSearch, setShelfSearch] = useState("");
  const [inspectedWord, setInspectedWord] = useState<WordItem | null>(INITIAL_WORDS[0]);

  // Reader & Multi-Engine Analyzer state
  const [readerInput, setReaderInput] = useState(
    "There is a subtle difference in the way they tell the story. Building a resilient learning habit requires a practical approach.",
  );
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerResult, setReaderResult] = useState<{
    translation: string;
    engine: string;
    fallback?: boolean;
    comparisons?: Array<{ engine: string; translation: string; latencyMs: number }>;
    analysis?: {
      wordCount: number;
      sentenceCount: number;
      estimatedLevel: string;
      keyTerms: Array<{ word: string; lemma: string; role: string; note: string }>;
      grammarPatterns: Array<{ pattern: string; explanation: string }>;
    };
  } | null>(null);

  // Active Recall SRS state inside Vocabulary Shelf
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [practiceMode, setPracticeMode] = useState<"flashcard" | "cloze">("flashcard");
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [practiceRevealed, setPracticeRevealed] = useState(false);
  const [clozeGuess, setClozeGuess] = useState("");
  const [clozeFeedback, setClozeFeedback] = useState("");

  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("lingora-demo-saved-words");
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setSavedNames(parsed.filter((item): item is string => typeof item === "string"));
        }
      }
    } catch {
      /* Storage optional */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem("lingora-demo-saved-words", JSON.stringify(savedNames));
    } catch {
      /* Preview still works */
    }
  }, [savedNames, ready]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2400);
  }

  function saveWord(word: string, contextLine?: string) {
    const normalized = word.toLowerCase().replace(/[^a-z'-]/g, "");
    if (!normalized) return;
    setSavedNames(current => (current.includes(normalized) ? current : [...current, normalized]));
    const existing = words.find(w => w.word.toLowerCase() === normalized);
    if (existing) {
      setInspectedWord(existing);
    } else {
      const created: WordItem = {
        word: normalized,
        lemma: normalized.replace(/(?:ing|ed|s)$/, "") || normalized,
        partOfSpeech: "term",
        pronunciation: `/${normalized}/`,
        meaning: "Đã lưu từ ngữ cảnh",
        definitionEn: "Contextual term captured from interactive reading or subtitles.",
        synonyms: [],
        line: contextLine || VIDEO_CUES[cueIndex]?.en || readerInput,
        book: selectedBook === "all" ? "My words" : selectedBook,
        srsStage: "new",
        reps: 0,
        intervalDays: 0,
      };
      setWords(prev => [created, ...prev]);
      setInspectedWord(created);
    }
    notify(`“${ normalized }” added to your word shelf`);
  }

  function removeWord(word: string) {
    const normalized = word.toLowerCase();
    setSavedNames(current => current.filter(item => item !== normalized));
    notify(`Removed “${word}” from saved shelf`);
  }

  function speakWord(text: string) {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      window.speechSynthesis.speak(u);
    }
  }

  async function runReaderTranslation(compareAll = false) {
    if (!readerInput.trim()) return;
    setReaderLoading(true);
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: readerInput,
          sourceLanguage: "en",
          targetLanguage: targetLang,
          engine,
          compare: compareAll,
        }),
      });
      if (!res.ok) throw new Error("API unavailable");
      const data = await res.json();
      setReaderResult(data);
    } catch {
      // Offline / static preview fallback
      setReaderResult({
        translation:
          targetLang === "vi"
            ? "Có một sự khác biệt tinh tế trong cách họ kể câu chuyện. Xây dựng thói quen học kiên cường đòi hỏi một cách tiếp cận thực tế."
            : VIDEO_CUES[0]!.translations[targetLang] || readerInput,
        engine,
        fallback: true,
        comparisons: compareAll
          ? [
              {
                engine: "google",
                translation:
                  "Có một sự khác biệt tinh tế trong cách họ kể câu chuyện. Xây dựng thói quen học kiên cường đòi hỏi một cách tiếp cận thực tế.",
                latencyMs: 142,
              },
              {
                engine: "siliconflow",
                translation:
                  "Cách họ kể câu chuyện có một nét khác biệt tinh tế. Việc hình thành thói quen học tập bền bỉ cần một phương pháp tiếp cận thực tiễn.",
                latencyMs: 380,
              },
              {
                engine: "mymemory",
                translation:
                  "Có một khác biệt nhỏ trong cách họ kể chuyện. Xây dựng thói quen học tập linh hoạt cần cách tiếp cận thực tế.",
                latencyMs: 215,
              },
            ]
          : undefined,
        analysis: {
          wordCount: readerInput.split(/\s+/).filter(Boolean).length,
          sentenceCount: 2,
          estimatedLevel: "B1-B2",
          keyTerms: [
            { word: "subtle", lemma: "subtle", role: "Adjective", note: "High-utility adjective" },
            { word: "resilient", lemma: "resilient", role: "Adjective", note: "Academic C1 term" },
            { word: "approach", lemma: "approach", role: "Noun", note: "Core academic noun" },
          ],
          grammarPatterns: [
            {
              pattern: "There + be (Existential clause)",
              explanation: "Introduces the presence of a nuanced distinction.",
            },
            {
              pattern: "Gerund Subject (Building a...)",
              explanation: "Uses a verb-ing phrase as the grammatical subject of the clause.",
            },
          ],
        },
      });
    } finally {
      setReaderLoading(false);
    }
  }

  function gradeWordSrs(item: WordItem, grade: "again" | "hard" | "good" | "easy") {
    setWords(prev =>
      prev.map(w => {
        if (w.word !== item.word) return w;
        const reps = grade === "again" ? 0 : w.reps + 1;
        const intervalDays =
          grade === "again" ? 0 : grade === "hard" ? 1 : grade === "good" ? Math.max(3, w.intervalDays * 2) : Math.max(5, w.intervalDays * 3);
        const srsStage =
          grade === "again"
            ? "learning"
            : intervalDays >= 5
            ? "mastered"
            : "review";
        return { ...w, reps, intervalDays, srsStage };
      }),
    );
    setPracticeRevealed(false);
    setClozeGuess("");
    setClozeFeedback("");
    setPracticeIdx(i => i + 1);
    notify(`Updated SRS schedule (${grade.toUpperCase()}) for “${item.word}”`);
  }

  const books = useMemo(() => ["all", "My words", "IELTS", "Tech"], []);
  const savedWordObjects = useMemo(
    () =>
      words.filter(w => {
        if (!savedNames.includes(w.word.toLowerCase())) return false;
        if (selectedBook !== "all" && w.book !== selectedBook) return false;
        if (shelfFilter === "due" && w.srsStage === "mastered") return false;
        if (shelfFilter === "mastered" && w.srsStage !== "mastered") return false;
        if (
          shelfSearch.trim() &&
          !`${w.word} ${w.meaning} ${w.line}`
            .toLowerCase()
            .includes(shelfSearch.trim().toLowerCase())
        ) {
          return false;
        }
        return true;
      }),
    [words, savedNames, selectedBook, shelfFilter, shelfSearch],
  );

  const currentCue = VIDEO_CUES[cueIndex] || VIDEO_CUES[0]!;
  const activePracticeWord =
    savedWordObjects.length > 0
      ? savedWordObjects[practiceIdx % savedWordObjects.length]
      : words[0];

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Lingora home">
          <img className="brand-logo" src="/assets/lingora-horizontal.svg" alt="Lingora" />
        </a>
        <nav aria-label="Primary navigation">
          <a href="#workspace">Interactive Studio</a>
          <a href="#method">How it works</a>
          <a href="#shelf">Word shelf</a>
        </nav>
        <a className="nav-action" href="/lingora-extension.zip" download>
          Download extension <span aria-hidden="true">↗</span>
        </a>
      </header>

      {/* Hero Section */}
      <section className="hero" id="top">
        <div className="hero-image" data-ui aria-label="A video lesson with bilingual captions" role="img">
          <div className="sun"></div>
          <div className="horizon"></div>
          <div className="hill hill-a"></div>
          <div className="hill hill-b"></div>
          <div className="figure">
            <i></i>
            <b></b>
          </div>
          <div className="player-controls">
            <span>▶</span>
            <div className="track">
              <i></i>
            </div>
            <small>{currentCue.time} / 12:42</small>
            <span>⌗</span>
          </div>
          <div className="caption-stack">
            <span>{currentCue.en}</span>
            <strong>{currentCue.translations[targetLang] || currentCue.translations.vi}</strong>
          </div>
          <div className="image-caption">A language lesson, found in the middle of a video.</div>
        </div>

        <div className="hero-copy">
          <h1>
            Two lines.
            <br />
            More meaning.
          </h1>
          <p className="lead">
            Keep the original line in view. Translate with multi-engine AI &amp; free providers, inspect grammar in context, and master vocabulary with spaced repetition.
          </p>
          <div className="hero-cta-row">
            <a className="primary" href="/lingora-extension.zip" download>
              Download for Chrome <span aria-hidden="true">↗</span>
            </a>
            <a className="secondary-cta" href="#workspace">
              Open Live Studio ↓
            </a>
          </div>
          <p className="quiet">
            Unzip, then load the folder at <code>chrome://extensions</code>. Supports Google GTX, SiliconFlow AI, MyMemory, LibreTranslate &amp; Microsoft Edge.
          </p>
        </div>
      </section>

      {/* Purposeful Interactive Workspace Hub (Progressive Disclosure via Focused Tabs) */}
      <section className="workspace-section" id="workspace">
        <div className="workspace-header">
          <div>
            <span className="eyebrow-badge">DEEP LEARNING WORKSPACE</span>
            <h2>Everything in its right place.</h2>
            <p className="workspace-sub">
              Switch between focused workspaces below. Click any word to inspect its morphology, pronunciation, and context in the side drawer without cluttering your reading flow.
            </p>
          </div>

          {/* Global Engine & Language Selector Bar */}
          <div className="global-engine-bar" data-ui>
            <label className="bar-control">
              <span>Translate Engine</span>
              <select value={engine} onChange={e => setEngine(e.target.value)} aria-label="Translation engine">
                {ENGINE_OPTIONS.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="bar-control">
              <span>Target Language</span>
              <select value={targetLang} onChange={e => setTargetLang(e.target.value)} aria-label="Target language">
                <option value="vi">Vietnamese (Tiếng Việt)</option>
                <option value="en">English</option>
                <option value="ja">Japanese (日本語)</option>
                <option value="ko">Korean (한국어)</option>
                <option value="fr">French (Français)</option>
              </select>
            </label>
          </div>
        </div>

        {/* Purposeful Workspace Tab Switcher */}
        <div className="workspace-tabs" role="tablist" aria-label="Learning workspaces">
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspace === "video"}
            className={`ws-tab ${activeWorkspace === "video" ? "active" : ""}`}
            onClick={() => setActiveWorkspace("video")}
          >
            <strong>1. Video &amp; Shadowing Studio</strong>
            <small>Dual subtitles, A/S/D loop &amp; blur listening</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspace === "reader"}
            className={`ws-tab ${activeWorkspace === "reader" ? "active" : ""}`}
            onClick={() => {
              setActiveWorkspace("reader");
              if (!readerResult) runReaderTranslation(false);
            }}
          >
            <strong>2. Deep Text &amp; Engine Analyzer</strong>
            <small>Multi-engine compare, CEFR &amp; grammar</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspace === "shelf"}
            className={`ws-tab ${activeWorkspace === "shelf" ? "active" : ""}`}
            onClick={() => setActiveWorkspace("shelf")}
          >
            <strong>3. Vocabulary &amp; SRS Recall ({savedNames.length})</strong>
            <small>Books, Cloze context &amp; SM-2 flashcards</small>
          </button>
        </div>

        {/* 2-Column Adaptive Workspace Layout: Focused Main Stage + Contextual Word Inspector Drawer */}
        <div className="workspace-grid" data-ui>
          {/* LEFT / MAIN STAGE */}
          <div className="workspace-main">
            {activeWorkspace === "video" && (
              <div className="extension-demo">
                <div className="demo-top">
                  <span className="brand small">
                    <img className="brand-logo" src="/assets/lingora-horizontal.svg" alt="Lingora" />
                  </span>
                  <span className="watching">
                    <i></i> YouTube Bilingual Adapter · {ENGINE_OPTIONS.find(e => e.id === engine)?.label}
                  </span>
                  <button
                    className={`toggle ${isOn ? "enabled" : ""}`}
                    onClick={() => setIsOn(!isOn)}
                    aria-label={isOn ? "Turn subtitles off" : "Turn subtitles on"}
                  >
                    <i />
                  </button>
                </div>

                <div className={`demo-video ${!isOn ? "muted" : ""}`}>
                  <div className="demo-scene">
                    <div className="demo-sun" />
                    <div className="demo-ridge" />
                    <div className="demo-person" />
                  </div>
                  <div className="demo-captions">
                    <p className="caption-original-line">
                      {currentCue.en.split(/(\s+)/).map((token, idx) => {
                        const clean = token.replace(/[^a-zA-Z'-]/g, "");
                        if (!clean) return <span key={idx}>{token}</span>;
                        const isSaved = savedNames.includes(clean.toLowerCase());
                        return (
                          <button
                            key={idx}
                            type="button"
                            className={`caption-word-btn ${isSaved ? "saved-token" : ""}`}
                            onClick={() => saveWord(clean, currentCue.en)}
                            title="Click to inspect & save word"
                          >
                            {token}
                          </button>
                        );
                      })}
                    </p>
                    {subtitleMode !== "original" && (
                      <p
                        className={`translated ${subtitleMode === "blur" ? "blurred-caption" : ""}`}
                        title={subtitleMode === "blur" ? "Hover to reveal translation" : ""}
                      >
                        {currentCue.translations[targetLang] || currentCue.translations.vi}
                      </p>
                    )}
                  </div>
                  <div className="demo-controls">
                    <span>Ⅱ</span>
                    <div>
                      <i style={{ width: `${((cueIndex + 1) / VIDEO_CUES.length) * 100}%` }} />
                    </div>
                    <span>{currentCue.time}</span>
                    <span>◖</span>
                  </div>
                </div>

                {/* Sentence Learning HUD */}
                <div className="video-hud-bar">
                  <div className="hud-group">
                    <button
                      type="button"
                      className="hud-pill"
                      onClick={() => setCueIndex(i => (i - 1 + VIDEO_CUES.length) % VIDEO_CUES.length)}
                    >
                      ⏮ Prev (A)
                    </button>
                    <button
                      type="button"
                      className="hud-pill"
                      onClick={() => speakWord(currentCue.en)}
                    >
                      ↻ Replay Audio (S)
                    </button>
                    <button
                      type="button"
                      className="hud-pill"
                      onClick={() => setCueIndex(i => (i + 1) % VIDEO_CUES.length)}
                    >
                      ⏭ Next (D)
                    </button>
                  </div>

                  <div className="hud-group">
                    <button
                      type="button"
                      className={`hud-pill ${autoPause ? "active" : ""}`}
                      onClick={() => setAutoPause(!autoPause)}
                    >
                      ⏸ Auto-Pause (Q)
                    </button>
                    <button
                      type="button"
                      className={`hud-pill ${loopCue ? "active" : ""}`}
                      onClick={() => setLoopCue(!loopCue)}
                    >
                      🔁 Loop (R)
                    </button>
                    <select
                      className="hud-select"
                      value={subtitleMode}
                      onChange={e => setSubtitleMode(e.target.value as "bilingual" | "blur" | "original")}
                      aria-label="Subtitle display mode"
                    >
                      <option value="bilingual">Mode: Bilingual</option>
                      <option value="blur">Mode: Blur Translation (Listening)</option>
                      <option value="original">Mode: Original Only</option>
                    </select>
                  </div>
                </div>

                {/* Contextual Grammar & Transcript Strip */}
                <div className="cue-grammar-card">
                  <div>
                    <span className="eyebrow-badge">SENTENCE STRUCTURE</span>
                    <p>{currentCue.grammarNote}</p>
                  </div>
                  <div className="cue-selector-pills">
                    {VIDEO_CUES.map((c, idx) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`cue-dot ${idx === cueIndex ? "active" : ""}`}
                        onClick={() => setCueIndex(idx)}
                      >
                        {c.time}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeWorkspace === "reader" && (
              <div className="reader-studio">
                <div className="reader-input-block">
                  <label htmlFor="reader-textarea" className="reader-label">
                    <span>Source Passage (Click any word below to inspect, or compare engines)</span>
                    <span className="eyebrow-badge">{engine.toUpperCase()}</span>
                  </label>
                  <textarea
                    id="reader-textarea"
                    rows={3}
                    value={readerInput}
                    onChange={e => setReaderInput(e.target.value)}
                    placeholder="Paste English sentences or paragraphs to analyze..."
                  />
                  <div className="reader-actions">
                    <button
                      type="button"
                      className="btn-solid"
                      disabled={readerLoading}
                      onClick={() => runReaderTranslation(false)}
                    >
                      {readerLoading ? "Translating…" : `Translate with ${ENGINE_OPTIONS.find(e => e.id === engine)?.badge || "Engine"}`}
                    </button>
                    <button
                      type="button"
                      className="btn-outline"
                      disabled={readerLoading}
                      onClick={() => runReaderTranslation(true)}
                    >
                      ⇄ Compare All Free &amp; AI Engines
                    </button>
                  </div>
                </div>

                {/* Interactive Tokenized Passage */}
                <div className="interactive-passage-card">
                  <span className="eyebrow-badge">INTERACTIVE SOURCE (CLICK ANY WORD)</span>
                  <p className="tokenized-line">
                    {readerInput.split(/(\s+)/).map((tok, i) => {
                      const clean = tok.replace(/[^a-zA-Z'-]/g, "");
                      if (!clean) return <span key={i}>{tok}</span>;
                      const isSaved = savedNames.includes(clean.toLowerCase());
                      return (
                        <button
                          key={i}
                          type="button"
                          className={`passage-token ${isSaved ? "saved" : ""}`}
                          onClick={() => saveWord(clean, readerInput)}
                        >
                          {tok}
                        </button>
                      );
                    })}
                  </p>
                  {readerResult && (
                    <div className="passage-translation-box">
                      <div className="passage-trans-head">
                        <span className="eyebrow-badge">
                          TRANSLATION · {readerResult.engine.toUpperCase()}
                        </span>
                        {readerResult.analysis && (
                          <span className="level-pill">
                            Level {readerResult.analysis.estimatedLevel} · {readerResult.analysis.wordCount} words
                          </span>
                        )}
                      </div>
                      <p className="passage-translated-text">{readerResult.translation}</p>
                    </div>
                  )}
                </div>

                {/* Multi-Engine Comparison Table (Shown only when requested) */}
                {readerResult?.comparisons && readerResult.comparisons.length > 0 && (
                  <div className="engine-compare-grid">
                    <h4>Multi-Engine Output Comparison</h4>
                    <div className="compare-cards">
                      {readerResult.comparisons.map(item => (
                        <div key={item.engine} className="compare-card">
                          <div className="compare-card-head">
                            <strong>{item.engine.toUpperCase()}</strong>
                            <small>{item.latencyMs} ms</small>
                          </div>
                          <p>{item.translation}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Deep Grammar & Key Vocabulary Breakdown */}
                {readerResult?.analysis && (
                  <div className="analysis-split">
                    <div className="analysis-panel">
                      <h4>Key Vocabulary &amp; Morphology</h4>
                      <div className="key-term-list">
                        {readerResult.analysis.keyTerms.map(t => (
                          <button
                            key={t.word}
                            type="button"
                            className="key-term-item"
                            onClick={() => saveWord(t.word, readerInput)}
                          >
                            <div>
                              <strong>{t.word}</strong> <small>({t.role})</small>
                              <span>{t.note}</span>
                            </div>
                            <span className="save-Action">＋ Save</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="analysis-panel">
                      <h4>Grammar &amp; Discourse Patterns</h4>
                      <ul className="grammar-list">
                        {readerResult.analysis.grammarPatterns.map((g, i) => (
                          <li key={i}>
                            <strong>{g.pattern}</strong>
                            <p>{g.explanation}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeWorkspace === "shelf" && (
              <div className="shelf-workspace">
                <div className="shelf-toolbar">
                  <div className="shelf-filters">
                    <select
                      value={selectedBook}
                      onChange={e => setSelectedBook(e.target.value)}
                      aria-label="Filter by book"
                    >
                      {books.map(b => (
                        <option key={b} value={b}>
                          {b === "all" ? "All Books" : `Book: ${b}`}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={`filter-chip ${shelfFilter === "all" ? "active" : ""}`}
                      onClick={() => setShelfFilter("all")}
                    >
                      All ({savedNames.length})
                    </button>
                    <button
                      type="button"
                      className={`filter-chip ${shelfFilter === "due" ? "active" : ""}`}
                      onClick={() => setShelfFilter("due")}
                    >
                      Due SRS
                    </button>
                    <button
                      type="button"
                      className={`filter-chip ${shelfFilter === "mastered" ? "active" : ""}`}
                      onClick={() => setShelfFilter("mastered")}
                    >
                      Mastered
                    </button>
                  </div>

                  <div className="shelf-actions">
                    <input
                      type="search"
                      placeholder="Search word or context…"
                      value={shelfSearch}
                      onChange={e => setShelfSearch(e.target.value)}
                      className="shelf-search-input"
                    />
                    <button
                      type="button"
                      className="btn-solid"
                      onClick={() => setPracticeOpen(!practiceOpen)}
                    >
                      {practiceOpen ? "← Back to Word List" : "✦ Start SRS Recall"}
                    </button>
                  </div>
                </div>

                {practiceOpen && activePracticeWord ? (
                  <div className="srs-studio-box">
                    <div className="srs-studio-head">
                      <div>
                        <span className="eyebrow-badge">SM-2 SPACED REPETITION</span>
                        <h3>Active Recall Session</h3>
                      </div>
                      <div className="srs-mode-pills">
                        <button
                          type="button"
                          className={`filter-chip ${practiceMode === "flashcard" ? "active" : ""}`}
                          onClick={() => {
                            setPracticeMode("flashcard");
                            setPracticeRevealed(false);
                          }}
                        >
                          Flashcard
                        </button>
                        <button
                          type="button"
                          className={`filter-chip ${practiceMode === "cloze" ? "active" : ""}`}
                          onClick={() => {
                            setPracticeMode("cloze");
                            setClozeFeedback("");
                          }}
                        >
                          Cloze Sentence
                        </button>
                      </div>
                    </div>

                    {practiceMode === "flashcard" ? (
                      <div className="srs-flashcard">
                        <div className="srs-word-head">
                          <h2>{activePracticeWord.word}</h2>
                          <span>{activePracticeWord.pronunciation}</span>
                          <button
                            type="button"
                            className="btn-outline"
                            onClick={() => speakWord(activePracticeWord.word)}
                          >
                            🔊 Listen
                          </button>
                        </div>
                        <blockquote className="srs-quote">“{activePracticeWord.line}”</blockquote>

                        {!practiceRevealed ? (
                          <button
                            type="button"
                            className="btn-solid"
                            onClick={() => setPracticeRevealed(true)}
                          >
                            Reveal Meaning &amp; Definition
                          </button>
                        ) : (
                          <div className="srs-revealed-area">
                            <p className="srs-meaning-vi">{activePracticeWord.meaning}</p>
                            <p className="srs-meaning-en">{activePracticeWord.definitionEn}</p>
                            <div className="srs-grade-buttons">
                              <button
                                type="button"
                                onClick={() => gradeWordSrs(activePracticeWord, "again")}
                              >
                                Again · 10m
                              </button>
                              <button
                                type="button"
                                onClick={() => gradeWordSrs(activePracticeWord, "hard")}
                              >
                                Hard · 1d
                              </button>
                              <button
                                type="button"
                                onClick={() => gradeWordSrs(activePracticeWord, "good")}
                              >
                                Good · 3d
                              </button>
                              <button
                                type="button"
                                onClick={() => gradeWordSrs(activePracticeWord, "easy")}
                              >
                                Easy · 5d
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="srs-flashcard">
                        <p className="srs-meaning-vi">Meaning hint: {activePracticeWord.meaning}</p>
                        <blockquote className="srs-quote">
                          “
                          {activePracticeWord.line.replace(
                            new RegExp(activePracticeWord.word, "gi"),
                            "_______",
                          )}
                          ”
                        </blockquote>
                        <div className="cloze-input-row">
                          <input
                            type="text"
                            placeholder="Type the missing word…"
                            value={clozeGuess}
                            onChange={e => setClozeGuess(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn-solid"
                            onClick={() => {
                              const ok =
                                clozeGuess.trim().toLowerCase() ===
                                activePracticeWord.word.toLowerCase();
                              setClozeFeedback(
                                ok
                                  ? `✓ Correct! "${activePracticeWord.word}"`
                                  : `✗ Answer: "${activePracticeWord.word}"`,
                              );
                            }}
                          >
                            Check Answer
                          </button>
                        </div>
                        {clozeFeedback && (
                          <div className="srs-revealed-area">
                            <p className="srs-meaning-vi">{clozeFeedback}</p>
                            <div className="srs-grade-buttons">
                              <button
                                type="button"
                                onClick={() => gradeWordSrs(activePracticeWord, "good")}
                              >
                                Next Card →
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="compact-word-grid">
                    {savedWordObjects.map(entry => (
                      <article
                        key={entry.word}
                        className={`compact-word-card ${
                          inspectedWord?.word === entry.word ? "selected" : ""
                        }`}
                        onClick={() => setInspectedWord(entry)}
                      >
                        <div className="cw-top">
                          <div>
                            <h3>{entry.word}</h3>
                            <small>{entry.pronunciation}</small>
                          </div>
                          <span className={`srs-stage-tag stage-${entry.srsStage}`}>
                            {entry.srsStage}
                          </span>
                        </div>
                        <p className="cw-meaning">{entry.meaning}</p>
                        <div className="cw-foot">
                          <span className="cw-book">{entry.book}</span>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              removeWord(entry.word);
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Contextual Word Inspector Drawer (Details on demand!) */}
          <aside className="inspector-drawer" aria-label="Word detail inspector">
            <div className="inspector-head">
              <span className="eyebrow-badge">CONTEXTUAL INSPECTOR</span>
              {inspectedWord && (
                <button
                  type="button"
                  className="inspector-audio-btn"
                  onClick={() => speakWord(inspectedWord.word)}
                >
                  🔊 Listen
                </button>
              )}
            </div>

            {inspectedWord ? (
              <div className="inspector-body">
                <div className="inspector-title-row">
                  <h3>{inspectedWord.word}</h3>
                  <span className="inspector-pos">{inspectedWord.partOfSpeech}</span>
                </div>
                <p className="inspector-ipa">{inspectedWord.pronunciation}</p>

                <div className="inspector-block">
                  <small>Contextual Translation ({targetLang.toUpperCase()})</small>
                  <p className="inspector-vi">{inspectedWord.meaning}</p>
                </div>

                <div className="inspector-block">
                  <small>English Definition</small>
                  <p className="inspector-en">{inspectedWord.definitionEn}</p>
                </div>

                <div className="inspector-block">
                  <small>Morphology &amp; Synonyms</small>
                  <div className="inspector-tags">
                    <span className="morph-pill">Lemma: {inspectedWord.lemma}</span>
                    {inspectedWord.synonyms.map(s => (
                      <span key={s} className="morph-pill">
                        ≈ {s}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="inspector-block">
                  <small>Captured Source Sentence</small>
                  <blockquote className="inspector-quote">“{inspectedWord.line}”</blockquote>
                </div>

                <div className="inspector-actions">
                  <button
                    type="button"
                    className="btn-solid full-width"
                    onClick={() =>
                      savedNames.includes(inspectedWord.word.toLowerCase())
                        ? removeWord(inspectedWord.word)
                        : saveWord(inspectedWord.word, inspectedWord.line)
                    }
                  >
                    {savedNames.includes(inspectedWord.word.toLowerCase())
                      ? "♥ Saved in Word Shelf (Click to Remove)"
                      : "＋ Save to Word Shelf"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="inspector-empty">
                Click any word in the video caption, reading passage, or word shelf to view its deep analysis here.
              </p>
            )}
          </aside>
        </div>
      </section>

      {/* Method Overview */}
      <section className="method" id="method">
        <div className="section-aside">
          <p>
            Three small habits
            <br />
            make a lesson.
          </p>
        </div>
        <div className="method-content">
          <h2>Stay with the sentence.</h2>
          <p className="section-intro">
            Lingora adds just enough support to follow a video or article in the language you are learning—without overwhelming the screen.
          </p>
          <ol className="steps">
            <li>
              <div>
                <b>Keep both lines with resilient multi-engine translation</b>
                <p>
                  Switch seamlessly between Google Translate, SiliconFlow AI, MyMemory, LibreTranslate, and Microsoft Edge with automatic fallback.
                </p>
              </div>
            </li>
            <li>
              <div>
                <b>Inspect details only when you need them</b>
                <p>
                  Compact cards show the immediate meaning; click for deep morphology, POS definitions, and grammar breakdowns in a dedicated inspector.
                </p>
              </div>
            </li>
            <li>
              <div>
                <b>Retain vocabulary with contextual SM-2 recall</b>
                <p>
                  Practice saved words using the exact sentence where you met them via Flashcards, Cloze fill-in-the-blank, and Audio Dictation.
                </p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      {/* Classic Word Shelf Section */}
      <section className="shelf" id="shelf">
        <div className="shelf-heading">
          <div>
            <h2>
              Words worth
              <br />
              keeping.
            </h2>
          </div>
          <p className="shelf-note">
            Click any word below to inspect its full morphology in the studio or toggle its saved state in your browser shelf.
          </p>
        </div>
        <div className="word-list">
          {words.map(entry => {
            const isSaved = savedNames.includes(entry.word.toLowerCase());
            return (
              <article className="word-row" key={entry.word}>
                <div className="word-main">
                  <h3>{entry.word}</h3>
                  <span>{entry.pronunciation}</span>
                </div>
                <p>{entry.meaning}</p>
                <blockquote>“{entry.line}”</blockquote>
                <button
                  onClick={() =>
                    isSaved ? removeWord(entry.word) : saveWord(entry.word, entry.line)
                  }
                  aria-label={`${isSaved ? "Remove" : "Save"} ${entry.word}`}
                >
                  {isSaved ? "Saved" : "＋ Save"}
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="last-call">
        <p>
          A sentence worth
          <br />
          keeping.
        </p>
        <a href="/lingora-extension.zip" download>
          Download the extension <span aria-hidden="true">↗</span>
        </a>
      </section>

      <footer>
        <a className="brand" href="#top" aria-label="Lingora home">
          <img className="brand-logo" src="/assets/lingora-horizontal.svg" alt="Lingora" />
        </a>
        <p>Learn languages through the things you already love.</p>
        <span>Made for the curious.</span>
      </footer>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </main>
  );
}
