"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, Captions, Moon, Pause, Play, Plus, Sun, Volume2 } from "lucide-react";
import { useLearningCenter } from "../features/learning-center/LearningCenterContext";
import { useModalFocus } from "../features/learning-center/useModalFocus";
import { LanguagePicker } from "../features/learning-center/LanguagePicker";
import { t, translateFixedUi } from "@lingora/shared/i18n";

const words = [
  {
    word: "subtle",
    pronunciation: "/ˈsʌtəl/",
    meaning: "tinh tế; khó nhận ra",
    line: "There is a subtle difference in the way they tell the story.",
  },
  {
    word: "approach",
    pronunciation: "/əˈproʊtʃ/",
    meaning: "cách tiếp cận",
    line: "I wanted to try a different approach.",
  },
  {
    word: "gesture",
    pronunciation: "/ˈdʒestʃər/",
    meaning: "cử chỉ; hành động",
    line: "It was a small gesture, but it meant a lot.",
  },
];

const translations: Record<string, string> = {
  Vietnamese: "Có một khác biệt tinh tế trong cách họ kể câu chuyện.",
  English: "There is a subtle difference in the way they tell the story.",
  Japanese: "物語の語り方には、微妙な違いがあります。",
  Korean: "이야기를 풀어가는 방식에는 미묘한 차이가 있어요.",
  French: "Il y a une différence subtile dans leur façon de raconter l’histoire.",
};

