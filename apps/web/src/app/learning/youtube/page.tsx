"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeft, Play } from "lucide-react";
import { useLearningCenter } from "../../../features/learning-center/LearningCenterContext";
import { LearningCenterMenu } from "../../../features/learning-center/LearningCenterMenu";
import { YOUTUBE_RECOMMENDATIONS, youtubeThumbnail } from "../../../features/learning-center/youtube-recommendations";
import { translateFixedUi } from "@lingora/shared/i18n";

export default function YouTubeCatalogPage() {
  const router = useRouter();
  const { user, ready, uiLanguage } = useLearningCenter();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  if (!ready || !user) return null;

  return <main className="lc-shell lc-youtube-page lc-youtube-catalog-page">
    <header className="lc-topbar lc-youtube-heading">
      <div className="lc-youtube-heading-main">
        <Link href="/learning" aria-label={ui("Back to Learning")} className="lc-study-back"><ArrowLeft aria-hidden="true" size={18} /></Link>
        <div><span className="lc-kicker">{ui("YOUTUBE STUDIO · LESSONS")}</span><h1>{ui("Choose a video")}</h1></div>
      </div>
      <div className="lc-youtube-heading-actions">
        <LearningCenterMenu />
      </div>
    </header>
    <section className="lc-video-suggestions" aria-label={ui("Suggested YouTube videos")}>
      <div className="lc-section-heading">
        <div><span className="lc-kicker">{ui("A PLACE TO START")}</span><h2>{ui("Try one of these videos")}</h2></div>
        <p>{ui("Two lessons have ready transcripts; other videos need your own captions.")}</p>
      </div>
      <div className="lc-suggestion-grid">
        {YOUTUBE_RECOMMENDATIONS.map(item => <Link key={item.id} href={`/learning/youtube/${item.id}`} className="lc-suggestion-card">
          <img src={youtubeThumbnail(item.id)} alt="" loading="lazy" />
          <span className="lc-suggestion-copy">
            <small>{item.channel} · {item.detail}</small>
            <strong>{item.title}</strong>
            <span>{item.transcriptPath ? <>{ui("Ready to practice")} <Play aria-hidden="true" size={12} /></> : <>{ui("Video only · add transcript")} <Play aria-hidden="true" size={12} /></>}</span>
          </span>
        </Link>)}
      </div>
    </section>
  </main>;
}
