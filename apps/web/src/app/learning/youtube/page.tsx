"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Play } from "lucide-react";
import { useLearningCenter } from "../../../features/learning-center/LearningCenterContext";
import { LearningCenterMenu } from "../../../features/learning-center/LearningCenterMenu";
import { YOUTUBE_RECOMMENDATIONS, youtubeThumbnail } from "../../../features/learning-center/youtube-recommendations";
import { translateFixedUi } from "@lingora/shared/i18n";
import { extractYouTubeVideoId } from "../../../features/learning-center/youtube";

export default function YouTubeCatalogPage() {
  const router = useRouter();
  const { user, ready, uiLanguage } = useLearningCenter();
  const [videoInput, setVideoInput] = useState("");
  const [error, setError] = useState("");
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  function openVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = extractYouTubeVideoId(videoInput);
    if (!id) { setError("Enter a valid YouTube video URL or ID."); return; }
    setError("");
    router.push(`/learning/youtube/${encodeURIComponent(id)}`);
  }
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
    <form className="lc-catalog-url-form" onSubmit={openVideo}>
      <label htmlFor="catalog-video-url">{ui("YouTube URL or video ID")}</label>
      <div className="lc-catalog-url-controls">
        <input id="catalog-video-url" type="text" value={videoInput} onChange={event => { setVideoInput(event.target.value); setError(""); }} placeholder={ui("Paste a YouTube link or video ID")} aria-describedby={error ? "catalog-video-error" : undefined} />
        <button type="submit" className="btn-solid compact-btn">{ui("Open video")}</button>
      </div>
      {error && <p id="catalog-video-error" className="lc-study-notice error" role="alert">{ui(error)}</p>}
    </form>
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
