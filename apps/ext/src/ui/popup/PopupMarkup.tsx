import {
  DEFAULT_PREFERENCES,
  SELECTABLE_LANGUAGES,
  TRANSLATION_ENGINE_CATALOG,
  type TranslationEngineId,
} from '@vocamori/shared';
import type { ReactNode } from 'react';

const sourceOptions = [...SELECTABLE_LANGUAGES].sort(
  (left, right) =>
    Number(right.code === DEFAULT_PREFERENCES.sourceLanguage) -
    Number(left.code === DEFAULT_PREFERENCES.sourceLanguage),
);
const engineLabels: Record<TranslationEngineId, string> = {
  google: 'Google Translate',
  siliconflow: 'SiliconFlow AI',
  mymemory: 'MyMemory',
  libretranslate: 'LibreTranslate',
  microsoft: 'Microsoft Edge',
};
const engineOptions = TRANSLATION_ENGINE_CATALOG.map(({ id }) => (
  <option key={id} value={id}>
    {engineLabels[id]}
  </option>
));

export function PopupMarkup({ lookupResult }: { lookupResult?: ReactNode }) {
  return (
    <main className="popup-shell">
      <header className="popup-header">
        <div className="brand-wrap">
          <img className="brand-logo" src="vocamori-logo-horizontal.svg" alt="VocaMori" />
        </div>
        <button type="button" id="open-vocabulary" className="open-vocabulary-pill" title="Open sidebar workspace">
          <span>{'Workspace'}</span> <span data-lucide="externalLink" aria-hidden="true"></span>
        </button>
      </header>
      <p id="popup-status" className="feedback" role="status"></p>
      <nav className="popup-tabs" role="tablist" aria-label="Popup sections">
        <button
          type="button"
          className="popup-tab active"
          id="popup-tab-btn-lookup"
          aria-controls="tab-lookup"
          tabIndex={0}
          data-popup-tab="lookup"
          role="tab"
          aria-selected="true"
        >
          {'Quick Lookup'}
        </button>
        <button
          type="button"
          className="popup-tab"
          id="popup-tab-btn-shelf"
          aria-controls="tab-shelf"
          tabIndex={-1}
          data-popup-tab="shelf"
          role="tab"
          aria-selected="false"
        >
          {' Saved ('}
          <span id="count">{'0'}</span>
          {') '}
        </button>
        <button
          type="button"
          className="popup-tab"
          id="popup-tab-btn-controls"
          aria-controls="tab-controls"
          tabIndex={-1}
          data-popup-tab="controls"
          role="tab"
          aria-selected="false"
        >
          {'Settings'}
        </button>
      </nav>
      <section className="language-section card-surface" aria-label="Languages">
        <label className="language-row" htmlFor="ui-language">
          <span id="ui-language-label">{'Interface language'}</span>
          <select id="ui-language">
            <option value="en">{'English'}</option>
            <option value="vi">{'Tiếng Việt'}</option>
          </select>
        </label>
        <label className="language-row" htmlFor="source-language">
          <span>{'Learning'}</span>
          <select id="source-language">
            {sourceOptions.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
        </label>{' '}
        <button
          type="button"
          id="swap-languages"
          className="swap-languages"
          aria-label="Swap source and target languages"
          title="Swap languages"
        >
          {'⇄'}
        </button>{' '}
        <label className="language-row" htmlFor="language">
          <span>{'Translate to'}</span>
          <select id="language">
            {SELECTABLE_LANGUAGES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </section>
      <div
        className="popup-view"
        id="tab-controls"
        role="tabpanel"
        aria-labelledby="popup-tab-btn-controls"
        data-popup-view="controls"
        hidden={true}
      >
        <section className="control-section card-surface" aria-label="Browsing controls">
          <label className="switch-row" htmlFor="enabled">
            <span className="row-icon icon-red" aria-hidden="true">
              {'CC'}
            </span>{' '}
            <span className="switch-copy">
              <strong>{'Bilingual captions'}</strong> <small>{'Dual subtitles & HUD on YouTube'}</small>
            </span>
            <input type="checkbox" id="enabled" role="switch" />
          </label>{' '}
          <label className="switch-row" htmlFor="auto-translate-selection">
            <span className="row-icon icon-purple" aria-hidden="true">
              <span data-lucide="bookOpen"></span>
            </span>{' '}
            <span className="switch-copy">
              <strong>{'Translate selections'}</strong>
              <small>{'Press Alt + Shift + T'}</small>
            </span>
            <select id="auto-translate-selection">
              <option value="manual">{'Manual'}</option>
              <option value="smart">{'Auto · phrases'}</option>
              <option value="instant">{'Auto · all text'}</option>
            </select>
          </label>{' '}
          <label className="switch-row" htmlFor="saved-word-hover-translation">
            <span className="row-icon icon-blue" aria-hidden="true">
              {'✦'}
            </span>{' '}
            <span className="switch-copy">
              <strong>{'Hover translations'}</strong> <small>{'Quick meaning on highlighted words'}</small>
            </span>
            <input type="checkbox" id="saved-word-hover-translation" role="switch" defaultChecked={true} />
          </label>
        </section>
        <div className="settings-list card-surface">
          <details className="reading-settings">
            <summary>{'Reading assistance'}</summary>
            <label className="switch-row" htmlFor="detect-reading-source">
              <span className="switch-copy">
                <strong>{'Detect reading language'}</strong>
                <small>{'Uses the selected pair when unsure'}</small>
              </span>
              <input id="detect-reading-source" type="checkbox" role="switch" />
            </label>
            <label className="language-row" htmlFor="reading-level">
              <span>{'Explanation level'}</span>
              <select id="reading-level">
                {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <details className="engine-settings">
            <summary>
              <span className="row-icon icon-teal" aria-hidden="true">
                {'AI'}
              </span>{' '}
              <strong id="engine-settings-title">{'Translation engines'}</strong>{' '}
              <span id="engine-summary-label" className="summary-value">
                {'Google'}
              </span>
            </summary>
            <div className="details-body">
              <p className="engine-help">
                {
                  'Choose your primary engine. VocaMori automatically falls back across free providers when rate-limited.'
                }
              </p>
              <label className="language-row" htmlFor="translation-engine">
                <span>{'Web text & words'}</span>
                <select id="translation-engine">{engineOptions}</select>
              </label>{' '}
              <label className="language-row" htmlFor="caption-engine">
                <span>{'YouTube captions'}</span>
                <select id="caption-engine">{engineOptions}</select>
              </label>
              <p className="engine-note">
                {'Supports Google GTX, SiliconFlow LLM, MyMemory (auto-chunked), and Lingva/LibreTranslate.'}
              </p>
            </div>
          </details>
          <details className="account">
            <summary>
              <span className="row-icon icon-amber" aria-hidden="true">
                {'☁'}
              </span>{' '}
              <strong>{'Sync account'}</strong>{' '}
              <span id="account-summary-label" className="summary-value">
                {'Sign in'}
              </span>
            </summary>
            <div className="details-body">
              <div id="signed-out">
                <p>{'Sign in to keep your words and preferences synced across devices.'}</p>
                <form id="auth-form">
                  <label className="auth-field">
                    {'Email'}
                    <input aria-label="Email" id="email" type="email" autoComplete="email" required={true} />
                  </label>
                  <label className="auth-field">
                    {'Password'}
                    <input
                      aria-label="Password"
                      id="password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="Password (min. 6 chars)"
                      minLength={6}
                      required={true}
                    />
                  </label>
                  <div className="auth-actions">
                    <button type="submit" className="btn-primary">
                      {'Sign in'}
                    </button>{' '}
                    <button type="button" id="sign-up" className="btn-secondary">
                      {'Create account'}
                    </button>
                  </div>
                </form>
              </div>
              <div id="signed-in" hidden={true}>
                <span id="account-email"></span>{' '}
                <button type="button" id="sign-out" className="btn-secondary">
                  {'Sign out'}
                </button>
                <div id="local-words-choice" hidden={true}>
                  <p id="local-words-message"></p>
                  <button type="button" id="import-local-words" className="btn-primary">
                    {'Import into account'}
                  </button>{' '}
                  <button type="button" id="keep-local-words" className="btn-secondary">
                    {'Keep locally'}
                  </button>
                </div>
              </div>
              <p id="account-status" role="status" aria-live="polite"></p>
            </div>
          </details>
        </div>
      </div>
      <section
        className="popup-view card-surface quick-lookup-card"
        id="tab-lookup"
        role="tabpanel"
        aria-labelledby="popup-tab-btn-lookup"
        data-popup-view="lookup"
      >
        <form id="quick-lookup-form" className="quick-lookup-form">
          <label htmlFor="quick-lookup-input">{'Word or phrase to translate'}</label>
          <div className="quick-lookup-fields">
            <input
              id="quick-lookup-input"
              type="search"
              placeholder="Word or phrase…"
              aria-label="Word or phrase to translate"
              required={true}
              maxLength={100}
            />
            <button type="submit" className="btn-primary">
              {'Translate'}
            </button>
          </div>
        </form>
        <p id="quick-lookup-help" className="empty-msg">
          {'Select text while reading or look up a word here.'}
        </p>
        <p id="quick-lookup-status" className="feedback" role="status"></p>
        <div id="quick-lookup-result" className="quick-lookup-result">
          {lookupResult}
        </div>
      </section>
      <section
        className="popup-view saved-section card-surface"
        id="tab-shelf"
        role="tabpanel"
        aria-labelledby="popup-tab-btn-shelf"
        data-popup-view="shelf"
        hidden={true}
      >
        <div className="saved-head">
          <div className="saved-title-group">
            <span className="mini-heart" aria-hidden="true">
              {'♥'}
            </span>{' '}
            <strong id="saved-title">{'Saved words'}</strong>
          </div>
        </div>
        <details id="reading-history" className="card-surface">
          <summary>{'Reading notes and history'}</summary>
        </details>
        <input id="word-search" type="search" placeholder="Search saved words…" aria-label="Find a saved word" />
        <p id="shelf-status" className="feedback" role="status"></p>
        <button id="retry-shelf" className="btn-secondary" type="button" hidden={true}>
          {'Try again'}
        </button>
        <ul id="words"></ul>
        <button id="more-saved-words" className="btn-secondary" type="button" hidden={true} aria-controls="words">
          {'Load more words'}
        </button>
        <p id="empty" className="empty-msg" hidden={true}>
          {'Save a word from a caption or page to see it here.'}
        </p>
        <button id="shelf-start-lookup" className="btn-secondary" type="button" hidden={true}>
          {'Quick Lookup'}
        </button>
        <p id="no-results" className="empty-msg" hidden={true}>
          {'No saved words match this search.'}
        </p>
      </section>
      <footer>
        {' Selected text is sent to translation services. '}
        <a href="https://dictionaryapi.dev/" target="_blank" rel="noreferrer">
          {'Dictionary source'}
        </a>
        {' · '}
        <a href="https://translate.google.com/" target="_blank" rel="noreferrer">
          Google Translate
        </a>
      </footer>
    </main>
  );
}
