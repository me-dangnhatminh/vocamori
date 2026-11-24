"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BookOpen, Clock3, FolderOpen, Layers3, MessageSquareText, Play } from "lucide-react";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";
import { t, translateFixedUi } from "@lingora/shared/i18n";

interface Overview {
  wordCount: number;
  sentenceCount: number;
  deckCount: number;
  dueCount: number;
  newCount: number;
  masteredCount: number;
  reviewsLast7Days: number;
  activity: Array<{ kind: "word" | "sentence" | "review"; label: string; occurredAt: string }>;
}

export default function LearningCenterHome() {
  const router = useRouter();
  const { user, ready, getAccessToken, uiLanguage } = useLearningCenter();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (ready && !user) router.replace("/");
  }, [ready, router, user]);

  const retryLoad = useCallback(() => {
    setError("");
    setLoading(true);
    setReloadTick(tick => tick + 1);
  }, []);

  useEffect(() => {
    if (!ready || !user) return;
    let active = true;
    setLoading(true);
    setError("");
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
  }, [getAccessToken, ready, user, reloadTick]);

  if (!ready || !user) return null;

  const progress = overview?.wordCount
    ? Math.round(overview.masteredCount / overview.wordCount * 100) : 0;

  return (
    <main className="lc-shell lc-home-page">
      <LearningCenterNav />
      <div className="lc-topbar lc-home-hero">
        <div>
          <span className="lc-kicker">{ui("YOUR SPACE · LINGORA")}</span>
          <h1>{ui("Pick up where")}<br />{ui("you left off.")}</h1>
          <p className="workspace-sub">{ui("A little practice today makes the words you save easier to remember.")}</p>
        </div>
        <div className="lc-home-hero-action">
          <span>{user.email}</span>
          <Link className="btn-solid" href={overview?.dueCount ? "/learning/vocab?start=due" : "/learning"}>
            {overview?.dueCount
              ? overview.dueCount === 1
                ? t(uiLanguage, "homeReviewDueOne")
                : t(uiLanguage, "homeReviewDueMany", { count: overview.dueCount })
              : ui("Choose a lesson")}<ArrowRight aria-hidden="true" size={17} />
          </Link>
        </div>
      </div>
      {loading && <p role="status">{ui("Loading your activity…")}</p>}
      {error && (
        <div className="lc-inline-error" role="alert">
          <p className="auth-error">{ui(error)}</p>
          <button type="button" className="lc-nav-signout" onClick={retryLoad}>{t(uiLanguage, "tryAgain")}</button>
        </div>
      )}
      {overview && <>
        <section className="lc-stats" aria-label={ui("Learning progress")}>
          <Link href="/learning/vocab" className="lc-stat"><BookOpen className="lc-stat-icon" aria-hidden="true" size={19} /><strong>{overview.wordCount}</strong><span>{ui("Saved words")}</span></Link>
          <Link href="/learning/vocab?start=due" className="lc-stat lc-stat-due"><Clock3 className="lc-stat-icon" aria-hidden="true" size={19} /><strong>{overview.dueCount}</strong><span>{ui("Due today")}</span></Link>
          <Link href="/learning/vocab" className="lc-stat"><BookOpen className="lc-stat-icon" aria-hidden="true" size={19} /><strong>{overview.newCount}</strong><span>{ui("New words")}</span></Link>
          <Link href="/learning/vocab?tab=sentences" className="lc-stat"><MessageSquareText className="lc-stat-icon" aria-hidden="true" size={19} /><strong>{overview.sentenceCount}</strong><span>{ui("Saved sentences")}</span></Link>
          <Link href="/learning/vocab" className="lc-stat"><FolderOpen className="lc-stat-icon" aria-hidden="true" size={19} /><strong>{overview.deckCount}</strong><span>{ui("Decks")}</span></Link>
        </section>
        <section className="lc-progress-card" aria-label={ui("Review progress")}>
          <div className="lc-section-heading"><div><span className="lc-kicker">{ui("RETENTION")}</span><h2>{ui("Words becoming familiar")}</h2></div><strong>{progress}%</strong></div>
          <p>{t(uiLanguage, "homeMasteredProgress", { mastered: overview.masteredCount, total: overview.wordCount, reviews: overview.reviewsLast7Days })}</p>
          <div className="lc-progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={ui("Mastered words")}>
            <span style={{ width: `${progress}%` }} />
          </div>
        </section>
      </>}
      <div className="workspace-tabs lc-home-links" aria-label={ui("Choose what to learn")}>
        <Link className="ws-tab lc-home-feature" href="/learning/youtube">
          <span className="lc-feature-number">{ui("01 / WATCH")}</span><Play className="lc-feature-mark" aria-hidden="true" strokeWidth={1.35} />
          <strong>{ui("Learn with a video")}</strong>
          <small>{ui("Follow a line, replay it, then try shadowing or dictation.")}</small>
          <span className="lc-feature-arrow">{ui("Open YouTube studio")} <ArrowUpRight aria-hidden="true" size={15} /></span>
        </Link>
        <Link className="ws-tab lc-home-feature" href="/learning/vocab">
          <span className="lc-feature-number">{ui("02 / REMEMBER")}</span><Layers3 className="lc-feature-mark" aria-hidden="true" strokeWidth={1.35} />
          <strong>{ui("Review your words")}</strong>
          <small>{ui("Set the pace for a focused spaced repetition session.")}</small>
          <span className="lc-feature-arrow">{ui("Start a review")} <ArrowUpRight aria-hidden="true" size={15} /></span>
        </Link>
        <Link className="ws-tab lc-home-feature" href="/learning/vocab">
          <span className="lc-feature-number">{ui("03 / ORGANIZE")}</span><FolderOpen className="lc-feature-mark" aria-hidden="true" strokeWidth={1.35} />
          <strong>{ui("Explore your Decks")}</strong><small>{ui("Find the words you saved and choose a Deck to practice.")}</small>
          <span className="lc-feature-arrow">{ui("Open Deck library")} <ArrowUpRight aria-hidden="true" size={15} /></span>
        </Link>
      </div>
      {overview && <section className="lc-activity" aria-label={ui("Recent activity")}>
        <div className="lc-activity-head"><h2>{ui("Recent activity")}</h2><Link href="/learning/vocab">{ui("Open Decks")} <ArrowRight aria-hidden="true" size={15} /></Link></div>
        {overview.activity.length ? <ul>{overview.activity.map((item, index) =>
          <li key={`${item.kind}-${item.occurredAt}-${index}`}>
            <span className="lc-activity-kind">{ui(item.kind === "review" ? "Reviewed" : item.kind === "sentence" ? "Saved sentence" : "Saved word")}</span>
            <strong>{item.label}</strong><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleDateString(uiLanguage === "vi" ? "vi-VN" : "en-US")}</time>
          </li>)}</ul> : <p>{ui("Your first saved word or review will appear here.")}</p>}
      </section>}
    </main>
  );
}
