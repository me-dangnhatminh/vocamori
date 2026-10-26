"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowUpRight, Layers3, Play } from "lucide-react";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";

export default function LearningPage() {
  const router = useRouter();
  const { ready, user } = useLearningCenter();
  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  if (!ready || !user) return null;

  return <main className="lc-shell lc-learning-page">
    <LearningCenterNav />
    <header className="lc-learning-intro">
      <span className="lc-kicker">LEARNING / CHOOSE A PATH</span>
      <h1>Make the next<br /><em>minute count.</em></h1>
      <p>Watch something worth hearing, or bring your saved words back to mind. Choose the kind of practice that fits today.</p>
    </header>
    <div className="lc-learning-paths">
      <Link href="/learning/youtube" className="lc-learning-path lc-learning-path-video">
        <span className="lc-path-index">01 / LISTEN &amp; SPEAK</span>
        <Play className="lc-path-symbol" aria-hidden="true" strokeWidth={1.25} />
        <div><h2>YouTube studio</h2><p>Play a video, follow a transcript, replay a line, then try shadowing or dictation.</p></div>
        <span className="lc-path-action">Choose a video <ArrowUpRight aria-hidden="true" size={18} /></span>
      </Link>
      <Link href="/learning/vocab" className="lc-learning-path lc-learning-path-vocab">
        <span className="lc-path-index">02 / RECALL &amp; REMEMBER</span>
        <Layers3 className="lc-path-symbol" aria-hidden="true" strokeWidth={1.25} />
        <div><h2>Vocabulary review</h2><p>Set up a short session from your saved words. Rate each answer to schedule its next review.</p></div>
        <span className="lc-path-action">Set up a session <ArrowUpRight aria-hidden="true" size={18} /></span>
      </Link>
    </div>
    <p className="lc-learning-footnote">Your saved words and Decks are in <Link href="/learning/vocab">Vocabulary review</Link>. Save useful captions while watching a <Link href="/learning/youtube">video</Link>.</p>
  </main>;
}