export default function Home() {
  const router = useRouter();
  const { user, ready: sessionReady, signIn, signUp, getAccessToken, extensionAccount, continueWithExtension, uiLanguage } = useLearningCenter();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const [isOn, setIsOn] = useState(true);
  const [saved, setSaved] = useState<string[]>(["subtle"]);
  const [ready, setReady] = useState(false);
  const [language, setLanguage] = useState("Vietnamese");
  const [toast, setToast] = useState("");
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const authModalRef = useModalFocus(showAuthModal, authBusy, () => setShowAuthModal(false));
  const [authError, setAuthError] = useState("");
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [authDestination, setAuthDestination] = useState("/home");
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    if (!sessionReady) return;
    const destination = new URLSearchParams(window.location.search).get("returnTo");
    if (!destination || !/^\/learning\/youtube\/[A-Za-z0-9_-]{11}\?t=\d+#lingora-transfer=[0-9a-f-]{36}$/i.test(destination)) return;
    if (user) router.replace(destination);
    else { setAuthDestination(destination); setShowAuthModal(true); }
  }, [sessionReady, user, router]);

  useEffect(() => {
    const savedTheme = localStorage.getItem("lingora-theme");
    setTheme(savedTheme === "dark" || (savedTheme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
      ? "dark" : "light");
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("lingora-theme", next);
    setTheme(next);
  }

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("lingora-demo-saved-words");
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setSaved(parsed.filter((item): item is string => typeof item === "string"));
        }
      }
    } catch {
      /* Browser storage optional */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem("lingora-demo-saved-words", JSON.stringify(saved));
    } catch {
      /* Preview still works */
    }
  }, [saved, ready]);

  function saveWord(word: string) {
    setSaved(current => (current.includes(word) ? current : [...current, word]));
    setToast(t(uiLanguage, "previewWordSaved", { word }));
    window.setTimeout(() => setToast(""), 2200);
  }

  function removeWord(word: string) {
    setSaved(current => current.filter(item => item !== word));
  }

  async function importPreviewWord(entry: typeof words[number]) {
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sign in again to import this word.");
      const response = await fetch("/api/words", { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ word: entry.word, context: entry.line, translation: entry.meaning, phonetic: entry.pronunciation,
          url: "", savedAt: Date.now(), deck: "My words", sourceLanguage: "en", targetLanguage: "vi" }) });
      if (!response.ok) throw new Error("Unable to import this word.");
      setToast(t(uiLanguage, "previewWordImported", { word: entry.word }));
    } catch (error) { setToast(error instanceof Error ? error.message : "Unable to import this word."); }
  }

  function handleEnterLearningCenter(destination = "/home") {
    if (user) {
      router.push(destination);
    } else {
      setAuthDestination(destination);
      setShowAuthModal(true);
    }
  }

  function openProtectedLink(event: React.MouseEvent<HTMLAnchorElement>, destination: string) {
    if (user) return;
    event.preventDefault();
    handleEnterLearningCenter(destination);
  }

  return (
    <main className="landing-page">
      <header className="topbar">
        <a className="brand" href="#top" aria-label={ui("Lingora home")}>
          <img className="brand-logo" src="/assets/lingora-logo-horizontal.svg" alt="Lingora" />
        </a>
        <nav aria-label={ui("Landing navigation")}>
          <a href="#extension">{ui("Extension")}</a>
          <a href="#method">{ui("How it works")}</a>
          <a href="#shelf">{ui("Word shelf")}</a>
          <button type="button" className="nav-lc-link" onClick={() => handleEnterLearningCenter()}>
            Learning Center <ArrowRight aria-hidden="true" size={15} />
          </button>
        </nav>
        <div className="topbar-actions">
          <LanguagePicker />
          <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={t(uiLanguage, theme === "dark" ? "switchToLightTheme" : "switchToDarkTheme")} title={ui("Toggle theme")}>
            {theme === "dark" ? <Sun aria-hidden="true" size={17} /> : <Moon aria-hidden="true" size={17} />}
          </button>
          <button
            type="button"
            className="secondary-cta compact-cta"
            onClick={() => handleEnterLearningCenter()}
          >
            {user ? ui("Go to /home") : ui("Sign in to Learning Center")}{user && <ArrowRight aria-hidden="true" size={15} />}
          </button>
          <a className="nav-action" href="/lingora-extension.zip" download>
            {ui("Download extension")} <ArrowUpRight aria-hidden="true" size={15} />
          </a>
        </div>
      </header>

      <section className="hero" id="top">
        <div
          className="hero-image"
          data-ui
          aria-label={ui("A video lesson with bilingual captions")}
          role="img"
        >
          <div className="sun"></div>
          <div className="horizon"></div>
          <div className="hill hill-a"></div>
          <div className="hill hill-b"></div>
          <div className="figure">
            <i></i>
            <b></b>
          </div>
          <div className="player-controls">
            <Play aria-hidden="true" size={16} />
            <div className="track">
              <i></i>
            </div>
            <small>04:18 / 12:42</small>
            <Captions aria-hidden="true" size={17} />
          </div>
          <div className="caption-stack">
            <span>There is a subtle difference in the way they tell the story.</span>
            <strong>Có một khác biệt tinh tế trong cách họ kể câu chuyện.</strong>
          </div>
          <div className="image-caption">{ui("A language lesson, found in the middle of a video.")}</div>
        </div>
        <div className="hero-copy">
          <h1>
            {ui("Two lines.")}
            <br />
            {ui("More meaning.")}
          </h1>
          <p className="lead">
            {ui("Keep the original line in view. Let the meaning meet you there—then practice in your personal Learning Center.")}
          </p>
          <div className="hero-cta-row">
            <button type="button" className="primary" onClick={() => handleEnterLearningCenter()}>
              {user ? ui("Enter Learning Center") : ui("Sign in to Learning Center")}<ArrowRight aria-hidden="true" size={17} />
            </button>
            <a className="secondary-cta" href="/lingora-extension.zip" download>
              {ui("Download for Chrome")} <ArrowUpRight aria-hidden="true" size={17} />
            </a>
          </div>
          <p className="quiet">
            {ui("Unzip, then load the folder at")} <code>chrome://extensions</code>. {ui("In Learning Center, open a")} <Link href="/learning/youtube" onClick={event => openProtectedLink(event, "/learning/youtube")}>{ui("YouTube lesson")}</Link> {ui("or review your")} <Link href="/learning/vocab" onClick={event => openProtectedLink(event, "/learning/vocab")}>{ui("saved words")}</Link>.
          </p>
        </div>
      </section>

      <section className="method" id="method">
        <div className="section-aside">
          <p>
            {ui("Three small habits")}
            <br />
            {ui("make a lesson.")}
          </p>
        </div>
        <div className="method-content">
          <h2>{ui("Stay with the sentence.")}</h2>
          <p className="section-intro">
            {ui("Lingora connects YouTube captions and saved words to a simple place for review.")}
          </p>
          <ol className="steps">
            <li>
              <div>
                <b>{ui("Watch and practice on YouTube")}</b>
                <p>
                  {ui("Open a video from Learning Center. The extension supports transcript checking, dictation, playback speed and language display modes on accessible captions.")}
                </p>
              </div>
            </li>
            <li>
              <div>
                <b>{ui("Review saved words")}</b>
                <p>
                  {ui("Practice flashcards and fill in saved sentence contexts in Vocabulary review. The extension Side Panel also has spaced repetition ratings.")}
                </p>
              </div>
            </li>
            <li>
              <div>
                <b>{ui("Keep your lessons together")}</b>
                <p>
                  {ui("Use /home to reach YouTube lessons and vocabulary. Organize word decks in the extension Side Panel.")}
                </p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <section className="extension" id="extension">
        <div className="extension-head">
          <h2>{ui("Meet the extension.")}</h2>
          <p>
            {ui("Turn captions into a useful pause. Try the preview below, then open YouTube with the extension to practice on real videos.")}
          </p>
          <div style={{ marginTop: "20px" }}>
            <Link href="/learning/youtube" className="secondary-cta" onClick={event => openProtectedLink(event, "/learning/youtube")}>
              {ui("Open a YouTube lesson")} <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </div>
        <div className="extension-demo" data-ui>
          <div className="demo-top">
            <span className="brand small">
              <img className="brand-logo" src="/assets/lingora-logo-horizontal.svg" alt="Lingora" />
            </span>
            <span className="watching">
              <i></i> {ui("Watching on YouTube")}
            </span>
            <button
              className={`toggle ${isOn ? "enabled" : ""}`}
              onClick={() => setIsOn(!isOn)}
              aria-label={isOn ? ui("Turn subtitles off") : ui("Turn subtitles on")}
            >
              <i />
            </button>
          </div>
          <div className={`demo-video ${!isOn ? "muted" : ""}`}>
            <div className="demo-scene">
              <div className="demo-sun" />
              <div className="demo-ridge" />
              <div className="demo-person" />
            </div>
            <div className="demo-captions">
              <p>
                There is a <button onClick={() => saveWord("subtle")}>subtle</button> difference in
                the way they tell the story.
              </p>
              <p className="translated">{translations[language]}</p>
            </div>
            <div className="demo-controls">
              <Pause aria-hidden="true" size={16} />
              <div>
                <i />
              </div>
              <span>04:18</span>
              <Volume2 aria-hidden="true" size={16} />
            </div>
          </div>
          <div className="demo-settings">
            <label>
              {ui("Translate into")}
              <select value={language} onChange={e => setLanguage(e.target.value)}>
                <option value="Vietnamese">{ui("Vietnamese")}</option>
                <option value="English">{ui("English")}</option>
                <option value="Japanese">{ui("Japanese")}</option>
                <option value="Korean">{ui("Korean")}</option>
                <option value="French">{ui("French")}</option>
              </select>
            </label>
            <button className="text-action" onClick={() => saveWord("subtle")}>
              <Plus aria-hidden="true" size={16} /> {ui("Save a word")}
            </button>
          </div>
          <div className="demo-foot">
            <span>{ui("Click a word in the caption to save it")}</span>
            <span>{ui("Saved in this browser")}</span>
          </div>
        </div>
      </section>

      <section className="shelf" id="shelf">
        <div className="shelf-heading">
          <div>
            <h2>
              {ui("Words worth")}
              <br />
              {ui("keeping.")}
            </h2>
          </div>
          <p className="shelf-note">
            {ui("These are preview words. Save your own with the extension, then open")} <Link href="/learning/vocab" onClick={event => openProtectedLink(event, "/learning/vocab")}>{ui("vocabulary review")}</Link> {ui("for flashcards and active recall.")}
          </p>
        </div>
        <div className="word-list">
          {words.map(entry => (
            <article className="word-row" key={entry.word}>
              <div className="word-main">
                <h3>{entry.word}</h3>
                <span>{entry.pronunciation}</span>
              </div>
              <p>{entry.meaning}</p>
              <blockquote>“{entry.line}”</blockquote>
              <button
                onClick={() =>
                  saved.includes(entry.word) ? removeWord(entry.word) : saveWord(entry.word)
                }
                aria-label={t(uiLanguage, saved.includes(entry.word) ? "removeFromVocabulary" : "saveWordFor", { word: entry.word })}
              >
                {saved.includes(entry.word) ? ui("Saved") : <><Plus aria-hidden="true" size={15} /> {ui("Save")}</>}
              </button>
              {user && saved.includes(entry.word) && <button type="button" onClick={() => void importPreviewWord(entry)}>{ui("Import into account")}</button>}
            </article>
          ))}
        </div>
      </section>

      <section className="last-call">
        <p>
          {ui("A sentence worth")}
          <br />
          {ui("keeping.")}
        </p>
        <div className="hero-cta-row">
          <button type="button" className="secondary-cta" onClick={() => handleEnterLearningCenter()}>
            {ui("Enter Learning Center")} <ArrowRight aria-hidden="true" size={16} />
          </button>
          <a href="/lingora-extension.zip" download>
            {ui("Download the extension")} <ArrowUpRight aria-hidden="true" size={16} />
          </a>
        </div>
      </section>

      <footer>
        <a className="brand" href="#top" aria-label={ui("Lingora home")}>
              <img className="brand-logo" src="/assets/lingora-logo-horizontal.svg" alt="Lingora" />
        </a>
        <p>{ui("Learn languages through the things you already love.")}</p>
        <span>{ui("Made for the curious.")}</span>
      </footer>

      {showAuthModal && (
        <div className="modal-backdrop" onClick={() => { if (!authBusy) setShowAuthModal(false); }}>
          <div ref={authModalRef} className="lc-auth-card" role="dialog" aria-modal="true" aria-labelledby="lc-auth-modal-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
            <span className="eyebrow-badge">{ui("LEARNING CENTER SIGN IN")}</span>
            <h2 id="lc-auth-modal-title">{authMode === "sign-in" ? ui("Welcome back") : ui("Create your account")}</h2>
            {extensionAccount && <button type="button" disabled={authBusy} className="secondary-cta" onClick={() => {
              setAuthBusy(true);
              setAuthError("");
              void continueWithExtension().then(() => { setShowAuthModal(false); router.push(authDestination); })
                .catch(error => setAuthError(error instanceof Error ? error.message : "Extension unavailable."))
                .finally(() => setAuthBusy(false));
            }}>{t(uiLanguage, "continueExtension", { email: extensionAccount.email || extensionAccount.userId })}</button>}
            <p>
              {authMode === "sign-in"
                ? <>{ui("Sign in to open your personal dashboard at")} <code>/home</code>.</>
                : <>{ui("Create an account to open your personal dashboard at")} <code>/home</code>.</>}
            </p>
            <form
              className="lc-auth-form"
              onSubmit={e => {
                e.preventDefault();
                if (authBusy) return;
                setAuthBusy(true);
                setAuthError("");
                void (authMode === "sign-in"
                  ? signIn(emailInput, passwordInput).then(() => true)
                  : signUp(emailInput, passwordInput))
                  .then(created => {
                    if (!created) {
                      setAuthError("Check your email to confirm your account, then sign in.");
                      setAuthMode("sign-in");
                      return;
                    }
                    setShowAuthModal(false);
                    router.push(authDestination);
                  })
                  .catch(error => {
                    setAuthError(error instanceof Error ? error.message : "Unable to sign in");
                  }).finally(() => setAuthBusy(false));
              }}
            >
              <label>
                <span>Email</span>
                <input
                  type="email"
                  value={emailInput}
                  onChange={e => setEmailInput(e.target.value)}
                  required
                />
              </label>
              <label>
                <span>{ui("Password")}</span>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={e => setPasswordInput(e.target.value)}
                  minLength={6}
                  required
                />
              </label>
              {authError && <p className="auth-error" role="alert">{ui(authError)}</p>}
              <button type="submit" disabled={authBusy} className="btn-solid full-width">
                {authMode === "sign-in" ? ui("Sign in & Go to /home") : ui("Create account")}<ArrowRight aria-hidden="true" size={16} />
              </button>
              <button
                type="button"
                className="auth-mode-toggle"
                disabled={authBusy}
                onClick={() => {
                  setAuthError("");
                  setAuthMode(current => current === "sign-in" ? "sign-up" : "sign-in");
                }}
              >
                {authMode === "sign-in" ? ui("Need an account? Create one") : ui("Already have an account? Sign in")}
              </button>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {ui(toast)}
        </div>
      )}
    </main>
  );
}
