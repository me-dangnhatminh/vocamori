"use client";

import type { SavedSentence } from "@lingora/shared";
import { SUPPORTED_LANGUAGES } from "@lingora/shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";

export default function SentencesPage() {
  const router = useRouter();
  const { user, ready, getAccessToken } = useLearningCenter();
  const [sentences, setSentences] = useState<SavedSentence[]>([]);
  const [sourceText, setSourceText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [sourceLanguage, setSourceLanguage] = useState("en");
  const [targetLanguage, setTargetLanguage] = useState("vi");
  const [sourceUrl, setSourceUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, router, user]);
  useEffect(() => {
    if (!ready || !user) return;
    let active = true;
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("Sign in again to view saved sentences.");
        const response = await fetch("/api/sentences", { headers: { Authorization: `Bearer ${token}` } });
        const result = (await response.json()) as { sentences?: SavedSentence[]; error?: string };
        if (!response.ok) throw new Error(result.error || "Sentences unavailable.");
        if (active) setSentences(Array.isArray(result.sentences) ? result.sentences : []);
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : "Sentences unavailable.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [getAccessToken, ready, user]);

  async function saveSentence(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to save this sentence.");
      const response = await fetch("/api/sentences", {
        method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sourceText, translatedText, sourceLanguage, targetLanguage,
          sourceUrl, clientMutationId: crypto.randomUUID() }),
      });
      const result = (await response.json()) as { sentence?: SavedSentence; error?: string };
      if (!response.ok || !result.sentence) throw new Error(result.error || "Unable to save sentence.");
      setSentences(items => [result.sentence!, ...items]);
      setSourceText(""); setTranslatedText(""); setSourceUrl("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save sentence.");
    } finally { setSaving(false); }
  }

  async function removeSentence(id: string) {
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to remove this sentence.");
      const response = await fetch(`/api/sentences/${id}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw new Error(result.error || "Unable to remove sentence.");
      }
      setSentences(items => items.filter(item => item.id !== id));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to remove sentence.");
    }
  }

  if (!ready || !user) return null;
  return <main className="lc-shell">
    <LearningCenterNav />
    <div className="lc-topbar"><div>
      <span className="eyebrow-badge">LEARNING CENTER / SENTENCES</span>
      <h1>Saved sentences</h1>
      <p className="workspace-sub">Keep useful lines with their translation and source.</p>
    </div></div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <form className="reader-studio lc-sentence-form" onSubmit={event => void saveSentence(event)}>
      <h2>Add a sentence</h2>
      <label>Original sentence<textarea value={sourceText} onChange={event => setSourceText(event.target.value)} maxLength={2000} required /></label>
      <label>Translation<textarea value={translatedText} onChange={event => setTranslatedText(event.target.value)} maxLength={2000} /></label>
      <div className="lc-sentence-form-grid">
        <label>Original language<select value={sourceLanguage} onChange={event => setSourceLanguage(event.target.value)}>
          {SUPPORTED_LANGUAGES.map(language => <option key={language.code} value={language.code}>{language.label}</option>)}
        </select></label>
        <label>Translation language<select value={targetLanguage} onChange={event => setTargetLanguage(event.target.value)}>
          {SUPPORTED_LANGUAGES.map(language => <option key={language.code} value={language.code}>{language.label}</option>)}
        </select></label>
      </div>
      <label>Source URL (optional)<input type="url" value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} maxLength={2048} /></label>
      <button className="btn-solid" type="submit" disabled={saving}>{saving ? "Saving…" : "Save sentence"}</button>
    </form>
    <section className="lc-sentence-list" aria-label="Saved sentence list">
      <h2>{sentences.length} saved {sentences.length === 1 ? "sentence" : "sentences"}</h2>
      {loading ? <p>Loading sentences…</p> : sentences.length === 0 ? <p>No sentences saved yet.</p> :
        sentences.map(item => <article key={item.id} className="lc-sentence-card">
          <p className="lc-sentence-original">{item.sourceText}</p>
          {item.translatedText && <p className="lc-sentence-translation">{item.translatedText}</p>}
          <div className="lc-sentence-meta">
            <span>{item.sourceLanguage.toUpperCase()} → {item.targetLanguage.toUpperCase()}</span>
            {item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">Open source ↗</a>}
            <button type="button" onClick={() => void removeSentence(item.id)}>Remove</button>
          </div>
        </article>)}
    </section>
  </main>;
}
