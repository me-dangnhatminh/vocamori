"use client";

import { resolveSpeechLocale, type SavedSentence } from "@lingora/shared";
import { ChevronLeft, ChevronRight, ExternalLink, Search, Trash2, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useLearningCenter } from "./LearningCenterContext";
import { t, translateFixedUi } from "@lingora/shared/i18n";
import { extractYouTubeVideoId } from "./youtube";

function sourceLink(sentence: SavedSentence): string | null {
  if (!sentence.sourceUrl) return null;
  try {
    const url = new URL(sentence.sourceUrl);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    const videoId = extractYouTubeVideoId(sentence.sourceUrl);
    if (videoId) {
      const seconds = Math.floor((sentence.timestampMs || 0) / 1000);
      return `/learning/youtube/${videoId}${seconds ? `?t=${seconds}` : ""}`;
    }
    return url.href;
  } catch { return null; }
}

export function SavedSentencesLibrary({ sentences, busy, onDelete }: {
  sentences: SavedSentence[];
  busy: boolean;
  onDelete: (sentence: SavedSentence) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [speechError, setSpeechError] = useState(false);
  const { preferences, uiLanguage } = useLearningCenter();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const visible = sentences.filter(item => `${item.sourceText} ${item.translatedText}`
    .toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const totalPages = Math.max(1, Math.ceil(visible.length / 8));
  const currentPage = Math.min(page, totalPages);
  useEffect(() => { setPage(current => Math.min(current, totalPages)); }, [totalPages]);
  function speak(sentence: SavedSentence) {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") { setSpeechError(true); return; }
    setSpeechError(false);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(sentence.sourceText);
    utterance.lang = resolveSpeechLocale(sentence.sourceLanguage, preferences.pronunciationAccent);
    window.speechSynthesis.speak(utterance);
  }
  return <>
    <div className="rd-eyebrow">{ui("02 / SAVED SENTENCES")}</div>
    <div className="rd-title-row"><div><h1>{ui("Saved Sentences")}</h1><p>{ui("Những câu bạn đã lưu từ video và trang web.")}</p></div></div>
    <section className="rd-panel" aria-label={ui("Saved sentences")}>
      <div className="rd-panel-head"><div><h2>{ui("All sentences")}</h2><small>{sentences.length} {ui("câu đã lưu")}</small></div>
        <label className="rd-search"><Search size={16} /><input aria-label={ui("Tìm câu đã lưu")} placeholder={ui("Tìm trong câu…")}
          value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} /></label></div>
      {speechError && <p role="alert">{ui("Speech playback is unavailable.")}</p>}
      {visible.length ? visible.slice((currentPage - 1) * 8, currentPage * 8).map(sentence => {
        const href = sourceLink(sentence);
        return <article className="rd-sentence-row" key={sentence.id}>
          <div><strong lang={sentence.sourceLanguage}>{sentence.sourceText}</strong>
            {sentence.translatedText && <p lang={sentence.targetLanguage}>{sentence.translatedText}</p>}
            <small>{new Intl.DateTimeFormat(uiLanguage === "vi" ? "vi-VN" : "en-US", { day: "2-digit", month: "2-digit", year: "numeric" }).format(sentence.savedAt)}
              {sentence.timestampMs !== null ? ` · ${Math.floor(sentence.timestampMs / 60000)}:${String(Math.floor(sentence.timestampMs / 1000) % 60).padStart(2, "0")}` : ""}</small></div>
          <div className="rd-sentence-actions">
            <button type="button" aria-label={`${t(uiLanguage, "listen")} ${sentence.sourceText}`} onClick={() => speak(sentence)}><Volume2 size={17} /></button>
            {href && <a href={href} target={href.startsWith("/") ? undefined : "_blank"} rel={href.startsWith("/") ? undefined : "noopener noreferrer"}
              aria-label={ui("Mở nguồn câu")}><ExternalLink size={17} /></a>}
            <button type="button" aria-label={t(uiLanguage, "deleteSentence", { sentence: sentence.sourceText })} disabled={busy} onClick={() => void onDelete(sentence)}><Trash2 size={17} /></button>
          </div>
        </article>;
      }) : <div className="rd-empty">{ui(sentences.length ? ui("Không có câu phù hợp.") : ui("Chưa có câu nào. Lưu một câu trong bài học YouTube để xem lại ở đây."))}</div>}
      {visible.length > 0 && <div className="rd-pager"><span>{visible.length} {ui("Saved sentences")}</span><div><button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} aria-label={ui("Trang trước")}><ChevronLeft size={17} /></button><span>{currentPage} / {totalPages}</span><button type="button" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)} aria-label={ui("Trang sau")}><ChevronRight size={17} /></button></div></div>}
    </section>
  </>;
}
