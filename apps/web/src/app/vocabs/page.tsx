"use client";

import type { SavedWord } from "@lingora/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { maskWordInContext } from "../../features/learning-center/recall";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";

function sameWord(a: string, b: string): boolean {
  return a.trim().normalize("NFC").toLocaleLowerCase() === b.trim().normalize("NFC").toLocaleLowerCase();
}

export default function VocabularyPage() {
  const router = useRouter();
  const { user, ready, getAccessToken } = useLearningCenter();
  const [words, setWords] = useState<SavedWord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [book, setBook] = useState("all");
  const [dueOnly, setDueOnly] = useState(false);
  const [mode, setMode] = useState<"flashcard" | "recall">("flashcard");
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [pendingReview, setPendingReview] = useState<{ wordId: string; grade: string; id: string } | null>(null);

  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  useEffect(() => {
    const requestedBook = new URLSearchParams(window.location.search).get("book");
    if (requestedBook) setBook(requestedBook);
  }, []);
  useEffect(() => {
    if (!ready || !user) return;
    let active = true;
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("Sign in again to review saved words.");
        const response = await fetch("/api/words", { headers: { Authorization: `Bearer ${token}` } });
        const result = (await response.json()) as { words?: SavedWord[]; error?: string };
        if (!response.ok) throw new Error(result.error || "Unable to load saved words.");
        if (active) setWords(Array.isArray(result.words) ? result.words : []);
      } catch (failure) {
        if (active) setLoadError(failure instanceof Error ? failure.message : "Unable to load saved words.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [getAccessToken, ready, user]);

  const filtered = words.filter(item =>
    (book === "all" || item.book === book) &&
    (!dueOnly || !item.srs?.dueAt || item.srs.dueAt <= Date.now()) &&
    (item.word.toLocaleLowerCase().includes(query.toLocaleLowerCase()) ||
      item.context.toLocaleLowerCase().includes(query.toLocaleLowerCase())));
  const books = [...new Set(words.map(item => item.book || "My words"))];
  const current = filtered.length ? filtered[index % filtered.length] : null;
  const masked = current ? maskWordInContext(current.word, current.context) : null;
  const meaning = current ? meanings[current.word] || current.translation : "";

  function moveNext() {
    if (pendingReview) return;
    setIndex(value => value + 1);
    setRevealed(false);
    setAnswer("");
    setChecked(false);
  }

  async function revealCard() {
    if (!current) return;
    setRevealed(true);
    if (meaning) return;
    try {
      const response = await fetch("/api/translate", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: current.word, context: current.context,
          sourceLanguage: "en", targetLanguage: "vi", engine: "google" }),
      });
      const result = (await response.json()) as { translation?: string };
      setMeanings(values => ({ ...values, [current.word]: response.ok && result.translation
        ? result.translation : "Translation unavailable" }));
    } catch {
      setMeanings(values => ({ ...values, [current.word]: "Translation unavailable" }));
    }
  }

  async function gradeReview(grade: "again" | "hard" | "good" | "easy") {
    if (!current?.id || submitting) return;
    if (pendingReview && (pendingReview.wordId !== current.id || pendingReview.grade !== grade)) return;
    const attempt = pendingReview || { wordId: current.id, grade, id: crypto.randomUUID() };
    setPendingReview(attempt);
    setSubmitting(true);
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to save this review.");
      const response = await fetch("/api/reviews", {
        method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ wordId: attempt.wordId, grade: attempt.grade, clientMutationId: attempt.id }),
      });
      const result = (await response.json()) as { review?: {
        stage: "new" | "learning" | "review" | "mastered"; intervalDays: number; easeFactor: number;
        reps: number; lapses: number; dueAt: string; lastReviewedAt: string;
      }; error?: string };
      if (!response.ok || !result.review) throw new Error(result.error || "Review unavailable.");
      setWords(items => items.map(item => item.id === current.id ? {
        ...item, srs: { stage: result.review!.stage, intervalDays: result.review!.intervalDays,
          easeFactor: result.review!.easeFactor, reps: result.review!.reps, lapses: result.review!.lapses,
          dueAt: new Date(result.review!.dueAt).getTime(),
          lastReviewedAt: new Date(result.review!.lastReviewedAt).getTime() },
      } : item));
      setPendingReview(null);
      setIndex(value => dueOnly ? value : value + 1);
      setRevealed(false);
      setChecked(false);
      setAnswer("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Review unavailable.");
    } finally {
      setSubmitting(false);
    }
  }

  const canGrade = Boolean(current?.id && (mode === "flashcard" ? revealed : checked));
  const gradeControls = canGrade && <div className="srs-grade-buttons" role="group" aria-label="Rate this review">
    {(["again", "hard", "good", "easy"] as const).map(grade =>
      <button key={grade} type="button" disabled={submitting || Boolean(pendingReview && pendingReview.grade !== grade)}
        onClick={() => void gradeReview(grade)}>{grade[0].toUpperCase() + grade.slice(1)}</button>)}
  </div>;

  if (!ready || !user) return null;
  return (
    <main className="lc-shell">
      <LearningCenterNav />
      <div className="lc-topbar">
        <div>
          <span className="eyebrow-badge">LEARNING CENTER / VOCABULARY</span>
          <h1>Words worth keeping</h1>
          <p className="workspace-sub">Review the words you saved with the same account in the extension.</p>
        </div>
        <Link className="secondary-cta" href="/home">Back to Learning Center</Link>
      </div>
      {(error || loadError) && <p className="auth-error" role="alert">{error || loadError}</p>}
      {loading ? <p>Loading your words…</p> : loadError ? null : words.length === 0 ? (
        <section className="reader-studio">
          <h2>No saved words yet</h2>
          <p>Save a word from a YouTube caption or webpage with the Lingora extension, then return here.</p>
          <Link className="secondary-cta" href="/learning/youtube">Start with YouTube</Link>
        </section>
      ) : (
        <div className="lc-vocabs-hub">
          <div className="vocab-subnav">
            <div className="vocab-subnav-tabs" role="group" aria-label="Review mode">
              <button type="button" className={`filter-chip${mode === "flashcard" ? " active" : ""}`}
                disabled={Boolean(pendingReview)}
                onClick={() => { setMode("flashcard"); setRevealed(false); setChecked(false); }}>Flashcards</button>
              <button type="button" className={`filter-chip${mode === "recall" ? " active" : ""}`}
                disabled={Boolean(pendingReview)}
                onClick={() => { setMode("recall"); setRevealed(false); setChecked(false); }}>Active recall</button>
            </div>
            <label className="lc-search-label">Search words
              <input className="shelf-search-input" value={query} disabled={Boolean(pendingReview)} onChange={event => {
                setQuery(event.target.value); setIndex(0); setRevealed(false); setChecked(false);
              }} />
            </label>
            <label className="lc-search-label">Book
              <select className="shelf-search-input" value={book} disabled={Boolean(pendingReview)} onChange={event => {
                setBook(event.target.value); setIndex(0); setRevealed(false); setChecked(false);
              }}><option value="all">All books</option>{books.map(name => <option value={name} key={name}>{name}</option>)}</select>
            </label>
            <button className={`filter-chip${dueOnly ? " active" : ""}`} type="button" disabled={Boolean(pendingReview)} onClick={() => {
              setDueOnly(value => !value); setIndex(0); setRevealed(false); setChecked(false);
            }}>Due only</button>
          </div>
          {!current ? <p>No words match this search.</p> : mode === "flashcard" ? (
            <section className={`fc-card-3d${revealed ? " flipped" : ""}`} aria-label="Flashcard">
              <p className="workspace-sub">Card {(index % filtered.length) + 1} of {filtered.length}</p>
              <span className="srs-stage-tag">{current.srs?.stage || "new"}</span>
              <h2>{current.word}</h2>
              {current.context && <p className="srs-quote">{current.context}</p>}
              {revealed && <p className="srs-meaning-vi" role="status">{meaning || "Loading meaning…"}</p>}
              <div className="lc-card-actions">
                {!revealed && <button type="button" className="btn-solid" onClick={() => void revealCard()}>Reveal meaning</button>}
                <button type="button" className="btn-outline" onClick={moveNext} disabled={submitting || Boolean(pendingReview)}>Next word</button>
              </div>
              {gradeControls}
            </section>
          ) : (
            <section className="recall-lab-container" aria-label="Active recall">
              <div className="practice-mode-panel">
                <h2>Fill in the saved word</h2>
                {masked ? <>
                  <p className="srs-quote">{masked}</p>
                  <form className="cloze-input-row" onSubmit={event => { event.preventDefault(); setChecked(true); }}>
                    <input value={answer} onChange={event => setAnswer(event.target.value)}
                      aria-label="Missing word" autoComplete="off" disabled={checked} required />
                    <button className="btn-solid" type="submit" disabled={checked}>Check</button>
                  </form>
                  {checked && <p className="recall-feedback-banner" role="status">
                    {sameWord(answer, current.word) ? "Correct" : `Answer: ${current.word}`}
                  </p>}
                </> : <p>This word has no matching saved sentence. Try its flashcard or move to another word.</p>}
                {gradeControls}
                <button type="button" className="btn-outline" onClick={moveNext} disabled={submitting || Boolean(pendingReview)}>Next word</button>
              </div>
            </section>
          )}
          <p className="workspace-sub">Reviews save to your account and update the due count on Home. Extension reviews still use local scheduling.</p>
        </div>
      )}
    </main>
  );
}
