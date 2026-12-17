'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BookOpen,
  Captions,
  Check,
  Download,
  Eye,
  EyeOff,
  Layers3,
  Moon,
  Plus,
  Sun,
  X,
} from 'lucide-react';
import { useTheme } from '@vocamori/ui';
import {
  SELECTABLE_LANGUAGES,
  isSelectableLanguageCode,
  type SelectableLanguageCode,
} from '@vocamori/shared/constants';
import { useLearningCenter } from '../features/learning-center/LearningCenterContext';
import { useModalFocus } from '../features/learning-center/useModalFocus';
import { LanguagePicker } from '../features/learning-center/LanguagePicker';
import { t, translateFixedUi } from '@vocamori/shared/i18n';
import './landing.css';

const words = [
  {
    word: 'subtle',
    pronunciation: '/ˈsʌtəl/',
    meaning: 'tinh tế, khó nhận ra',
    line: 'There is a subtle difference in the way they tell the story.',
  },
  {
    word: 'approach',
    pronunciation: '/əˈproʊtʃ/',
    meaning: 'cách tiếp cận',
    line: 'I wanted to try a different approach.',
  },
  {
    word: 'gesture',
    pronunciation: '/ˈdʒestʃər/',
    meaning: 'cử chỉ, hành động',
    line: 'It was a small gesture, but it meant a lot.',
  },
];

const translations: Record<SelectableLanguageCode, string> = {
  vi: 'Có một khác biệt tinh tế trong cách họ kể câu chuyện.',
  en: 'There is a subtle difference in the way they tell the story.',
};
const PREVIEW_STORAGE_KEY = 'lingora-demo-saved-words';
const EXTENSION_DOWNLOAD = '/vocamori-extension.zip';

