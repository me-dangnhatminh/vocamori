import { DEFAULT_PREFERENCES, SELECTABLE_LANGUAGES } from '@vocamori/shared';
import type { ReactNode } from 'react';

const sourceOptions = [...SELECTABLE_LANGUAGES].sort(
  (left, right) =>
    Number(right.code === DEFAULT_PREFERENCES.sourceLanguage) -
    Number(left.code === DEFAULT_PREFERENCES.sourceLanguage),
);
export function PopupMarkup({ lookupResult }: { lookupResult?: ReactNode }) {
  return (
    <main className="popup-shell">
      <header className="popup-header">
        <div className="brand-wrap">
          <img className="brand-logo" src="vocamori-logo-horizontal.svg" alt="VocaMori" />
        </div>
        <button type="button" id="open-vocabulary" className="open-vocabulary-pill">
          <span>{'Word shelf'}</span>
          <span data-lucide="bookOpen" aria-hidden="true" />
        </button>
        <button type="button" id="open-settings" aria-label="Settings" title="Settings">
          <span data-lucide="settings" aria-hidden="true" />
        </button>
      </header>
      <p id="popup-status" className="feedback" role="status"></p>
      <section className="language-section card-surface" aria-label="Languages">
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
      <small className="pair-hint">Saved as your default language pair</small>
      <section className="popup-view quick-lookup-card" aria-label="Quick Lookup">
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
        <button type="button" id="retry-lookup" hidden>
          Try again
        </button>
        <div id="quick-lookup-result" className="quick-lookup-result">
          {lookupResult}
        </div>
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
