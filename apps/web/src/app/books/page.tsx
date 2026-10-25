"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";

interface Book { name: string; wordCount: number }

export default function BooksPage() {
  const router = useRouter();
  const { user, ready, getAccessToken } = useLearningCenter();
  const [books, setBooks] = useState<Book[]>([]);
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
        if (!token) throw new Error("Sign in again to view books.");
        const response = await fetch("/api/books", { headers: { Authorization: `Bearer ${token}` } });
        const result = (await response.json()) as { books?: Book[]; error?: string };
        if (!response.ok) throw new Error(result.error || "Books unavailable.");
        if (active) setBooks(Array.isArray(result.books) ? result.books : []);
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : "Books unavailable.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [getAccessToken, ready, user]);

  async function createBook(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to create a book.");
      const response = await fetch("/api/books", {
        method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name }),
      });
      const result = (await response.json()) as { book?: Book; error?: string };
      if (!response.ok || !result.book) throw new Error(result.error || "Unable to create book.");
      setBooks(items => [...items, result.book!]);
      setName("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to create book.");
    } finally { setSaving(false); }
  }

  if (!ready || !user) return null;
  return <main className="lc-shell">
    <LearningCenterNav />
    <div className="lc-topbar"><div>
      <span className="eyebrow-badge">LEARNING CENTER / BOOKS</span>
      <h1>Your word books</h1>
      <p className="workspace-sub">Group your saved vocabulary by topic. Move words between books in the extension Side Panel.</p>
    </div></div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <form className="lc-book-create" onSubmit={event => void createBook(event)}>
      <label htmlFor="new-book-name">New book</label>
      <input id="new-book-name" value={name} onChange={event => setName(event.target.value)}
        maxLength={60} placeholder="e.g. Travel phrases" required />
      <button className="btn-solid" disabled={saving} type="submit">{saving ? "Creating…" : "Create book"}</button>
    </form>
    {loading ? <p>Loading books…</p> : <section className="lc-book-grid" aria-label="Vocabulary books">
      {books.map(book => <Link className="lc-book-card" key={book.name}
        href={`/vocabs?book=${encodeURIComponent(book.name)}`}>
        <span className="eyebrow-badge">WORD BOOK</span>
        <strong>{book.name}</strong>
        <span>{book.wordCount} {book.wordCount === 1 ? "word" : "words"} →</span>
      </Link>)}
    </section>}
  </main>;
}
