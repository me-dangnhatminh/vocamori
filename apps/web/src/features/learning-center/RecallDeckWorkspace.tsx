"use client";

import {
  DEFAULT_RECALL_SETTINGS, isWordDue, maskWordInContext, parseRecallSettings,
  recallQueue, resolveSpeechLocale, SUPPORTED_LANGUAGES, wordCounts,
  type RecallSettings, type SavedSentence, type SavedWord,
} from "@lingora/shared";
import {
  ArrowLeft, BarChart3, BookOpen, Check, ChevronLeft, ChevronRight,
  Clock3, Folder, Info, Menu, PanelRightClose, PanelRightOpen, Play, Plus,
  Search, Settings2, Trash2, Volume2, X, Pencil,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLearningCenter } from "./LearningCenterContext";
import { SavedSentencesLibrary } from "./SavedSentencesLibrary";
import { loadSavedSentences } from "./load-sentences";
import { loadSavedWords } from "./load-words";
import "./recall-deck.css";

type Deck = { name: string; wordCount: number };
type View = "library" | "detail" | "study";
type Tab = "overview" | "setup" | "activity" | "details";
type Grade = "again" | "hard" | "good" | "easy";
type Session = { deck: string; ids: string[]; index: number; settings: RecallSettings; correct: number };
type PendingReview = { wordId: string; grade: Grade; id: string };

const gradeLabels: Record<Grade, string> = { again: "Again", hard: "Hard", good: "Good", easy: "Easy" };
const gradeHints: Record<Grade, string> = { again: "soon", hard: "later", good: "next", easy: "longer" };
const languageName = (code?: string) => SUPPORTED_LANGUAGES.find(language => language.code === code)?.label || code || "Source";

function formatDate(timestamp?: number) {
  return timestamp ? new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(timestamp) : "—";
}

function status(word: SavedWord) {
  if (!word.srs || word.srs.stage === "new") return "New";
  if (word.srs.stage === "learning") return "Learning";
  if (isWordDue(word)) return "Due";
  return word.srs.stage === "mastered" ? "Mastered" : "Review";
}

function sameWord(a: string, b: string) {
  return a.trim().normalize("NFC").toLocaleLowerCase() === b.trim().normalize("NFC").toLocaleLowerCase();
}

function Choice<T extends string | number>({ name, value, selected, title, note, onSelect }: {
  name: string; value: T; selected: boolean; title: string; note: string; onSelect: (value: T) => void;
}) {
  return <label className={`rd-choice${selected ? " selected" : ""}`}>
    <input type="radio" name={name} value={value} checked={selected} onChange={() => onSelect(value)} />
    <span><strong>{title}</strong><small>{note}</small></span>
  </label>;
}

