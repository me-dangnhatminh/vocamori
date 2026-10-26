"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";

interface Deck { name: string; wordCount: number }

export default function DecksPage() {
  const router = useRouter();
  const { user, ready, getAccessToken } = useLearningCenter();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [name, setName] = useState("");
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
        if (!token) throw new Error("Sign in again to view decks.");
        const response = await fetch("/api/decks", { headers: { Authorization: `Bearer ${token}` } });
        const result = (await response.json()) as { decks?: Deck[]; error?: string };
        if (!response.ok) throw new Error(result.error || "Decks unavailable.");
        if (active) setDecks(Array.isArray(result.decks) ? result.decks : []);
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : "Decks unavailable.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [getAccessToken, ready, user]);

  async function createDeck(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to create a deck.");
      const response = await fetch("/api/decks", {
        method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name }),
      });
      const result = (await response.json()) as { deck?: Deck; error?: string };
      if (!response.ok || !result.deck) throw new Error(result.error || "Unable to create deck.");
      setDecks(items => [...items, result.deck!]);
      setName("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to create deck.");
    } finally { setSaving(false); }
  }

  if (!ready || !user) return null;
  return <main className="lc-shell">
    <LearningCenterNav />
    <div className="lc-topbar"><div>
      <span className="eyebrow-badge">LEARNING CENTER / DECKS</span>
      <h1>Your word decks</h1>
      <p className="workspace-sub">Group your saved vocabulary by topic. Move words between decks in the extension Side Panel.</p>
    </div></div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <form className="lc-deck-create" onSubmit={event => void createDeck(event)}>
      <label htmlFor="new-deck-name">New deck</label>
      <input id="new-deck-name" value={name} onChange={event => setName(event.target.value)}
        maxLength={60} placeholder="e.g. Travel phrases" required />
      <button className="btn-solid" disabled={saving} type="submit">{saving ? "Creating…" : "Create deck"}</button>
    </form>
    {loading ? <p>Loading decks…</p> : <section className="lc-deck-grid" aria-label="Vocabulary decks">
      {decks.map(deck => <Link className="lc-deck-card" key={deck.name}
        href={`/vocabs?deck=${encodeURIComponent(deck.name)}`}>
        <span className="eyebrow-badge">WORD DECK</span>
        <strong>{deck.name}</strong>
        <span>{deck.wordCount} {deck.wordCount === 1 ? "word" : "words"} →</span>
      </Link>)}
    </section>}
  </main>;
}