export default function LandingPage() {
  const router = useRouter();
  const {
    user,
    ready: sessionReady,
    signIn,
    signUp,
    getAccessToken,
    extensionAccount,
    continueWithExtension,
    uiLanguage,
  } = useLearningCenter();
  const { theme, setTheme } = useTheme();
  const copy = (en: string, vi: string) => (uiLanguage === 'vi' ? vi : en);
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const [showTranslation, setShowTranslation] = useState(true);
  const [saved, setSaved] = useState<string[]>([]);
  const [previewReady, setPreviewReady] = useState(false);
  const [language, setLanguage] = useState<SelectableLanguageCode>('vi');
  const [previewNotice, setPreviewNotice] = useState<{ word: string; text: string; where: 'caption' | 'shelf' } | null>(
    null,
  );
  const [importingWord, setImportingWord] = useState('');
  const [imported, setImported] = useState<{ owner: string; words: string[] } | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const authModalRef = useModalFocus(showAuthModal, authBusy, () => setShowAuthModal(false));
  const [authError, setAuthError] = useState('');
  const [confirmation, setConfirmation] = useState<'sent' | 'returned' | 'invalid' | null>(null);
  const [authMode, setAuthMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [authDestination, setAuthDestination] = useState('/home');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const ownerRef = useRef(user?.id);
  ownerRef.current = user?.id;

  useEffect(() => {
    function handleConfirmation() {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const hasSession = fragment.has('access_token') || fragment.has('refresh_token');
      const failed = fragment.has('error') || fragment.has('error_code');
      if (!hasSession && !failed) return;
      // A fragment is untrusted. Remove it without importing credentials or echoing error text.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      changeAuthMode('sign-in');
      setConfirmation(failed ? 'invalid' : 'returned');
      setShowAuthModal(true);
    }
    handleConfirmation();
    window.addEventListener('hashchange', handleConfirmation);
    return () => window.removeEventListener('hashchange', handleConfirmation);
  }, []);

  useEffect(() => {
    if (!sessionReady) return;
    const destination = new URLSearchParams(window.location.search).get('returnTo');
    if (
      !destination ||
      !/^\/learning\/youtube\/[A-Za-z0-9_-]{11}\?t=\d+#lingora-transfer=[0-9a-f-]{36}$/i.test(destination)
    )
      return;
    if (user) router.replace(destination);
    else {
      setAuthDestination(destination);
      setShowAuthModal(true);
    }
  }, [sessionReady, user, router]);

  useEffect(() => {
    try {
      const parsed: unknown = JSON.parse(window.localStorage.getItem(PREVIEW_STORAGE_KEY) || '[]');
      if (Array.isArray(parsed)) {
        setSaved(words.filter((entry) => parsed.includes(entry.word)).map((entry) => entry.word));
      }
    } catch {
      // The preview remains usable with browser storage disabled.
    }
    setPreviewReady(true);
  }, []);

  useEffect(() => {
    if (!previewReady) return;
    try {
      window.localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // The preview remains usable with browser storage disabled.
    }
  }, [saved, previewReady]);

  function togglePreviewWord(word: string, where: 'caption' | 'shelf') {
    const alreadySaved = saved.includes(word);
    setSaved((current) => (alreadySaved ? current.filter((item) => item !== word) : [...current, word]));
    setPreviewNotice({
      word,
      where,
      text: alreadySaved
        ? copy(`Removed “${word}” from the preview.`, `Đã bỏ “${word}” khỏi bản thử.`)
        : copy(`Saved “${word}” in this browser.`, `Đã lưu “${word}” trong trình duyệt này.`),
    });
  }

  async function importPreviewWord(entry: (typeof words)[number]) {
    const owner = user?.id;
    if (!owner || importingWord) return;
    setImportingWord(entry.word);
    setPreviewNotice(null);
    try {
      const token = await getAccessToken();
      if (ownerRef.current !== owner) return;
      if (!token) throw new Error('Session unavailable');
      const response = await fetch('/api/words', {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          word: entry.word,
          context: entry.line,
          translation: entry.meaning,
          phonetic: entry.pronunciation,
          url: '',
          savedAt: Date.now(),
          deck: 'My words',
          sourceLanguage: 'en',
          targetLanguage: 'vi',
        }),
      });
      if (!response.ok) throw new Error('Import failed');
      if (ownerRef.current !== owner) return;
      setImported((current) => ({ owner, words: [...(current?.owner === owner ? current.words : []), entry.word] }));
      setPreviewNotice({
        word: entry.word,
        where: 'shelf',
        text: t(uiLanguage, 'previewWordImported', { word: entry.word }),
      });
    } catch {
      if (ownerRef.current === owner) {
        setPreviewNotice({
          word: entry.word,
          where: 'shelf',
          text: copy(
            'Could not add the word to your account. Try again.',
            'Không thể thêm từ vào tài khoản. Hãy thử lại.',
          ),
        });
      }
    } finally {
      setImportingWord('');
    }
  }

  function enterLearningCenter(mode: 'sign-in' | 'sign-up' = 'sign-in', destination = '/home') {
    if (user) {
      router.push(destination);
      return;
    }
    setAuthDestination(destination);
    changeAuthMode(mode);
    setShowAuthModal(true);
  }

  function changeAuthMode(mode: 'sign-in' | 'sign-up') {
    setAuthMode(mode);
    setAuthError('');
    setConfirmation(null);
    setPasswordInput('');
    setPasswordVisible(false);
  }

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError('');
    setConfirmation(null);
    try {
      if (authMode === 'sign-in') {
        await signIn(emailInput.trim(), passwordInput);
      } else if (!(await signUp(emailInput.trim(), passwordInput))) {
        changeAuthMode('sign-in');
        setConfirmation('sent');
        return;
      }
      setShowAuthModal(false);
      router.push(authDestination);
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : copy('Could not sign in. Try again.', 'Không thể đăng nhập. Hãy thử lại.'),
      );
    } finally {
      setAuthBusy(false);
    }
  }

  const previewSaved = saved.includes('subtle');
  const light = theme !== 'dark';
  const accountDestination = copy('Enter Learning Center', 'Vào trung tâm học');
  const signInLabel = copy('Sign in', 'Đăng nhập');
  const signUpLabel = copy('Create account', 'Tạo tài khoản');

  return (
    <main className="landing-page landing-start" id="top">
      <a className="landing-skip" href="#get-started">
        {copy('Skip to content', 'Đến nội dung chính')}
      </a>
      <header className="landing-header">
        <a className="brand" href="#top" aria-label={ui('VocaMori home')}>
          <img className="brand-logo" src="/assets/vocamori-logo-horizontal.svg" alt="VocaMori" />
        </a>
        <nav className="landing-links" aria-label={ui('Landing navigation')}>
          <a href="#preview">{copy('Try it', 'Dùng thử')}</a>
          <a href="#shelf">{copy('Sample words', 'Từ vựng mẫu')}</a>
          <a href="#extension">{copy('Chrome setup', 'Cài trên Chrome')}</a>
        </nav>
        <div className="landing-header-actions">
          <LanguagePicker />
          <button
            type="button"
            className="landing-icon-button"
            onClick={() => setTheme(light ? 'dark' : 'light')}
            aria-label={t(uiLanguage, light ? 'switchToDarkTheme' : 'switchToLightTheme')}
          >
            {light ? <Moon aria-hidden="true" size={17} /> : <Sun aria-hidden="true" size={17} />}
          </button>
          <button type="button" className="landing-text-button" onClick={() => enterLearningCenter()}>
            {user ? copy('My learning', 'Trang học') : signInLabel}
          </button>
        </div>
      </header>

      <section className="landing-first-fold" id="get-started" tabIndex={-1} aria-labelledby="landing-title">
        <div className="landing-intro">
          <h1 id="landing-title">{copy('Learn a language through video.', 'Học ngôn ngữ qua video.')}</h1>
          <p>
            {copy(
              'Follow captions in two languages, save useful words in context, and practice them again at your own pace.',
              'Theo dõi phụ đề song ngữ, lưu từ mới cùng ngữ cảnh và ôn lại theo nhịp của bạn.',
            )}
          </p>
          <div className="landing-actions">
            <button
              type="button"
              className="landing-button landing-button-primary"
              onClick={() => enterLearningCenter(user ? 'sign-in' : 'sign-up')}
            >
              {user ? accountDestination : copy('Start learning', 'Bắt đầu học')}
              <ArrowRight aria-hidden="true" size={18} />
            </button>
            <a className="landing-button" href="#extension">
              <Download aria-hidden="true" size={17} />
              {copy('Set up Chrome', 'Cài trên Chrome')}
            </a>
          </div>
          <p className="landing-intro-note">
            {copy(
              'Start on the web, or add the extension to learn while browsing.',
              'Học ngay trên web hoặc cài tiện ích để học khi lướt web.',
            )}
          </p>
        </div>
        <section className="landing-preview" id="preview" aria-labelledby="preview-title">
          <header className="landing-preview-header">
            <Captions aria-hidden="true" size={22} />
            <h2 id="preview-title">{copy('Try bilingual captions', 'Thử phụ đề song ngữ')}</h2>
          </header>
          <p className="landing-preview-help">
            {copy(
              'Tap or click the underlined word to save it in this browser.',
              'Chạm hoặc bấm vào từ được gạch dưới để lưu trong trình duyệt này.',
            )}
          </p>
          <div className="landing-caption-panel">
            <p className="landing-original-caption" lang="en">
              There is a{' '}
              <button
                type="button"
                onClick={() => togglePreviewWord('subtle', 'caption')}
                disabled={!previewReady}
                aria-label={t(uiLanguage, previewSaved ? 'removeFromVocabulary' : 'saveWordFor', { word: 'subtle' })}
                aria-pressed={previewSaved}
              >
                subtle
              </button>{' '}
              difference in the way they tell the story.
            </p>
            {showTranslation && (
              <p className="landing-caption-translation" lang={language}>
                {translations[language]}
              </p>
            )}
          </div>
          <div className="landing-preview-controls">
            <label>
              {ui('Translate into')}
              <select
                value={language}
                disabled={!showTranslation}
                onChange={(event) => {
                  const value = event.target.value;
                  if (isSelectableLanguageCode(value)) setLanguage(value);
                }}
              >
                {SELECTABLE_LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {ui(item.label)}
                  </option>
                ))}
              </select>
            </label>
            <label className="landing-preview-toggle">
              <input
                type="checkbox"
                checked={showTranslation}
                onChange={(event) => setShowTranslation(event.target.checked)}
              />
              {copy('Show translation', 'Hiện bản dịch')}
            </label>
          </div>
          <div className="landing-preview-footer">
            <a href="#shelf">
              {copy(`Sample words saved: ${saved.length}`, `Từ mẫu đã lưu: ${saved.length}`)}{' '}
              <ArrowRight aria-hidden="true" size={16} />
            </a>
          </div>
          <p className="landing-preview-announcement" role="status">
            {previewNotice?.where === 'caption' && previewNotice.text}
          </p>
        </section>
      </section>

      <section className="landing-section" id="shelf" aria-labelledby="shelf-title">
        <div className="landing-section-heading">
          <h2 id="shelf-title">{copy('Your sample words', 'Từ vựng mẫu của bạn')}</h2>
          <p>
            {copy(
              'Use these examples to try saving words. Each word stays in this browser until you add it to your account.',
              'Thử lưu từ với các ví dụ bên dưới. Từ mẫu chỉ có trong trình duyệt này cho đến khi bạn thêm vào tài khoản.',
            )}
          </p>
        </div>
        <div className="landing-word-list">
          {words.map((entry) => {
            const isSaved = saved.includes(entry.word);
            const isImported = !!user && imported?.owner === user.id && imported.words.includes(entry.word);
            return (
              <article className="landing-word" key={entry.word}>
                <div>
                  <h3 id={`sample-word-${entry.word}`} lang="en">
                    {entry.word}
                  </h3>
                  <span className="landing-pronunciation">{entry.pronunciation}</span>
                </div>
                <p lang="vi">{entry.meaning}</p>
                <blockquote lang="en">{entry.line}</blockquote>
                <div className="landing-word-actions">
                  <button
                    type="button"
                    className="landing-button"
                    disabled={!previewReady}
                    aria-pressed={isSaved}
                    aria-labelledby={`sample-action-${entry.word} sample-word-${entry.word}`}
                    onClick={() => togglePreviewWord(entry.word, 'shelf')}
                  >
                    {isSaved ? <Check aria-hidden="true" size={16} /> : <Plus aria-hidden="true" size={16} />}
                    <span id={`sample-action-${entry.word}`}>
                      {isSaved ? copy('Saved in preview', 'Đã lưu trong bản thử') : copy('Save sample', 'Lưu từ mẫu')}
                    </span>
                  </button>
                  {user && isSaved && (
                    <button
                      type="button"
                      className="landing-text-button"
                      aria-busy={importingWord === entry.word}
                      disabled={isImported || importingWord !== ''}
                      onClick={() => void importPreviewWord(entry)}
                    >
                      {isImported
                        ? copy('Added to account', 'Đã thêm vào tài khoản')
                        : importingWord === entry.word
                          ? t(uiLanguage, 'saving')
                          : copy('Add to account', 'Thêm vào tài khoản')}
                    </button>
                  )}
                </div>
                <p className="landing-word-notice" role="status">
                  {previewNotice?.where === 'shelf' && previewNotice.word === entry.word && previewNotice.text}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="landing-section landing-install" id="extension" aria-labelledby="extension-title">
        <div className="landing-section-heading">
          <h2 id="extension-title">{copy('Learn as you browse with Chrome', 'Học ngay khi lướt web trên Chrome')}</h2>
          <p>
            {copy(
              'Use the extension to translate selected text, look up words, and study captions on YouTube.',
              'Dùng tiện ích để dịch đoạn văn đã chọn, tra từ và học với phụ đề trên YouTube.',
            )}
          </p>
          <a className="landing-button landing-button-primary" href={EXTENSION_DOWNLOAD} download>
            <Download aria-hidden="true" size={18} /> {copy('Download extension ZIP', 'Tải tiện ích dạng ZIP')}
          </a>
        </div>
        <ol>
          <li>{copy('Download and unzip the extension.', 'Tải và giải nén tiện ích.')}</li>
          <li>
            {copy('In desktop Chrome, open', 'Trong Chrome trên máy tính, mở')} <code>chrome://extensions</code>.
          </li>
          <li>
            {copy(
              'Turn on Developer mode, choose Load unpacked, then select the unzipped folder.',
              'Bật Chế độ dành cho nhà phát triển, chọn Tải tiện ích đã giải nén rồi chọn thư mục vừa giải nén.',
            )}
          </li>
          <li>
            {copy(
              'Open a YouTube video and turn on its captions, or select text on a web page.',
              'Mở video YouTube và bật phụ đề, hoặc chọn một đoạn văn trên trang web.',
            )}
          </li>
        </ol>
      </section>

      <footer className="landing-footer">
        <a className="brand" href="#top" aria-label={ui('VocaMori home')}>
          <img className="brand-logo" src="/assets/vocamori-logo-horizontal.svg" alt="VocaMori" />
        </a>
        <nav aria-label={copy('Learning shortcuts', 'Lối tắt học tập')}>
          <Link
            href="/learning/youtube"
            onClick={(event) => {
              if (!user) {
                event.preventDefault();
                enterLearningCenter('sign-in', '/learning/youtube');
              }
            }}
          >
            <BookOpen aria-hidden="true" size={16} />
            {copy('Video lessons', 'Bài học qua video')}
          </Link>
          <Link
            href="/learning/vocab"
            onClick={(event) => {
              if (!user) {
                event.preventDefault();
                enterLearningCenter('sign-in', '/learning/vocab');
              }
            }}
          >
            <Layers3 aria-hidden="true" size={16} />
            {copy('Review words', 'Ôn từ vựng')}
          </Link>
          <button type="button" className="landing-text-button" onClick={() => enterLearningCenter()}>
            {accountDestination}
          </button>
        </nav>
      </footer>

      {showAuthModal && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!authBusy) setShowAuthModal(false);
          }}
        >
          <div
            ref={authModalRef}
            className="lc-auth-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lc-auth-modal-title"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="landing-icon-button landing-auth-close"
              type="button"
              aria-label={copy('Close', 'Đóng')}
              disabled={authBusy}
              onClick={() => setShowAuthModal(false)}
            >
              <X aria-hidden="true" size={19} />
            </button>
            <h2 id="lc-auth-modal-title">{authMode === 'sign-in' ? signInLabel : signUpLabel}</h2>
            <p>
              {copy(
                'Keep your saved words and learning progress together.',
                'Lưu từ vựng và tiến độ học của bạn trong cùng một tài khoản.',
              )}
            </p>
            {extensionAccount && (
              <button
                type="button"
                disabled={authBusy}
                className="landing-button landing-extension-account"
                onClick={() => {
                  setAuthBusy(true);
                  setAuthError('');
                  void continueWithExtension()
                    .then(() => {
                      setShowAuthModal(false);
                      router.push(authDestination);
                    })
                    .catch(() =>
                      setAuthError(
                        copy(
                          'The extension is unavailable. Try again or sign in with email.',
                          'Tiện ích chưa sẵn sàng. Hãy thử lại hoặc đăng nhập bằng email.',
                        ),
                      ),
                    )
                    .finally(() => setAuthBusy(false));
                }}
              >
                {t(uiLanguage, 'continueExtension', { email: extensionAccount.email || extensionAccount.userId })}
              </button>
            )}
            <form className="lc-auth-form" aria-busy={authBusy} onSubmit={(event) => void submitAuth(event)}>
              <label>
                <span>Email</span>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(event) => setEmailInput(event.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  readOnly={authBusy}
                  data-modal-initial-focus
                  required
                />
              </label>
              <label htmlFor="landing-password">{ui('Password')}</label>
              <div className="landing-password-field">
                <input
                  type={passwordVisible ? 'text' : 'password'}
                  id="landing-password"
                  value={passwordInput}
                  onChange={(event) => setPasswordInput(event.target.value)}
                  autoComplete={authMode === 'sign-up' ? 'new-password' : 'current-password'}
                  minLength={6}
                  maxLength={256}
                  aria-describedby={authMode === 'sign-up' ? 'landing-password-hint' : undefined}
                  readOnly={authBusy}
                  required
                />
                <button
                  type="button"
                  className="landing-icon-button"
                  aria-label={
                    passwordVisible ? copy('Hide password', 'Ẩn mật khẩu') : copy('Show password', 'Hiện mật khẩu')
                  }
                  onClick={() => setPasswordVisible((value) => !value)}
                  disabled={authBusy}
                >
                  {passwordVisible ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
                </button>
              </div>
              {authMode === 'sign-up' && (
                <p id="landing-password-hint">{copy('Use at least 6 characters.', 'Dùng ít nhất 6 ký tự.')}</p>
              )}
              {authError && (
                <p className="auth-error" role="alert">
                  {ui(authError)}
                </p>
              )}
              {confirmation === 'returned' && (
                <p role="status">
                  {copy(
                    'Sign in to continue after email verification.',
                    'Đăng nhập để tiếp tục sau khi xác thực email.',
                  )}
                </p>
              )}
              {confirmation === 'invalid' && (
                <p className="auth-error" role="alert">
                  {copy(
                    'This link is invalid or has expired. Try signing in or open your latest email.',
                    'Liên kết không hợp lệ hoặc đã hết hạn. Hãy thử đăng nhập hoặc mở email mới nhất.',
                  )}
                </p>
              )}
              {confirmation === 'sent' && (
                <p role="status">
                  {copy(
                    'Check your email to confirm your account. Then sign in here.',
                    'Xác nhận tài khoản qua email rồi quay lại đăng nhập.',
                  )}
                </p>
              )}
              <button type="submit" disabled={authBusy} className="landing-button landing-button-primary">
                {authBusy ? copy('Please wait…', 'Vui lòng đợi…') : authMode === 'sign-in' ? signInLabel : signUpLabel}
              </button>
              <button
                type="button"
                className="landing-text-button"
                disabled={authBusy}
                onClick={() => changeAuthMode(authMode === 'sign-in' ? 'sign-up' : 'sign-in')}
              >
                {authMode === 'sign-in'
                  ? copy('New to VocaMori? Create an account', 'Mới dùng VocaMori? Tạo tài khoản')
                  : copy('Already have an account? Sign in', 'Đã có tài khoản? Đăng nhập')}
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
