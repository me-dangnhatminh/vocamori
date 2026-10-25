"use client";

import { useEffect, useState } from "react";

const words = [
  { word: "subtle", pronunciation: "/ˈsʌtəl/", meaning: "tinh tế; khó nhận ra", line: "There is a subtle difference in the way they tell the story." },
  { word: "approach", pronunciation: "/əˈproʊtʃ/", meaning: "cách tiếp cận", line: "I wanted to try a different approach." },
  { word: "gesture", pronunciation: "/ˈdʒestʃər/", meaning: "cử chỉ; hành động", line: "It was a small gesture, but it meant a lot." },
];

const translations: Record<string, string> = {
  Vietnamese: "Có một khác biệt tinh tế trong cách họ kể câu chuyện.",
  English: "There is a subtle difference in the way they tell the story.",
  Japanese: "物語の語り方には、微妙な違いがあります。",
  Korean: "이야기를 풀어가는 방식에는 미묘한 차이가 있어요.",
  French: "Il y a une différence subtile dans leur façon de raconter l’histoire.",
};

export default function Home() {
  const [isOn, setIsOn] = useState(true);
  const [saved, setSaved] = useState<string[]>(["subtle"]);
  const [ready, setReady] = useState(false);
  const [language, setLanguage] = useState("Vietnamese");
  const [toast, setToast] = useState("");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("trancy-demo-saved-words");
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) setSaved(parsed.filter((item): item is string => typeof item === "string"));
      }
    } catch { /* Browser storage can be unavailable. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { window.localStorage.setItem("trancy-demo-saved-words", JSON.stringify(saved)); }
    catch { /* The preview still works for this visit. */ }
  }, [saved, ready]);

  function saveWord(word: string) {
    setSaved(current => current.includes(word) ? current : [...current, word]);
    setToast(`“${word}” added to your word shelf`);
    window.setTimeout(() => setToast(""), 2200);
  }

  function removeWord(word: string) {
    setSaved(current => current.filter(item => item !== word));
  }

  return <main>
    <header className="topbar"><a className="brand" href="#top" aria-label="Lingora home"><img className="brand-logo" src="/assets/lingora-horizontal.svg" alt="Lingora" /></a><nav><a href="#extension">Extension</a><a href="#method">How it works</a><a href="#shelf">Word shelf</a></nav><a className="nav-action" href="/lingora-extension.zip" download>Download extension <span aria-hidden="true">↗</span></a></header>
    <section className="hero" id="top">
      <div className="hero-image" data-ui aria-label="A video lesson with bilingual captions" role="img">
        <div className="sun"></div><div className="horizon"></div><div className="hill hill-a"></div><div className="hill hill-b"></div><div className="figure"><i></i><b></b></div>
        <div className="player-controls"><span>▶</span><div className="track"><i></i></div><small>04:18 / 12:42</small><span>⌗</span></div>
        <div className="caption-stack"><span>There is a subtle difference in the way they tell the story.</span><strong>Có một khác biệt tinh tế trong cách họ kể câu chuyện.</strong></div>
        <div className="image-caption">A language lesson, found in the middle of a video.</div>
      </div>
      <div className="hero-copy"><h1>Two lines.<br/>More meaning.</h1><p className="lead">Keep the original line in view. Let the meaning meet you there.</p><a className="primary" href="/lingora-extension.zip" download>Download for Chrome <span aria-hidden="true">↗</span></a><p className="quiet">Unzip, then load the folder at chrome://extensions. YouTube captions must be on.</p></div>
    </section>
    <section className="method" id="method"><div className="section-aside"><p>Three small habits<br/>make a lesson.</p></div><div className="method-content"><h2>Stay with the sentence.</h2><p className="section-intro">Lingora adds just enough support to follow a video in the language you are learning.</p><ol className="steps"><li><div><b>Keep both lines</b><p>Read the spoken words and their translation together, without leaving the player.</p></div></li><li><div><b>Save the words you notice</b><p>Click a word in the added caption. Keep it with the sentence around it.</p></div></li><li><div><b>Return when you are ready</b><p>Sign in from the extension to keep your word shelf across devices.</p></div></li></ol></div></section>
    <section className="extension" id="extension"><div className="extension-head"><h2>Meet the extension.</h2><p>Turn captions into a useful pause. Try the controls below to see the lesson change.</p></div><div className="extension-demo" data-ui>
      <div className="demo-top"><span className="brand small"><img className="brand-logo" src="/assets/lingora-horizontal.svg" alt="Lingora" /></span><span className="watching"><i></i> Watching on YouTube</span><button className={`toggle ${isOn ? "enabled" : ""}`} onClick={() => setIsOn(!isOn)} aria-label={isOn ? "Turn subtitles off" : "Turn subtitles on"}><i/></button></div>
      <div className={`demo-video ${!isOn ? "muted" : ""}`}><div className="demo-scene"><div className="demo-sun"/><div className="demo-ridge"/><div className="demo-person"/></div><div className="demo-captions"><p>There is a <button onClick={() => saveWord("subtle")}>subtle</button> difference in the way they tell the story.</p><p className="translated">{translations[language]}</p></div><div className="demo-controls"><span>Ⅱ</span><div><i/></div><span>04:18</span><span>◖</span></div></div>
      <div className="demo-settings"><label>Translate into<select value={language} onChange={e => setLanguage(e.target.value)}><option>Vietnamese</option><option>English</option><option>Japanese</option><option>Korean</option><option>French</option></select></label><button className="text-action" onClick={() => saveWord("subtle")}>＋ Save a word</button></div>
      <div className="demo-foot"><span>Click a word in the caption to save it</span><span>Saved in this browser</span></div>
      </div></section>
    <section className="shelf" id="shelf"><div className="shelf-heading"><div><h2>Words worth<br/>keeping.</h2></div><p className="shelf-note">Try saving these example words. This preview remembers your choices in this browser; the extension keeps its own shelf in the popup.</p></div><div className="word-list">{words.map(entry => <article className="word-row" key={entry.word}><div className="word-main"><h3>{entry.word}</h3><span>{entry.pronunciation}</span></div><p>{entry.meaning}</p><blockquote>“{entry.line}”</blockquote><button onClick={() => saved.includes(entry.word) ? removeWord(entry.word) : saveWord(entry.word)} aria-label={`${saved.includes(entry.word) ? "Remove" : "Save"} ${entry.word}`}>{saved.includes(entry.word) ? "Saved" : "＋ Save"}</button></article>)}</div></section>
    <section className="last-call"><p>A sentence worth<br/>keeping.</p><a href="/lingora-extension.zip" download>Download the extension <span aria-hidden="true">↗</span></a></section>
    <footer><a className="brand" href="#top" aria-label="Lingora home"><img className="brand-logo" src="/assets/lingora-horizontal.svg" alt="Lingora" /></a><p>Learn languages through the things you already love.</p><span>Made for the curious.</span></footer>
    {toast && <div className="toast" role="status">{toast}</div>}
  </main>;
}
