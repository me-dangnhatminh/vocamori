"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowUpRight, Layers3, Play } from "lucide-react";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";
import { translateFixedUi } from "@lingora/shared/i18n";

export default function LearningPage() {
  const router = useRouter();
  const { ready, user, uiLanguage } = useLearningCenter();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  if (!ready || !user) return null;

  return <main className="lc-shell lc-learning-page">
    <LearningCenterNav />
    <header className="lc-learning-intro">
      <span className="lc-kicker">{ui("LEARNING / CHOOSE A PATH")}</span>
      <h1>{ui("Make the next")}<br /><em>{ui("minute count.")}</em></h1>
      <p>{ui("Watch something worth hearing, or bring your saved words back to mind. Choose the kind of practice that fits today.")}</p>
    </header>
    <div className="lc-learning-paths">
      <Link href="/learning/youtube" className="lc-learning-path lc-learning-path-video">
        <span className="lc-path-index">{ui("01 / LISTEN & SPEAK")}</span>
        <Play className="lc-path-symbol" aria-hidden="true" strokeWidth={1.25} />
        <div><h2>{ui("YouTube studio")}</h2><p>{ui("Play a video, follow a transcript, replay a line, then try shadowing or dictation.")}</p></div>
        <span className="lc-path-action">{ui("Choose a video")} <ArrowUpRight aria-hidden="true" size={18} /></span>
      </Link>
      <Link href="/learning/vocab" className="lc-learning-path lc-learning-path-vocab">
        <span className="lc-path-index">{ui("02 / RECALL & REMEMBER")}</span>
        <Layers3 className="lc-path-symbol" aria-hidden="true" strokeWidth={1.25} />
        <div><h2>{ui("Vocabulary review")}</h2><p>{ui("Set up a short session from your saved words. Rate each answer to schedule its next review.")}</p></div>
        <span className="lc-path-action">{ui("Set up a session")} <ArrowUpRight aria-hidden="true" size={18} /></span>
      </Link>
    </div>
    <p className="lc-learning-footnote">{ui("Your saved words and Decks are in")} <Link href="/learning/vocab">{ui("Vocabulary review")}</Link>{ui(". Save useful captions while watching a")} <Link href="/learning/youtube">video</Link>.</p>
  </main>;
}
