"use client";

import { resolveSpeechLocale, type SavedSentence } from "@lingora/shared";
import { ExternalLink, Search, Trash2, Volume2 } from "lucide-react";
import { useState } from "react";
import { useLearningCenter } from "./LearningCenterContext";
import { t, translateFixedUi } from "@lingora/shared/i18n";

function sourceLink(sentence: SavedSentence): string | null {
  if (!sentence.sourceUrl) return null;
  try {
    const url = new URL(sentence.sourceUrl);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    const videoId = url.hostname === "youtu.be" ? url.pathname.slice(1)
      : /(^|\.)youtube\.com$/.test(url.hostname) ? url.searchParams.get("v") ||
        url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1] : null;
    if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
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
  const { preferences, uiLanguage } = useLearningCenter();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const visible = sentences.filter(item => `${item.sourceText} ${item.translatedText}`
    .toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function speak(sentence: SavedSentence) {
    if (!("speechSynthesis" in window)) return;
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
          value={query} onChange={event => setQuery(event.target.value)} /></label></div>
      {visible.length ? visible.map(sentence => {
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
    </section>
  </>;
}