export function RecallDeckWorkspace() {
  const router = useRouter();
  const { user, ready, getAccessToken, signOut, preferences } = useLearningCenter();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [words, setWords] = useState<SavedWord[]>([]);
  const [sentences, setSentences] = useState<SavedSentence[]>([]);
  const [libraryTab, setLibraryTab] = useState<"decks" | "sentences">("decks");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("library");
  const [deckName, setDeckName] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [sideOpen, setSideOpen] = useState(true);
  const [sideWidth, setSideWidth] = useState(36);
  const [deckSearch, setDeckSearch] = useState("");
  const [deckSort, setDeckSort] = useState("name");
  const [deckPage, setDeckPage] = useState(1);
  const [wordSearch, setWordSearch] = useState("");
  const [wordFilter, setWordFilter] = useState("all");
  const [wordSort, setWordSort] = useState("saved");
  const [wordPage, setWordPage] = useState(1);
  const [settingsByDeck, setSettingsByDeck] = useState<Record<string, RecallSettings>>({});
  const [session, setSession] = useState<Session | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [checked, setChecked] = useState(false);
  const [answer, setAnswer] = useState("");
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [meaningLoading, setMeaningLoading] = useState("");
  const [meaningError, setMeaningError] = useState("");
  const [quiz, setQuiz] = useState<{ wordId: string; correct: string; choices: string[] } | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizRetry, setQuizRetry] = useState(0);
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const [modal, setModal] = useState<"deck" | "word" | "edit-word" | "rename" | null>(null);
  const [editingWord, setEditingWord] = useState<SavedWord | null>(null);
  const [formName, setFormName] = useState("");
  const [formContext, setFormContext] = useState("");
  const [formTranslation, setFormTranslation] = useState("");
  const [formSourceLanguage, setFormSourceLanguage] = useState("en");
  const [formTargetLanguage, setFormTargetLanguage] = useState("vi");
  const [requestedDeckApplied, setRequestedDeckApplied] = useState(false);
  const mobileMenu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !mobileMenu.current?.contains(event.target) && mobileMenu.current) mobileMenu.current.open = false; };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && mobileMenu.current?.open) { mobileMenu.current.open = false; mobileMenu.current.querySelector("summary")?.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, []);

  useEffect(() => { if (!modal) { setFormSourceLanguage(preferences.sourceLanguage); setFormTargetLanguage(preferences.targetLanguage); } }, [modal, preferences.sourceLanguage, preferences.targetLanguage]);

  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "sentences") setLibraryTab("sentences");
  }, []);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("lingora-recall-settings-v1") || "{}");
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        setSettingsByDeck(Object.fromEntries(Object.entries(raw).map(([name, value]) => [name, parseRecallSettings(value)])));
      }
    } catch { /* Invalid local preferences use defaults. */ }
  }, []);

  const loadData = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) throw new Error("Sign in again to load your vocabulary.");
    const headers = { Authorization: `Bearer ${token}` };
    const deckResponse = await fetch("/api/decks", { headers });
    const deckResult = await deckResponse.json() as { decks?: Deck[]; error?: string };
    if (!deckResponse.ok) throw new Error(deckResult.error || "Unable to load decks.");
    const sentences = await loadSavedSentences(headers);
    const allWords = await loadSavedWords(headers);
    setDecks(Array.isArray(deckResult.decks) ? deckResult.decks : []);
    setWords(allWords);
    setSentences(sentences);
  }, [getAccessToken]);

  useEffect(() => {
    if (!ready || !user) return;
    let active = true;
    void loadData().catch(failure => { if (active) setError(failure instanceof Error ? failure.message : "Unable to load vocabulary."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadData, ready, user]);

  useEffect(() => {
    if (loading || !decks.length || requestedDeckApplied) return;
    const requested = new URLSearchParams(window.location.search).get("deck");
    if (requested && decks.some(deck => deck.name === requested)) {
      setDeckName(requested);
      setView("detail");
    }
    setRequestedDeckApplied(true);
  }, [loading, decks, requestedDeckApplied]);

  const selectedDeck = decks.find(deck => deck.name === deckName) || null;
  const selectedWords = useMemo(() => words.filter(word => word.deck === deckName), [words, deckName]);
  const allCounts = wordCounts(words);
  const deckCounts = wordCounts(selectedWords);
  const settings = settingsByDeck[deckName] || DEFAULT_RECALL_SETTINGS;
  const preview = useMemo(() => recallQueue(selectedWords, settings), [selectedWords, settings]);
  const current = session?.ids[session.index] ? words.find(word => word.id === session.ids[session.index]) || null : null;
  const meaning = current ? meanings[current.id || ""] || current.translation || "" : "";
  const sessionDone = Boolean(session && session.index >= session.ids.length);

  function selectDeck(name: string, nextTab: Tab = "overview") {
    if (pendingReview) return;
    setDeckName(name);
    setTab(nextTab);
    setWordSearch(""); setWordFilter("all"); setWordPage(1);
    setView("detail"); setSession(null); setError(""); setSideOpen(true);
    window.scrollTo(0, 0);
  }

  function goLibrary() {
    if (pendingReview) return;
    setView("library"); setLibraryTab("decks"); setSession(null); setTab("overview"); setError("");
    window.scrollTo(0, 0);
  }

  function updateSettings(patch: Partial<RecallSettings>) {
    if (!deckName) return;
    setSettingsByDeck(previous => {
      const next = { ...previous, [deckName]: { ...(previous[deckName] || DEFAULT_RECALL_SETTINGS), ...patch } };
      try { localStorage.setItem("lingora-recall-settings-v1", JSON.stringify(next)); } catch { /* Session still works. */ }
      return next;
    });
  }

  function startStudy(name = deckName, quick = false) {
    const selected = words.filter(word => word.deck === name);
    const choice = quick ? DEFAULT_RECALL_SETTINGS : settingsByDeck[name] || DEFAULT_RECALL_SETTINGS;
    const queue = recallQueue(selected, choice);
    if (!queue.length) {
      if (view === "library") selectDeck(name, "setup");
      setError("Không có từ phù hợp. Hãy đổi phạm vi hoặc chế độ trong Study Setup.");
      return;
    }
    setDeckName(name); setError(""); setTab("overview");
    setSession({ deck: name, ids: queue.map(word => word.id!), index: 0, settings: { ...choice }, correct: 0 });
    setRevealed(false); setChecked(false); setAnswer(""); setMeaningError(""); setPendingReview(null); setQuiz(null);
    setView("study"); window.scrollTo(0, 0);
  }

  async function loadMeaning(word: SavedWord) {
    if (!word.id || meanings[word.id] || word.translation || meaningLoading === word.id) return;
    setMeaningLoading(word.id); setMeaningError("");
    try {
      const token = preferences.translationEngine === "siliconflow" ? await getAccessToken().catch(() => null) : null;
      const response = await fetch("/api/translate", {
        method: "POST", headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ text: word.word, context: word.context, sourceLanguage: word.sourceLanguage || preferences.sourceLanguage, targetLanguage: word.targetLanguage || preferences.targetLanguage, engine: preferences.translationEngine }),
      });
      const result = await response.json() as { translation?: string };
      if (!response.ok || !result.translation) throw new Error("Không tải được nghĩa của từ.");
      setMeanings(previous => ({ ...previous, [word.id!]: result.translation! }));
    } catch (failure) {
      setMeaningError(failure instanceof Error ? failure.message : "Không tải được nghĩa của từ.");
    } finally { setMeaningLoading(""); }
  }

  useEffect(() => {
    if (view === "study" && session?.settings.mode === "flashcard" && session.settings.direction === "vien" && current && !meaning && !meaningError) {
      void loadMeaning(current);
    }
    // The current word changes only when the session advances.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, session?.index, current?.id, meaning, meaningError]);

  useEffect(() => {
    if (view !== "study" || session?.settings.mode !== "quiz" || !current?.id) return;
    let active = true;
    setQuiz(null); setQuizLoading(true); setMeaningError("");
    const alternatives = words.filter(word => word.id && word.id !== current.id &&
      (word.targetLanguage || "vi") === (current.targetLanguage || "vi") && word.word !== current.word).slice(0, 3);
    void (async () => {
      const token = preferences.translationEngine === "siliconflow" ? await getAccessToken().catch(() => null) : null;
      const answers = await Promise.all([current, ...alternatives].map(async word => {
        const cached = meanings[word.id || ""] || word.translation;
        if (cached) return cached;
        const response = await fetch("/api/translate", {
          method: "POST", headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ text: word.word, context: word.context, sourceLanguage: word.sourceLanguage || "en",
            targetLanguage: word.targetLanguage || preferences.targetLanguage, engine: preferences.translationEngine }),
        });
        const result = await response.json() as { translation?: string };
        if (!response.ok || !result.translation) throw new Error("Không tải được nghĩa cho Quick Quiz.");
        if (active && word.id) setMeanings(previous => ({ ...previous, [word.id!]: result.translation! }));
        return result.translation;
      }));
      const choices = [...new Set(answers)];
      if (choices.length < 2) throw new Error("Quick Quiz cần ít nhất hai nghĩa khác nhau trong Deck.");
      const shift = [...current.id!].reduce((sum, character) => sum + character.charCodeAt(0), 0) % choices.length;
      if (active) setQuiz({ wordId: current.id!, correct: answers[0], choices: [...choices.slice(shift), ...choices.slice(0, shift)] });
    })().catch(failure => { if (active) setMeaningError(failure instanceof Error ? failure.message : "Quick Quiz chưa sẵn sàng."); })
      .finally(() => { if (active) setQuizLoading(false); });
    return () => { active = false; };
    // Rebuild options only when the question changes or the learner retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, current?.id, session?.settings.mode, quizRetry]);

  function reveal() {
    if (!current) return;
    setRevealed(true);
    if (!meaning) void loadMeaning(current);
  }

  function speak(text: string, language = "en") {
    if (!("speechSynthesis" in window)) { setError("Trình duyệt không hỗ trợ phát âm."); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = resolveSpeechLocale(language, preferences.pronunciationAccent); utterance.rate = 0.88;
    window.speechSynthesis.speak(utterance);
  }

  async function grade(gradeValue: Grade) {
    if (!current?.id || !session || busy) return;
    if (pendingReview && (pendingReview.wordId !== current.id || pendingReview.grade !== gradeValue)) return;
    const attempt = pendingReview || { wordId: current.id, grade: gradeValue, id: crypto.randomUUID() };
    setPendingReview(attempt); setBusy(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to save this review.");
      const response = await fetch("/api/reviews", {
        method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ wordId: attempt.wordId, grade: attempt.grade, clientMutationId: attempt.id }),
      });
      const result = await response.json() as { review?: {
        stage: "new" | "learning" | "review" | "mastered"; intervalDays: number; easeFactor: number;
        reps: number; lapses: number; dueAt: string; lastReviewedAt: string;
      }; error?: string };
      if (!response.ok || !result.review) throw new Error(result.error || "Review unavailable.");
      const review = result.review;
      setWords(items => items.map(item => item.id === current.id ? { ...item, srs: {
        stage: review.stage, intervalDays: review.intervalDays, easeFactor: review.easeFactor,
        reps: review.reps, lapses: review.lapses, dueAt: new Date(review.dueAt).getTime(),
        lastReviewedAt: new Date(review.lastReviewedAt).getTime(),
      } } : item));
      setSession(previous => previous ? { ...previous, index: previous.index + 1,
        correct: previous.correct + (gradeValue === "good" || gradeValue === "easy" ? 1 : 0) } : null);
      setRevealed(false); setChecked(false); setAnswer(""); setMeaningError(""); setPendingReview(null); setQuiz(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Review unavailable.");
    } finally { setBusy(false); }
  }

  async function submitModal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to save your changes.");
      const response = await fetch(modal === "edit-word" ? `/api/words/${encodeURIComponent(editingWord?.id || "")}` : modal === "word" ? "/api/words" : "/api/decks", {
        method: modal === "rename" || modal === "edit-word" ? "PATCH" : "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(modal === "deck" ? { name: formName.trim() } : modal === "rename"
          ? { oldName: deckName, newName: formName.trim() } : modal === "edit-word" ? {
          context: formContext.trim(), translation: formTranslation.trim(), sourceLanguage: formSourceLanguage, targetLanguage: formTargetLanguage,
        } : {
          word: formName.trim(), context: formContext.trim(), translation: formTranslation.trim(), url: "", savedAt: Date.now(), deck: deckName,
          sourceLanguage: formSourceLanguage, targetLanguage: formTargetLanguage, partOfSpeech: "unknown",
        }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to save.");
      await loadData();
      if (modal === "deck") { setDeckName(formName.trim()); setView("detail"); setTab("overview"); }
      if (modal === "rename") {
        setDeckName(formName.trim());
        setSettingsByDeck(previous => {
          const next = { ...previous, [formName.trim()]: previous[deckName] || DEFAULT_RECALL_SETTINGS };
          delete next[deckName];
          localStorage.setItem("lingora-recall-settings-v1", JSON.stringify(next));
          return next;
        });
      }
      setModal(null); setFormName(""); setFormContext(""); setFormTranslation(""); setEditingWord(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save."); }
    finally { setBusy(false); }
  }

  async function deleteWord(word: SavedWord) {
    if (!word.id || busy || !window.confirm(`Xóa “${word.word}” khỏi kho từ?`)) return;
    setBusy(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to delete this word.");
      const response = await fetch(`/api/words/${encodeURIComponent(word.id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error("Không thể xóa từ.");
      await loadData();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể xóa từ."); }
    finally { setBusy(false); }
  }

  async function deleteSentence(sentence: SavedSentence) {
    if (busy || !window.confirm("Xóa câu đã lưu này?")) return;
    setBusy(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to delete this sentence.");
      const response = await fetch(`/api/sentences/${encodeURIComponent(sentence.id)}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error("Không thể xóa câu.");
      setSentences(items => items.filter(item => item.id !== sentence.id));
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể xóa câu."); }
    finally { setBusy(false); }
  }

  async function deleteDeck() {
    if (busy || deckName === "My words" || !window.confirm(`Xóa Deck “${deckName}”? Từ sẽ chuyển về My words.`)) return;
    setBusy(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to delete this Deck.");
      const response = await fetch("/api/decks", { method: "DELETE", headers: {
        "content-type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: deckName }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Không thể xóa Deck.");
      await loadData(); goLibrary();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể xóa Deck."); }
    finally { setBusy(false); }
  }

  async function moveWord(word: SavedWord, targetDeck: string) {
    if (!word.id || busy || targetDeck === word.deck) return;
    setBusy(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to move this word.");
      const response = await fetch(`/api/words/${encodeURIComponent(word.id)}`, { method: "PATCH",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ deck: targetDeck }) });
      if (!response.ok) throw new Error("Không thể chuyển từ sang Deck khác.");
      await loadData();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể chuyển từ."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (view !== "study" || !session || modal || ["INPUT", "TEXTAREA", "SELECT"].includes((document.activeElement as HTMLElement)?.tagName)) return;
      if (event.code === "Space" && session.settings.mode === "flashcard" && !revealed) { event.preventDefault(); reveal(); }
      if (/^[1-4]$/.test(event.key) && (revealed && Boolean(meaning) || checked) && !busy) {
        event.preventDefault(); void grade((["again", "hard", "good", "easy"] as Grade[])[Number(event.key) - 1]);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, session, modal, revealed, checked, meaning, busy, pendingReview]);

  useEffect(() => {
    if (!modal) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) setModal(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [modal, busy]);

  const filteredDecks = decks.filter(deck => deck.name.toLocaleLowerCase().includes(deckSearch.toLocaleLowerCase()))
    .sort((a, b) => deckSort === "words" ? b.wordCount - a.wordCount : deckSort === "due"
      ? words.filter(word => word.deck === b.name && isWordDue(word)).length - words.filter(word => word.deck === a.name && isWordDue(word)).length
      : a.name.localeCompare(b.name));
  const deckPages = Math.max(1, Math.ceil(filteredDecks.length / 5));
  const shownDecks = filteredDecks.slice((Math.min(deckPage, deckPages) - 1) * 5, Math.min(deckPage, deckPages) * 5);
  const filteredWords = selectedWords.filter(word => {
    const match = `${word.word} ${word.translation || ""} ${word.context} ${word.partOfSpeech || ""}`.toLocaleLowerCase().includes(wordSearch.toLocaleLowerCase());
    return match && (wordFilter === "all" || (wordFilter === "due" ? isWordDue(word) : status(word).toLocaleLowerCase() === wordFilter));
  }).sort((a, b) => wordSort === "alpha" ? a.word.localeCompare(b.word) : wordSort === "due"
    ? Number(isWordDue(b)) - Number(isWordDue(a)) || (a.srs?.dueAt || Infinity) - (b.srs?.dueAt || Infinity)
    : b.savedAt - a.savedAt);
  const wordPages = Math.max(1, Math.ceil(filteredWords.length / 6));
  const shownWords = filteredWords.slice((Math.min(wordPage, wordPages) - 1) * 6, Math.min(wordPage, wordPages) * 6);
  const reviewedWords = selectedWords.filter(word => word.srs?.lastReviewedAt).sort((a, b) => (b.srs?.lastReviewedAt || 0) - (a.srs?.lastReviewedAt || 0));
  const canGrade = current && (session?.settings.mode === "flashcard" ? revealed && Boolean(meaning) : checked);
  const activeQuiz = quiz?.wordId === current?.id ? quiz : null;

  if (!ready || !user) return null;
  return <main className="recall-page">
    <header className="rd-header">
      <div className="rd-header-left">
        <button className="rd-icon-button" type="button" onClick={() => view === "study" ? setView("detail") : view === "detail" ? goLibrary() : router.push("/learning")}
          disabled={Boolean(pendingReview)} aria-label="Quay lại"><ArrowLeft size={19} /></button>
        <Link className="rd-brand" href="/home" aria-label="Lingora home"><img className="rd-brand-logo" src="/assets/lingora-logo-horizontal.svg" alt="Lingora" /></Link>
        <span className="rd-header-divider" />
        <nav className="rd-crumbs" aria-label="Breadcrumb">
          {view === "library" ? <strong>My Decks</strong> : <><button type="button" onClick={goLibrary}>My Decks</button><span>/</span>
            {view === "study" ? <><button type="button" onClick={() => { if (!pendingReview) setView("detail"); }}>{session?.deck}</button><span>/</span><strong>Learn</strong></> : <strong>{deckName}</strong>}</>}
        </nav>
      </div>
      <div className="rd-header-right">
        <Link href="/home" className="rd-header-link">Home</Link>
        <Link href="/learning" className="rd-header-link">Learning</Link>
        <Link href="/learning/youtube" className="rd-header-link">YouTube</Link>
        <Link href="/learning/vocab" className="rd-header-link">Review</Link>
        <button type="button" className="rd-header-link" onClick={() => void signOut().then(() => router.replace("/"))}>Sign out</button>
        <details className="rd-mobile-menu" ref={mobileMenu}><summary className="rd-icon-button" aria-label="Mở menu"><Menu size={19} /></summary><div><Link href="/home">Home</Link><Link href="/learning">Learning</Link><Link href="/learning/youtube">YouTube</Link><Link href="/learning/vocab">Review</Link><span>{user?.email}</span><button type="button" onClick={() => void signOut().then(() => router.replace("/"))}>Sign out</button></div></details>
        <button className="rd-icon-button" type="button" disabled={view === "study"} onClick={() => setSideOpen(value => !value)}
          aria-label={sideOpen ? "Ẩn sidebar" : "Hiện sidebar"} aria-pressed={sideOpen}>
          {sideOpen ? <PanelRightClose size={19} /> : <PanelRightOpen size={19} />}
        </button>
      </div>
    </header>
    <div className="rd-workspace">
      <div className="rd-main"><div className="rd-main-inner">
        {error && <div className="rd-alert" role="alert">{error}</div>}
        {view === "library" && !loading && <nav className="rd-library-tabs" aria-label="Learning library">
          <button type="button" aria-current={libraryTab === "decks" ? "page" : undefined} onClick={() => {
            setLibraryTab("decks"); window.history.replaceState(null, "", "/learning/vocab");
          }}>Decks</button>
          <button type="button" aria-current={libraryTab === "sentences" ? "page" : undefined} onClick={() => {
            setLibraryTab("sentences"); window.history.replaceState(null, "", "/learning/vocab?tab=sentences");
          }}>Saved Sentences <span>{sentences.length}</span></button>
        </nav>}
        {loading ? <div className="rd-empty">Đang tải Deck, từ vựng và câu…</div> : view === "library" ? libraryTab === "sentences" ?
          <SavedSentencesLibrary sentences={sentences} busy={busy} onDelete={deleteSentence} /> : <>
          <div className="rd-eyebrow">01 / DECK LIBRARY</div>
          <div className="rd-title-row"><div><h1>My Decks</h1><p>Quản lý Deck và học ngay. Mở một Deck để xem danh sách từ và cấu hình riêng.</p></div>
            <button type="button" className="rd-button primary" onClick={() => { setFormName(""); setModal("deck"); }}><Plus size={16} /> Create Deck</button></div>
          <div className="rd-metrics">
            <div><span>Decks</span><strong>{decks.length}</strong><small>Bộ từ vựng</small></div>
            <div><span>Vocab</span><strong>{allCounts.total}</strong><small>Từ trong tài khoản</small></div>
            <div><span>Due today</span><strong>{allCounts.due + allCounts.learning}</strong><small>Đến hạn ôn</small></div>
          </div>
          <section className="rd-panel" aria-label="All Decks">
            <div className="rd-panel-head"><div><h2>All Decks</h2><small>Chọn tên Deck để xem chi tiết.</small></div>
              <div className="rd-filters"><label className="rd-search"><Search size={16} /><input aria-label="Tìm Deck" placeholder="Tìm Deck…" value={deckSearch} onChange={event => { setDeckSearch(event.target.value); setDeckPage(1); }} /></label>
                <select aria-label="Sắp xếp Deck" value={deckSort} onChange={event => { setDeckSort(event.target.value); setDeckPage(1); }}><option value="name">Tên A–Z</option><option value="due">Nhiều Due nhất</option><option value="words">Nhiều Vocab nhất</option></select></div></div>
            <div className="rd-deck-head"><span>Deck</span><span>New</span><span>Learn</span><span>Due</span><span>Actions</span></div>
            {shownDecks.length ? shownDecks.map(deck => {
              const counts = wordCounts(words.filter(word => word.deck === deck.name));
              return <div className="rd-deck-row" key={deck.name}>
                <div className="rd-deck-name"><button type="button" onClick={() => selectDeck(deck.name)}>{deck.name}</button><small>{deck.wordCount} Vocab</small></div>
                <div data-label="New">{counts.new}</div><div data-label="Learning">{counts.learning}</div><div data-label="Due">{counts.due}</div>
                <div className="rd-row-actions"><button type="button" className="rd-button primary small" onClick={() => startStudy(deck.name, true)}><Play size={15} /> Quick Learn</button>
                  <button type="button" className="rd-button small" onClick={() => selectDeck(deck.name, "setup")}><Settings2 size={15} /> Setup</button></div>
              </div>;
            }) : <div className="rd-empty">{decks.length ? "Không tìm thấy Deck phù hợp." : "Chưa có Deck. Tạo Deck đầu tiên để bắt đầu."}</div>}
            <div className="rd-pager"><span>{filteredDecks.length} Deck</span><div><button type="button" disabled={deckPage <= 1} onClick={() => setDeckPage(page => page - 1)} aria-label="Trang trước"><ChevronLeft size={17} /></button><span>{Math.min(deckPage, deckPages)} / {deckPages}</span><button type="button" disabled={deckPage >= deckPages} onClick={() => setDeckPage(page => page + 1)} aria-label="Trang sau"><ChevronRight size={17} /></button></div></div>
          </section>
          <div className="rd-callout"><Info size={19} /><div><strong>Luồng học</strong><p>Quick Learn ưu tiên từ đến hạn. Setup cho phép chọn thứ tự, phạm vi, chế độ và độ dài phiên.</p></div></div>
        </> : view === "detail" ? <>
          <div className="rd-eyebrow">02 / DECK DETAIL</div>
          <div className="rd-title-row"><div><h1>Deck overview</h1><p>Tập trung vào từ trong Deck và phiên ôn tiếp theo.</p></div>
            <button type="button" className="rd-button" onClick={goLibrary}><ArrowLeft size={16} /> My Decks</button></div>
          <section className="rd-hero"><div className="rd-hero-top"><div className="rd-folder"><Folder size={22} /></div><div><span className="rd-micro">ACTIVE DECK</span><h2>{deckName}</h2></div></div>
            <div className="rd-chips"><span>{deckCounts.total} Vocab</span><span>Spaced Repetition</span><span>{deckCounts.total ? Math.round(selectedWords.filter(word => (word.srs?.reps || 0) > 0).length / deckCounts.total * 100) : 0}% đã ôn ít nhất một lần</span></div>
            <div className="rd-queue"><div><span>New</span><strong>{deckCounts.new}</strong><small>Chưa học</small></div><div><span>Learning</span><strong>{deckCounts.learning}</strong><small>Đang học · đến hạn</small></div><div><span>Due</span><strong>{deckCounts.due}</strong><small>Cần ôn hôm nay</small></div></div>
            <div className="rd-hero-actions"><div><button type="button" className="rd-button primary" onClick={() => startStudy(deckName, true)}><Play size={16} /> Quick Learn</button>
              <button type="button" className="rd-button" onClick={() => { setTab("setup"); setSideOpen(true); }}><Settings2 size={16} /> Study Setup</button>
              {deckName !== "My words" && <><button type="button" className="rd-button" onClick={() => { setFormName(deckName); setModal("rename"); }}>Rename Deck</button>
                <button type="button" className="rd-button" disabled={busy} onClick={() => void deleteDeck()}><Trash2 size={16} /> Delete Deck</button></>}</div><small>Quick Learn · Due + New / 10 Vocab</small></div>
          </section>
          <div className="rd-callout"><Info size={19} /><div><strong>Học nhanh hoặc tùy chỉnh phiên học</strong><p>Study Setup cho phép Flashcard, Active Recall từ câu đã lưu hoặc Dictation bằng giọng đọc trình duyệt.</p></div></div>
          <section className="rd-panel" aria-label="Vocab in this Deck">
            <div className="rd-panel-head"><div><h2>Vocab in this Deck</h2><small>Tìm kiếm, lọc và nghe từ.</small></div><button type="button" className="rd-button small" onClick={() => { setFormName(""); setFormContext(""); setFormTranslation(""); setModal("word"); }}><Plus size={16} /> Add Vocab</button>
              <div className="rd-filters full"><label className="rd-search"><Search size={16} /><input aria-label="Tìm Vocab" placeholder="Tìm Vocab…" value={wordSearch} onChange={event => { setWordSearch(event.target.value); setWordPage(1); }} /></label>
                <select aria-label="Lọc trạng thái" value={wordFilter} onChange={event => { setWordFilter(event.target.value); setWordPage(1); }}><option value="all">All status</option><option value="new">New</option><option value="learning">Learning</option><option value="due">Due now</option><option value="review">Review</option><option value="mastered">Mastered</option></select>
                <select aria-label="Sắp xếp Vocab" value={wordSort} onChange={event => { setWordSort(event.target.value); setWordPage(1); }}><option value="saved">Mới lưu</option><option value="alpha">A–Z</option><option value="due">Due first</option></select></div></div>
            <div className="rd-word-head"><span>Vocab / Context</span><span>Status</span><span>Next review</span><span>Actions</span></div>
            {shownWords.length ? shownWords.map(word => <div className="rd-word-row" key={word.id || `${word.word}-${word.savedAt}`}>
              <div className="rd-word-name"><strong>{word.word}</strong><small>{word.translation || word.context || "Chưa có câu ví dụ"}</small></div>
              <div data-label="Status"><span className={`rd-status ${status(word).toLowerCase()}`}>{status(word)}</span></div>
              <div data-label="Next review">{!word.srs || word.srs.stage === "new" ? "Chưa học" : isWordDue(word) ? "Đến hạn" : formatDate(word.srs.dueAt)}</div>
              <div className="rd-word-actions"><select aria-label={`Chuyển ${word.word} sang Deck`} value={word.deck} disabled={busy} onChange={event => void moveWord(word, event.target.value)}>
                {decks.map(deck => <option key={deck.name} value={deck.name}>{deck.name}</option>)}</select>
                <button type="button" aria-label={`Sửa ${word.word}`} onClick={() => { setEditingWord(word); setFormName(word.word); setFormContext(word.context || ""); setFormTranslation(word.translation || ""); setFormSourceLanguage(word.sourceLanguage || "en"); setFormTargetLanguage(word.targetLanguage || "vi"); setModal("edit-word"); }}><Pencil size={17} /></button>
                <button type="button" aria-label={`Phát âm ${word.word}`} onClick={() => speak(word.word, word.sourceLanguage)}><Volume2 size={17} /></button><button type="button" aria-label={`Xóa ${word.word}`} onClick={() => void deleteWord(word)} disabled={busy}><Trash2 size={17} /></button></div>
            </div>) : <div className="rd-empty">{selectedWords.length ? "Không có từ phù hợp với bộ lọc." : "Deck này chưa có từ. Chọn Add Vocab để bắt đầu."}</div>}
            <div className="rd-pager"><span>{filteredWords.length} Vocab</span><div><button type="button" disabled={wordPage <= 1} onClick={() => setWordPage(page => page - 1)} aria-label="Trang trước"><ChevronLeft size={17} /></button><span>{Math.min(wordPage, wordPages)} / {wordPages}</span><button type="button" disabled={wordPage >= wordPages} onClick={() => setWordPage(page => page + 1)} aria-label="Trang sau"><ChevronRight size={17} /></button></div></div>
          </section>
        </> : sessionDone ? <div className="rd-study-layout"><div className="rd-eyebrow">SESSION / COMPLETED</div><section className="rd-complete rd-panel"><div className="rd-complete-icon"><Check size={36} /></div><h1>Session complete</h1><p>Bạn đã hoàn thành {session?.ids.length} Vocab trong Deck <strong>{session?.deck}</strong>.</p><div className="rd-done-stats"><div><strong>{session?.ids.length}</strong><span>Vocab reviewed</span></div><div><strong>{session?.correct}</strong><span>Good / Easy</span></div></div><div className="rd-study-actions"><button type="button" className="rd-button" onClick={() => setView("detail")}><ArrowLeft size={16} /> Back to Deck</button><button type="button" className="rd-button primary" onClick={() => startStudy(session?.deck, true)}><Play size={16} /> Quick Learn again</button></div></section></div> : current && session ? <div className="rd-study-layout">
          <div className="rd-eyebrow">FOCUS MODE / {session.deck}</div>
          <div className="rd-study-top"><div><strong>{session.settings.mode === "flashcard" ? "Flashcard" : session.settings.mode === "recall" ? "Active Recall" : session.settings.mode === "quiz" ? "Quick Quiz" : "Dictation"}</strong><small>Vocab {session.index + 1} / {session.ids.length}</small></div><button type="button" className="rd-button small" onClick={() => setView("detail")} disabled={Boolean(pendingReview)}><X size={15} /> End session</button></div>
          <div className="rd-progress" role="progressbar" aria-label="Session progress" aria-valuenow={session.index} aria-valuemin={0} aria-valuemax={session.ids.length}><span style={{ width: `${session.index / session.ids.length * 100}%` }} /></div>
          <div className="rd-study-card"><div className="rd-study-cap"><span>{session.deck}</span><span className={`rd-status ${status(current).toLowerCase()}`}>{status(current)}</span></div>
            {session.settings.mode === "flashcard" ? <div className="rd-study-center">
              <span className="rd-micro">{revealed ? "ANSWER / BACK" : "QUESTION / FRONT"}</span>
              {session.settings.direction === "vien" && !meaning ? <div className="rd-meaning-loading">{meaningLoading ? "Đang tải nghĩa…" : meaningError || "Đang tải nghĩa…"}{meaningError && <button type="button" className="rd-button small" onClick={() => void loadMeaning(current)}>Thử lại</button>}</div> : <>
                <strong className="rd-study-word">{session.settings.direction === "vien" ? meaning : current.word}</strong>
                {revealed ? <><div className="rd-translation">{session.settings.direction === "vien" ? current.word : meaningLoading ? "Đang tải nghĩa…" : meaning || meaningError}</div>
                  {current.context && <p className="rd-example">{current.context}</p>}{meaningError && <button type="button" className="rd-button small" onClick={() => void loadMeaning(current)}>Thử lại nghĩa</button>}</>
                  : <p className="rd-pronunciation">{session.settings.direction === "vien" ? `Dịch sang ${languageName(current.sourceLanguage)}` : `${languageName(current.sourceLanguage)} · ${current.partOfSpeech || "Vocab"}`}</p>}</>}
            </div> : session.settings.mode === "recall" ? <div className="rd-study-center"><span className="rd-micro">ACTIVE RECALL / FILL THE WORD</span><p className="rd-cloze">{maskWordInContext(current.word, current.context)}</p>
              <form onSubmit={event => { event.preventDefault(); setChecked(true); }}><input className="rd-input rd-answer" aria-label="Missing word" value={answer} onChange={event => setAnswer(event.target.value)} autoComplete="off" disabled={checked} required />{!checked && <button type="submit" className="rd-button primary">Check answer</button>}</form>
              {checked && <p className="rd-feedback" role="status">{sameWord(answer, current.word) ? "✓ Chính xác" : `Đáp án đúng: ${current.word}`}</p>}</div> : session.settings.mode === "quiz" ? <div className="rd-study-center"><span className="rd-micro">QUICK QUIZ / PICK THE MEANING</span><strong className="rd-study-word">{current.word}</strong>
              {quizLoading ? <p className="rd-study-hint">Đang chuẩn bị đáp án…</p> : activeQuiz ? <><div className="rd-quiz-options">{activeQuiz.choices.map((choice, index) => <button type="button" key={choice} disabled={checked} className={`rd-button${checked ? choice === activeQuiz.correct ? " correct" : choice === answer ? " incorrect" : "" : ""}`} onClick={() => { setAnswer(choice); setChecked(true); }}>{String.fromCharCode(65 + index)}. {choice}</button>)}</div>
                {checked && <p className="rd-feedback" role="status">{answer === activeQuiz.correct ? "✓ Chính xác" : `Đáp án đúng: ${activeQuiz.correct}`}</p>}</> : <div className="rd-meaning-loading">{meaningError}<button type="button" className="rd-button small" onClick={() => setQuizRetry(value => value + 1)}>Thử lại</button></div>}</div> : <div className="rd-study-center"><span className="rd-micro">DICTATION / LISTEN & TYPE</span><button type="button" className="rd-button rd-audio" onClick={() => speak(current.word, current.sourceLanguage)}><Volume2 size={18} /> Play audio</button><p className="rd-study-hint">Nghe từ {languageName(current.sourceLanguage)} và gõ lại.</p>
              <input className="rd-input rd-answer" aria-label="Nhập chính tả" value={answer} onChange={event => setAnswer(event.target.value)} disabled={checked} autoComplete="off" spellCheck={false} />
              {checked && <p className="rd-feedback" role="status">{sameWord(answer, current.word) ? "✓ Chính xác" : `Đáp án đúng: ${current.word}`}</p>}</div>}
            <div className="rd-study-foot">{session.settings.mode === "flashcard" ? revealed ? <span>Đánh giá mức độ ghi nhớ của bạn.</span> : <><span>Nhấn để xem nghĩa · Space</span><button type="button" className="rd-button small" onClick={reveal} disabled={session.settings.direction === "vien" && !meaning}>Reveal answer</button></> : checked ? <span>Đánh giá mức độ ghi nhớ của bạn.</span> : <><span>Kiểm tra trước khi chấm mức độ nhớ.</span>{session.settings.mode === "dictation" && <><button type="button" className="rd-button primary small" onClick={() => setChecked(true)} disabled={!answer.trim()}>Check answer</button><button type="button" className="rd-button small" onClick={() => { setAnswer(""); setChecked(true); }}>Show answer</button></>}</>}</div>
          </div>
          {canGrade && <div className="rd-rating" role="group" aria-label="Rate this review">{(["again", "hard", "good", "easy"] as Grade[]).map((value, index) => <button type="button" key={value} onClick={() => void grade(value)} disabled={busy || Boolean(pendingReview && pendingReview.grade !== value)}><strong>{index + 1}. {gradeLabels[value]}</strong><small>{gradeHints[value]}</small></button>)}</div>}
          <p className="rd-session-note">{session.settings.mode === "flashcard" ? "Space để lật · 1–4 để đánh giá" : "1–4 để đánh giá sau khi kiểm tra"} · Review lưu vào tài khoản</p>
        </div> : <div className="rd-empty">Không tìm thấy từ trong phiên này.</div>}
      </div></div>
      {view !== "study" && sideOpen && !(view === "library" && libraryTab === "sentences") && <aside className="rd-sidebar" style={{ width: `${sideWidth}%` }} aria-label="Thông tin và cấu hình Deck">
        <div className="rd-resizer" role="separator" tabIndex={0} aria-label="Điều chỉnh độ rộng sidebar" aria-orientation="vertical" aria-valuenow={sideWidth} aria-valuemin={27} aria-valuemax={55}
          onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; const bounds = event.currentTarget.parentElement?.parentElement?.getBoundingClientRect(); if (bounds) setSideWidth(Math.max(27, Math.min(55, Math.round((bounds.right - event.clientX) / bounds.width * 100)))); }}
          onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
          onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { setSideWidth(value => Math.max(27, Math.min(55, value + (event.key === "ArrowLeft" ? 2 : -2)))); event.preventDefault(); } }} />
        <div className="rd-tabs" role="tablist" aria-label="Thông tin Deck">{([ ["overview", BarChart3, "Overview"], ["setup", Settings2, "Setup"], ["activity", Clock3, "Activity"], ["details", BookOpen, "Details"] ] as const).map(([id, Icon, label]) => <button type="button" role="tab" aria-selected={tab === id} key={id} onClick={() => setTab(id)}><Icon size={17} /><span>{label}</span></button>)}</div>
        <div className="rd-side-scroll"><div className="rd-side-content">
          {tab === "overview" ? <><div className="rd-side-heading"><div><span className="rd-micro">SIDEBAR / OVERVIEW</span><h2>{view === "library" ? "All Decks" : deckName}</h2></div><span className="rd-chip">LIVE DATA</span></div>
            <div className="rd-side-metric"><span>Vocab có thể học ngay</span><strong>{(view === "library" ? allCounts : deckCounts).new + (view === "library" ? allCounts : deckCounts).learning + (view === "library" ? allCounts : deckCounts).due}</strong><small>{(view === "library" ? allCounts : deckCounts).due} Due · {(view === "library" ? allCounts : deckCounts).learning} Learning · {(view === "library" ? allCounts : deckCounts).new} New</small></div>
            <div className="rd-side-row"><span>Total Vocab</span><strong>{view === "library" ? allCounts.total : deckCounts.total}</strong></div><div className="rd-side-row"><span>Đến hạn hôm nay</span><strong>{(view === "library" ? allCounts : deckCounts).due + (view === "library" ? allCounts : deckCounts).learning}</strong></div>
            <div className="rd-side-row"><span>Deck đang chọn</span><strong>{view === "library" ? "Tất cả" : deckName}</strong></div><hr /><h3>Quick actions</h3><div className="rd-side-actions">{view === "detail" ? <><button type="button" className="rd-button primary" onClick={() => startStudy(deckName, true)}><Play size={16} /> Learn now</button><button type="button" className="rd-button" onClick={() => setTab("setup")}><Settings2 size={16} /> Setup</button></> : <button type="button" className="rd-button primary" onClick={() => { setFormName(""); setModal("deck"); }}><Plus size={16} /> Create Deck</button>}</div>
            <div className="rd-info">Ưu tiên mặc định: Due → Learning → New. Lịch ôn cập nhật sau khi bạn đánh giá từng từ.</div>
          </> : tab === "setup" ? <><div className="rd-side-heading"><div><span className="rd-micro">SIDEBAR / LEARNING PREFERENCES</span><h2>Study Setup</h2></div><span className="rd-chip">PER DECK</span></div>
            {view === "library" ? <div className="rd-info">Chọn một Deck để cấu hình phiên học riêng.</div> : <><p className="rd-side-intro">Cấu hình phiên học của <strong>{deckName}</strong>. Tùy chọn được lưu trên thiết bị này.</p>
              <fieldset className="rd-setting"><legend>01 · Study order</legend><div className="rd-choice-grid">{([ ["priority", "SRS Priority", "Ưu tiên từ đến hạn"], ["sequential", "In Order", "Theo thứ tự lưu"], ["random", "Random", "Xáo trộn"] ] as const).map(([value, title, note]) => <Choice key={value} name="order" value={value} selected={settings.order === value} title={title} note={note} onSelect={order => updateSettings({ order })} />)}</div></fieldset>
              <fieldset className="rd-setting"><legend>02 · Vocab scope</legend><div className="rd-choice-grid">{([ ["dueOnly", "Due Only", "Chỉ từ đến hạn"], ["dueNew", "Due + New", "Đến hạn và chưa học"], ["all", "All Vocab", "Toàn bộ từ"] ] as const).map(([value, title, note]) => <Choice key={value} name="scope" value={value} selected={settings.scope === value} title={title} note={note} onSelect={scope => updateSettings({ scope })} />)}</div></fieldset>
              <fieldset className="rd-setting"><legend>03 · Learning mode</legend><div className="rd-choice-grid">{([ ["flashcard", "Flashcard", "Lật từ và chấm nhớ"], ["recall", "Active Recall", "Điền từ trong câu"], ["dictation", "Dictation", "Nghe và viết lại"], ["quiz", "Quick Quiz", "Chọn nghĩa đúng"] ] as const).map(([value, title, note]) => <Choice key={value} name="mode" value={value} selected={settings.mode === value} title={title} note={note} onSelect={mode => updateSettings({ mode })} />)}</div></fieldset>
              <fieldset className="rd-setting"><legend>04 · Session length</legend><div className="rd-choice-grid">{([ [5, "5 Vocab", "Phiên ngắn"], [10, "10 Vocab", "Tiêu chuẩn"], [20, "20 Vocab", "Phiên dài"], ["all", "All", "Không giới hạn"] ] as const).map(([value, title, note]) => <Choice key={value} name="limit" value={value} selected={settings.limit === value} title={title} note={note} onSelect={limit => updateSettings({ limit })} />)}</div></fieldset>
              {settings.mode === "flashcard" && <fieldset className="rd-setting"><legend>05 · Flashcard direction</legend><div className="rd-choice-grid">{([ ["envi", "Vocab → Meaning", "Từ gốc trước"], ["vien", "Meaning → Vocab", "Nghĩa trước"] ] as const).map(([value, title, note]) => <Choice key={value} name="direction" value={value} selected={settings.direction === value} title={title} note={note} onSelect={direction => updateSettings({ direction })} />)}</div></fieldset>}
              <div className="rd-setup-summary"><div className="rd-side-row"><span>Vocab trong phiên</span><strong>{preview.length}</strong></div><div className="rd-side-row"><span>Thứ tự</span><strong>{settings.order === "priority" ? "SRS Priority" : settings.order === "random" ? "Random" : "In Order"}</strong></div><div className="rd-side-row"><span>Chế độ</span><strong>{settings.mode === "flashcard" ? "Flashcard" : settings.mode === "recall" ? "Active Recall" : settings.mode === "quiz" ? "Quick Quiz" : "Dictation"}</strong></div></div>
              <button type="button" className="rd-button primary rd-start" onClick={() => startStudy()} disabled={!preview.length}><Play size={16} /> Start Learning ({preview.length})</button><p className="rd-setup-note">{settings.mode === "recall" ? "Chỉ từ có câu ví dụ phù hợp được đưa vào phiên." : "Tùy chọn lưu tự động trên thiết bị này."}</p>
            </>}
          </> : tab === "activity" ? <><div className="rd-side-heading"><div><span className="rd-micro">SIDEBAR / REVIEW ACTIVITY</span><h2>Activity</h2></div><span className="rd-chip">{reviewedWords.length} WORDS</span></div>
            {view === "library" ? <div className="rd-info">Chọn một Deck để xem hoạt động ôn của các từ trong Deck.</div> : <><p className="rd-side-intro">Các từ đã ôn gần đây trong tài khoản này.</p>{reviewedWords.length ? reviewedWords.slice(0, 12).map(word => <div className="rd-activity" key={word.id}><span className="rd-activity-dot" /><div><strong>{word.word}</strong><small>{formatDate(word.srs?.lastReviewedAt)} · {word.srs?.reps || 0} lượt ôn</small></div></div>) : <div className="rd-info">Chưa có lượt ôn trong Deck này.</div>}<hr /><p className="rd-side-intro">Lịch sử chi tiết từng mức đánh giá chưa có trong dữ liệu trả về của API.</p></>}
          </> : <><span className="rd-micro">SIDEBAR / DECK INFORMATION</span><h2 className="rd-details-title">Deck details</h2>{view === "library" ? <div className="rd-info">Chọn một Deck để xem thông tin.</div> : <><div className="rd-side-row"><span>Tên Deck</span><strong>{deckName}</strong></div><div className="rd-side-row"><span>Vocab</span><strong>{selectedDeck?.wordCount || 0}</strong></div><div className="rd-side-row"><span>Đã ôn</span><strong>{selectedWords.filter(word => (word.srs?.reps || 0) > 0).length}</strong></div><div className="rd-side-row"><span>Đến hạn</span><strong>{deckCounts.due + deckCounts.learning}</strong></div><hr /><button type="button" className="rd-button" onClick={() => { setFormName(""); setFormContext(""); setFormTranslation(""); setModal("word"); }}><Plus size={16} /> Add Vocab</button><div className="rd-info">Deck và từ vựng được lưu trong tài khoản Lingora. Cấu hình phiên học được lưu trên thiết bị này.</div></>}
          </>}
        </div></div>
      </aside>}
    </div>
    {modal && <div className="rd-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setModal(null); }}><div className="rd-modal" role="dialog" aria-modal="true" aria-labelledby="rd-modal-title"><div className="rd-modal-head"><div><span className="rd-micro">DECK WORKSPACE / EDITOR</span><h2 id="rd-modal-title">{modal === "deck" ? "Create Deck" : modal === "rename" ? "Rename Deck" : modal === "edit-word" ? "Edit Vocab" : "Add Vocab"}</h2></div><button type="button" className="rd-icon-button" onClick={() => setModal(null)} disabled={busy} aria-label="Đóng"><X size={19} /></button></div>
      <form onSubmit={event => void submitModal(event)}><div className="rd-modal-body"><label>{modal === "word" || modal === "edit-word" ? "Vocab" : "Deck name"}<input className="rd-input" value={formName} onChange={event => setFormName(event.target.value)} readOnly={modal === "edit-word"} required maxLength={modal === "word" || modal === "edit-word" ? 100 : 60} autoFocus placeholder={modal === "word" ? "Ví dụ: figure out" : "Ví dụ: Academic Vocabulary"} /></label>
        {(modal === "word" || modal === "edit-word") && <><div className="rd-language-fields"><label>Source language<select className="rd-input" value={formSourceLanguage} onChange={event => setFormSourceLanguage(event.target.value)}>{SUPPORTED_LANGUAGES.map(language => <option key={language.code} value={language.code}>{language.label}</option>)}</select></label>
          <label>Translate to<select className="rd-input" value={formTargetLanguage} onChange={event => setFormTargetLanguage(event.target.value)}>{SUPPORTED_LANGUAGES.map(language => <option key={language.code} value={language.code}>{language.label}</option>)}</select></label></div>
          <label>Example sentence <span>(optional)</span><textarea className="rd-input" value={formContext} onChange={event => setFormContext(event.target.value)} maxLength={2000} placeholder="Example in context…" /></label>
          <label>Meaning / Translation <span>(optional)</span><input className="rd-input" value={formTranslation} onChange={event => setFormTranslation(event.target.value)} maxLength={500} /></label>
          {formContext && !maskWordInContext(formName, formContext) && <p>Gợi ý: Câu ví dụ có chứa từ đang học sẽ mở khóa chế độ điền từ Active Recall.</p>}
          <p>Từ trùng với mục đã lưu có thể được chuyển vào Deck này.</p></>}</div><div className="rd-modal-actions"><button type="button" className="rd-button" onClick={() => setModal(null)} disabled={busy}>Cancel</button><button type="submit" className="rd-button primary" disabled={busy}><Check size={16} /> {busy ? "Saving…" : "Save"}</button></div></form>
    </div></div>}
  </main>;
}
