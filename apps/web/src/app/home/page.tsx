"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";

interface Overview {
  wordCount: number;
  sentenceCount: number;
  bookCount: number;
  dueCount: number;
  masteredCount: number;
  reviewsLast7Days: number;
  activity: Array<{ kind: "word" | "sentence" | "review"; label: string; occurredAt: string }>;
}

export default function LearningCenterHome() {
  const router = useRouter();
  const { user, ready, getAccessToken } = useLearningCenter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (ready && !user) router.replace("/");
  }, [ready, router, user]);

  useEffect(() => {
    if (!ready || !user) return;
    let active = true;
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("Sign in again to view your progress.");
        const response = await fetch("/api/learning/overview", { headers: { Authorization: `Bearer ${token}` } });
        const result = (await response.json()) as { overview?: Overview; error?: string };
        if (!response.ok || !result.overview) throw new Error(result.error || "Progress unavailable.");
        if (active) setOverview(result.overview);
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : "Progress unavailable.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [getAccessToken, ready, user]);

  if (!ready || !user) return null;

  const progress = overview?.wordCount
    ? Math.round(overview.masteredCount / overview.wordCount * 100) : 0;

  return (
    <main className="lc-shell">
      <LearningCenterNav />
      <div className="lc-topbar">
        <div>
          <span className="eyebrow-badge">LEARNING CENTER</span>
          <h1>Your learning, in one place</h1>
          <p className="workspace-sub">{user.email}</p>
        </div>
      </div>
      {loading && <p role="status">Loading your activity…</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {overview && <>
        <section className="lc-stats" aria-label="Learning progress">
          <Link href="/vocabs" className="lc-stat"><strong>{overview.wordCount}</strong><span>Saved words</span></Link>
          <Link href="/vocabs" className="lc-stat"><strong>{overview.dueCount}</strong><span>Due to review</span></Link>
          <Link href="/sentences" className="lc-stat"><strong>{overview.sentenceCount}</strong><span>Saved sentences</span></Link>
          <Link href="/books" className="lc-stat"><strong>{overview.bookCount}</strong><span>Books</span></Link>
        </section>
        <section className="lc-progress-card" aria-label="Review progress">
          <div><h2>Review progress</h2><p>{overview.masteredCount} mastered of {overview.wordCount} words · {overview.reviewsLast7Days} reviews in the last 7 days</p></div>
          <div className="lc-progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Mastered words">
            <span style={{ width: `${progress}%` }} />
          </div>
        </section>
      </>}
      <div className="workspace-tabs lc-home-links">
        <Link className="ws-tab" href="/learning/youtube">
          <strong>Learn with YouTube ↗</strong>
          <small>Watch and practice with Shadowing or Dictation.</small>
        </Link>
        <Link className="ws-tab" href="/vocabs">
          <strong>Review vocabulary →</strong>
          <small>Flashcards, recall and spaced repetition.</small>
        </Link>
        <Link className="ws-tab" href="/sentences"><strong>Saved sentences →</strong><small>Return to useful lines in context.</small></Link>
      </div>
      {overview && <section className="lc-activity" aria-label="Recent activity">
        <div className="lc-activity-head"><h2>Recent activity</h2><Link href="/books">Browse books →</Link></div>
        {overview.activity.length ? <ul>{overview.activity.map((item, index) =>
          <li key={`${item.kind}-${item.occurredAt}-${index}`}>
            <span className="lc-activity-kind">{item.kind === "review" ? "Reviewed" : item.kind === "sentence" ? "Saved sentence" : "Saved word"}</span>
            <strong>{item.label}</strong><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleDateString()}</time>
          </li>)}</ul> : <p>Your first saved word or review will appear here.</p>}
      </section>}
    </main>
  );
}
