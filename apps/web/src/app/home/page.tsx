"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";

interface Overview {
  wordCount: number;
  sentenceCount: number;
  deckCount: number;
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
    <main className="lc-shell lc-home-page">
      <LearningCenterNav />
      <div className="lc-topbar lc-home-hero">
        <div>
          <span className="lc-kicker">YOUR SPACE · LINGORA</span>
          <h1>Pick up where<br />you left off.</h1>
          <p className="workspace-sub">A little practice today makes the words you save easier to remember.</p>
        </div>
        <div className="lc-home-hero-action">
          <span>{user.email}</span>
          <Link className="btn-solid" href={overview?.dueCount ? "/learning/vocab" : "/learning"}>
            {overview?.dueCount ? `Review ${overview.dueCount} due ${overview.dueCount === 1 ? "word" : "words"} →` : "Choose a lesson →"}
          </Link>
        </div>
      </div>
      {loading && <p role="status">Loading your activity…</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {overview && <>
        <section className="lc-stats" aria-label="Learning progress">
          <Link href="/vocabs" className="lc-stat"><strong>{overview.wordCount}</strong><span>Saved words</span></Link>
          <Link href="/learning/vocab" className="lc-stat lc-stat-due"><strong>{overview.dueCount}</strong><span>Due today</span></Link>
          <Link href="/sentences" className="lc-stat"><strong>{overview.sentenceCount}</strong><span>Saved sentences</span></Link>
          <Link href="/decks" className="lc-stat"><strong>{overview.deckCount}</strong><span>Decks</span></Link>
        </section>
        <section className="lc-progress-card" aria-label="Review progress">
          <div className="lc-section-heading"><div><span className="lc-kicker">RETENTION</span><h2>Words becoming familiar</h2></div><strong>{progress}%</strong></div>
          <p>{overview.masteredCount} mastered of {overview.wordCount} saved words · {overview.reviewsLast7Days} reviews in the last 7 days</p>
          <div className="lc-progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Mastered words">
            <span style={{ width: `${progress}%` }} />
          </div>
        </section>
      </>}
      <div className="workspace-tabs lc-home-links" aria-label="Choose what to learn">
        <Link className="ws-tab lc-home-feature" href="/learning/youtube">
          <span className="lc-feature-number">01 / WATCH</span><span className="lc-feature-mark">▶</span>
          <strong>Learn with a video</strong>
          <small>Follow a line, replay it, then try shadowing or dictation.</small>
          <span className="lc-feature-arrow">Open YouTube studio ↗</span>
        </Link>
        <Link className="ws-tab lc-home-feature" href="/learning/vocab">
          <span className="lc-feature-number">02 / REMEMBER</span><span className="lc-feature-mark">◫</span>
          <strong>Review your words</strong>
          <small>Set the pace for a focused spaced repetition session.</small>
          <span className="lc-feature-arrow">Start a review ↗</span>
        </Link>
        <Link className="ws-tab lc-home-feature" href="/sentences">
          <span className="lc-feature-number">03 / REVISIT</span><span className="lc-feature-mark">“ ”</span>
          <strong>Your sentences</strong><small>Return to useful lines in their original context.</small>
          <span className="lc-feature-arrow">Browse sentences ↗</span>
        </Link>
      </div>
      {overview && <section className="lc-activity" aria-label="Recent activity">
        <div className="lc-activity-head"><h2>Recent activity</h2><Link href="/decks">Browse decks →</Link></div>
        {overview.activity.length ? <ul>{overview.activity.map((item, index) =>
          <li key={`${item.kind}-${item.occurredAt}-${index}`}>
            <span className="lc-activity-kind">{item.kind === "review" ? "Reviewed" : item.kind === "sentence" ? "Saved sentence" : "Saved word"}</span>
            <strong>{item.label}</strong><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleDateString()}</time>
          </li>)}</ul> : <p>Your first saved word or review will appear here.</p>}
      </section>}
    </main>
  );
}
