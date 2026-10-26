"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeft, ChevronDown, Play } from "lucide-react";
import { useLearningCenter } from "../../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../../features/learning-center/LearningCenterNav";
import { YOUTUBE_RECOMMENDATIONS, youtubeThumbnail } from "../../../features/learning-center/youtube-recommendations";

export default function YouTubeCatalogPage() {
  const router = useRouter();
  const { user, ready } = useLearningCenter();
  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  if (!ready || !user) return null;

  return <main className="lc-shell lc-youtube-page lc-youtube-catalog-page">
    <header className="lc-topbar lc-youtube-heading">
      <div className="lc-youtube-heading-main">
        <Link href="/learning" aria-label="Back to Learning" className="lc-study-back"><ArrowLeft aria-hidden="true" size={18} /></Link>
        <div><span className="lc-kicker">YOUTUBE STUDIO · LESSONS</span><h1>Choose a video</h1></div>
      </div>
      <div className="lc-youtube-heading-actions">
        <details className="lc-youtube-nav-menu"><summary>Lingora <ChevronDown aria-hidden="true" size={14} /></summary><LearningCenterNav /></details>
      </div>
    </header>
    <section className="lc-video-suggestions" aria-label="Suggested YouTube videos">
      <div className="lc-section-heading">
        <div><span className="lc-kicker">A PLACE TO START</span><h2>Try one of these videos</h2></div>
        <p>Two lessons have ready transcripts; other videos need your own captions.</p>
      </div>
      <div className="lc-suggestion-grid">
        {YOUTUBE_RECOMMENDATIONS.map(item => <Link key={item.id} href={`/learning/youtube/${item.id}`} className="lc-suggestion-card">
          <img src={youtubeThumbnail(item.id)} alt="" loading="lazy" />
          <span className="lc-suggestion-copy">
            <small>{item.channel} · {item.detail}</small>
            <strong>{item.title}</strong>
            <span>{item.transcriptPath ? <>Ready to practice <Play aria-hidden="true" size={12} /></> : <>Video only · add transcript <Play aria-hidden="true" size={12} /></>}</span>
          </span>
        </Link>)}
      </div>
    </section>
  </main>;
}
