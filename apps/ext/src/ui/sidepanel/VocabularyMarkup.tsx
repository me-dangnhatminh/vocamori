import {
  SUBTITLE_SPEED_OPTIONS,
  SELECTABLE_LANGUAGES,
  TRANSLATION_ENGINE_CATALOG,
  translateFixedUi,
  type TranslationEngineId,
} from '@vocamori/shared';
import { Button, Input, Text } from '@vocamori/ui';
import type { Ref, ReactNode } from 'react';
import { lucideIcon } from '../icons';
import { initialVocabularyFilters, type VocabularyFilters, type VocabularyScope } from './filters';

const scopeLabels = { library: 'Library', page: 'On page', due: 'Due' } as const;
const vocabularyScopes: VocabularyScope[] = ['library', 'page', 'due'];

const compactEngineNames: Partial<Record<TranslationEngineId, string>> = {
  libretranslate: 'LibreTranslate',
  microsoft: 'Microsoft Edge',
};
const engineOptions = TRANSLATION_ENGINE_CATALOG.map(({ id, name }) => (
  <option key={id} value={id}>
    {compactEngineNames[id] ?? name}
  </option>
));
const speedLabels = {
  0.5: '0.5x (Slow)',
  0.75: '0.75x (Practice)',
  1: '1.0x (Normal)',
  1.25: '1.25x (Fast)',
  1.5: '1.5x (Rapid)',
};
interface VocabularyMarkupProps {
  stage?: ReactNode;
  filters?: VocabularyFilters;
  searchRef?: Ref<HTMLInputElement>;
  onSearch?: (search: string) => void;
  onScope?: (scope: VocabularyScope) => void;
}

export function VocabularyMarkup({
  stage,
  filters = initialVocabularyFilters,
  searchRef,
  onSearch,
  onScope,
}: VocabularyMarkupProps = {}) {
  const ui = (label: string) => translateFixedUi(label, filters.language);
  return (
    <div className="panel-shell">
      <main className="panel-content">
        <div className="sync-notice">
          <p id="status" className="status-banner" role="status" aria-live="polite" hidden={true}></p>
          <p id="storage-quota-warning" className="status-banner" role="status" aria-live="polite" hidden={true}></p>
          <button id="inspect-sync" type="button" hidden={true}>
            {'Inspect & Resolve'}
          </button>
          <button id="retry-library" type="button" className="text-button" hidden={true}>
            {'Try again'}
          </button>
        </div>
        <dialog id="rejected-sync-dialog" aria-labelledby="rejected-sync-title">
          <h2 id="rejected-sync-title">{'Sync errors'}</h2>
          <p id="rejected-sync-feedback" role="status" aria-live="polite"></p>
          <div id="rejected-sync-items"></div>
          <button id="clear-rejected-sync" type="button">
            {'Clear all'}
          </button>
          <button id="close-rejected-sync" type="button">
            {'Close'}
          </button>
        </dialog>
        <div
          className="tab-panel"
          id="vocabulary-tab"
          role="tabpanel"
          aria-labelledby="tab-btn-vocab"
          data-panel="vocabulary"
          tabIndex={-1}
        >
          <header className="masthead">
            <div className="brand-group">
              <img src="vocamori-logo-horizontal.svg" alt="VocaMori" className="brand" />
            </div>
            <div className="masthead-actions">
              <button type="button" id="export-words-btn" className="text-button" title="Export vocabulary as CSV">
                <span data-lucide="download" aria-hidden="true"></span>
                <span>{'Export CSV'}</span>
              </button>{' '}
            </div>
          </header>
          <button
            id="practice-start"
            className="practice-start"
            type="button"
            hidden={true}
            aria-controls="practice-tab"
          >
            <span data-lucide="play" aria-hidden="true"></span>
            <span id="practice-start-label"></span>
          </button>
          <section className="bento-grid" aria-label="Vocabulary summary">
            <button type="button" id="bento-open-library" className="bento-card" title="View saved words">
              <span className="bento-icon bento-icon-pink" aria-hidden="true">
                <span data-lucide="heart"></span>
              </span>{' '}
              <span className="bento-meta">
                <strong id="total-count">{'0'}</strong> <small id="vocabulary-title">{'Saved words'}</small>
              </span>
            </button>
            <div className="bento-card bento-deck-card">
              <span className="bento-icon bento-icon-amber" aria-hidden="true">
                <span data-lucide="bookOpen"></span>
              </span>
              <div className="bento-meta">
                <label id="deck-title" htmlFor="deck-select" className="visually-hidden">
                  {'Vocabulary Deck'}
                </label>
                <select id="deck-select" aria-label="Choose vocabulary deck">
                  <option value="all">{'All decks'}</option>
                </select>
                <small>{'Vocabulary deck'}</small>
              </div>
            </div>
          </section>
          <div className="deck-manage-strip">
            <div className="deck-actions">
              <button id="new-deck" type="button" className="text-button" title="Create new deck">
                <span data-lucide="plus" aria-hidden="true"></span>
                <span>{'Create new deck'}</span>
              </button>{' '}
              <button
                id="rename-deck"
                type="button"
                className="text-button"
                aria-label="Rename selected deck"
                hidden={true}
              >
                <span data-lucide="pencil" aria-hidden="true"></span>
                <span>{'Rename'}</span>
              </button>{' '}
              <button
                id="delete-deck"
                type="button"
                className="text-button danger-text"
                aria-label="Delete selected deck"
                hidden={true}
              >
                <span data-lucide="trash2" aria-hidden="true"></span>
                <span>{'Delete'}</span>
              </button>
            </div>
            <form id="deck-form" className="popover-form" hidden={true}>
              <label htmlFor="deck-name">{'Deck name'}</label>
              <div className="inline-form">
                <input id="deck-name" maxLength={60} placeholder="e.g., IELTS, Tech..." required={true} />
                <button type="submit" className="btn-primary">
                  {'Save'}
                </button>{' '}
                <button id="cancel-deck" type="button" className="quiet-button">
                  {'Cancel'}
                </button>
              </div>
            </form>
          </div>
          <nav className="sub-scope-bar" aria-label={ui('Vocabulary view filter')} data-vocabulary-react>
            {vocabularyScopes.map((scope) => (
              <Button
                key={scope}
                variant="ghost"
                size="sm"
                className={filters.scope === scope ? 'scope-pill active' : 'scope-pill'}
                data-vocab-scope={scope}
                aria-pressed={filters.scope === scope}
                rightIcon={
                  <span id={`${scope}-count`} className={scope === 'page' ? 'scope-count accent-count' : 'scope-count'}>
                    {filters.counts[scope]}
                  </span>
                }
                onClick={() => onScope?.(scope)}
              >
                {ui(scopeLabels[scope])}
              </Button>
            ))}
          </nav>
          <div id="scope-view-page" hidden={filters.scope !== 'page'}>
            <section className="site-access-card" aria-labelledby="site-allow-label">
              <label className="site-allow-top" htmlFor="site-toggle">
                <strong id="site-allow-label">{'Always allow on'}</strong>
                <input id="site-toggle" type="checkbox" role="switch" />
              </label>
              <div className="site-allow-bottom">
                <div className="domain-inline">
                  <p id="page-domain" className="muted truncate" role="status">
                    {'Open an HTTP(S) page to scan.'}
                  </p>
                  <button
                    id="refresh-page"
                    type="button"
                    className="mini-icon-btn"
                    aria-label="Rescan current page"
                    title="Rescan page"
                  >
                    <span data-lucide="refreshCw" aria-hidden="true"></span>
                  </button>
                </div>
                <button
                  type="button"
                  id="jump-to-rules"
                  className="rule-jump-link"
                  title="Configure website access rules"
                >
                  <span id="rule-summary-badge">{'Blacklist · 0'}</span>{' '}
                  <span data-lucide="chevronRight" aria-hidden="true"></span>
                </button>
              </div>
            </section>
            <section className="page-words-section" aria-labelledby="site-title">
              <div className="list-section-header">
                <div className="list-title-wrap">
                  <h2 id="site-title">{'Words detected on this page'}</h2>
                </div>
                <button
                  type="button"
                  id="toggle-page-words"
                  className="collapse-link"
                  aria-controls="page-words-body"
                  aria-expanded="true"
                >
                  <span>{'Collapse'}</span>{' '}
                  <span className="chevron-glyph" data-lucide="chevronDown" aria-hidden="true"></span>
                </button>
              </div>
              <div id="page-words-body">
                <ul id="page-words" className="word-list"></ul>
                <div id="page-empty" className="empty-state compact-empty">
                  <p className="empty-title">{'No saved words on this page'}</p>
                  <p className="empty-hint">{'Select any word while reading to save it here.'}</p>
                </div>
              </div>
            </section>
          </div>
          <section
            className="library"
            id="library-section"
            aria-labelledby="library-title"
            hidden={filters.scope === 'page'}
          >
            <div className="list-section-header visually-hidden">
              <h2 id="library-title">{'All saved words'}</h2>
            </div>
            <div className="search-box" data-vocabulary-react>
              <Input
                ref={searchRef}
                id="word-search"
                type="search"
                aria-label={ui('Search saved words')}
                placeholder={ui('Search saved words')}
                value={filters.search}
                leftAddon={<span aria-hidden="true" dangerouslySetInnerHTML={{ __html: lucideIcon('search') }} />}
                onChange={(event) => onSearch?.(event.currentTarget.value)}
              />
            </div>
            <button type="button" id="toggle-word-selection" className="text-button" aria-pressed="false">
              {'Select multiple'}
            </button>
            <div id="batch-action-bar" className="batch-action-bar" hidden={true}>
              <span id="batch-selection-count" role="status"></span>
              <select id="batch-target-deck" aria-label="Move to deck"></select>
              <button type="button" id="batch-move">
                <span data-lucide="folderInput" aria-hidden="true"></span>
                <span>{'Move'}</span>
              </button>
              <button type="button" id="batch-delete">
                <span data-lucide="trash2" aria-hidden="true"></span>
                <span>{'Delete'}</span>
              </button>
            </div>
            <ul id="all-words" className="word-list"></ul>
            <button type="button" id="more-words" className="text-button" hidden={true}>
              {'Load more words'}
            </button>
            <div
              id="library-empty"
              className="empty-state"
              role="status"
              hidden={filters.empty.hidden}
              data-vocabulary-react
            >
              <Text size="sm" weight="semibold" className="empty-title">
                {ui(filters.empty.title)}
              </Text>
              {filters.empty.hint && (
                <Text size="xs" tone="muted" className="empty-hint">
                  {ui(filters.empty.hint)}
                </Text>
              )}
            </div>
          </section>
        </div>
        <div
          className="tab-panel"
          id="practice-tab"
          role="tabpanel"
          aria-labelledby="tab-btn-practice"
          data-panel="practice"
          tabIndex={-1}
          hidden={true}
        >
          <header className="masthead">
            <div>
              <h1 className="panel-heading">{'Practice'}</h1>
              <small id="practice-deck" className="muted">
                {'All decks'}
              </small>
            </div>
            <span className="plan-pill" id="practice-due-pill">
              {'0 due'}
            </span>
          </header>
          <div className="practice-mode-bar" role="group" aria-label="Practice modes">
            <button type="button" className="mode-chip active" data-practice-mode="flashcard" aria-pressed="true">
              {'Flashcard'}
            </button>{' '}
            <button type="button" className="mode-chip" data-practice-mode="cloze" aria-pressed="false">
              {'Fill in the word'}
            </button>{' '}
            <button type="button" className="mode-chip" data-practice-mode="dictation" aria-pressed="false">
              {'Audio Dictation'}
            </button>{' '}
            <button type="button" className="mode-chip" data-practice-mode="reverse" aria-pressed="false">
              {'Reverse Recall'}
            </button>
          </div>
          <div id="practice-stage" className="practice-stage" data-vocabulary-react>
            {stage}
          </div>
        </div>
        <div
          className="tab-panel"
          id="settings-tab"
          role="tabpanel"
          aria-labelledby="tab-btn-settings"
          data-panel="settings"
          tabIndex={-1}
          hidden={true}
        >
          <section className="settings-page" aria-labelledby="settings-title">
            <div id="settings-home-view">
              <header className="masthead settings-masthead">
                <h1 id="settings-title">{'Settings'}</h1>
              </header>
              <div className="menu-group">
                <div className="menu-row" id="account-menu-row">
                  <span className="menu-icon icon-slate" aria-hidden="true">
                    <span data-lucide="user"></span>
                  </span>{' '}
                  <span className="menu-label">{'Sync status'}</span>{' '}
                  <button type="button" id="sync-signin" className="menu-value-link">
                    <span id="sync-status-label">{'Local only'}</span>{' '}
                    <span data-lucide="chevronRight" aria-hidden="true"></span>
                  </button>
                </div>
              </div>
              <p className="menu-section-caption">{'Translation & YouTube Subtitles'}</p>
              <div className="menu-group">
                <button type="button" className="menu-row menu-row-btn" data-open-subview="engines">
                  <span className="menu-icon icon-teal" aria-hidden="true">
                    <span data-lucide="bot"></span>
                  </span>{' '}
                  <span className="menu-label">{'Engines & Subtitles'}</span>{' '}
                  <span className="menu-value">
                    <span id="menu-engine-summary">{'Google'}</span>{' '}
                    <span data-lucide="chevronRight" aria-hidden="true"></span>
                  </span>
                </button>{' '}
                <button type="button" className="menu-row menu-row-btn" data-open-subview="highlights">
                  <span className="menu-icon icon-purple" aria-hidden="true">
                    <span data-lucide="highlighter"></span>
                  </span>{' '}
                  <span className="menu-label">{'Word highlights'}</span>{' '}
                  <span className="menu-value">
                    <span id="menu-highlight-summary">{'Text color'}</span>{' '}
                    <span data-lucide="chevronRight" aria-hidden="true"></span>
                  </span>
                </button>{' '}
                <button type="button" className="menu-row menu-row-btn" data-open-subview="access">
                  <span className="menu-icon icon-blue" aria-hidden="true">
                    <span data-lucide="globe"></span>
                  </span>{' '}
                  <span className="menu-label">{'Website access'}</span>{' '}
                  <span className="menu-value">
                    <span id="menu-access-summary">{'Blacklist · 0'}</span>{' '}
                    <span data-lucide="chevronRight" aria-hidden="true"></span>
                  </span>
                </button>
              </div>
            </div>
            <section
              id="subview-engines"
              className="settings-subview"
              aria-labelledby="engines-subview-title"
              hidden={true}
            >
              <header className="subview-header">
                <button type="button" className="back-btn" data-back-settings="" aria-label="Back to settings">
                  <span data-lucide="chevronLeft" aria-hidden="true"></span>
                </button>
                <h2 id="engines-subview-title">{'Engines & Subtitles'}</h2>
              </header>
              <p className="subview-desc">
                {'Configure translation engines, YouTube playback speed (0.5x–1.5x), and subtitle display.'}
              </p>
              <div className="subview-card">
                <label className="subview-row" htmlFor="panel-translation-engine">
                  <span className="subview-row-left">
                    <strong>{'Web & Lookup Engine'}</strong>
                  </span>
                  <select id="panel-translation-engine" className="subview-select">
                    {engineOptions}
                  </select>
                </label>{' '}
                <label className="subview-row" htmlFor="panel-caption-engine">
                  <span className="subview-row-left">
                    <strong>{'YouTube Caption Engine'}</strong>
                  </span>
                  <select id="panel-caption-engine" className="subview-select">
                    {engineOptions}
                  </select>
                </label>{' '}
                <label className="subview-row" htmlFor="panel-subtitle-mode">
                  <span className="subview-row-left">
                    <strong>{'Subtitle Language Mode'}</strong>
                  </span>
                  <select id="panel-subtitle-mode" className="subview-select">
                    <option value="bilingual">{'Bilingual (2 lines)'}</option>
                    <option value="multilingual" hidden disabled>
                      {'Multilingual (3 lines)'}
                    </option>
                    <option value="original">{'Original only'}</option>
                    <option value="target">{'Translation only'}</option>
                    <option value="blur">{'Blur translation'}</option>
                  </select>
                </label>{' '}
                <label className="subview-row" htmlFor="panel-subtitle-speed">
                  <span className="subview-row-left">
                    <strong>{'YouTube Playback Speed'}</strong>
                  </span>
                  <select id="panel-subtitle-speed" className="subview-select">
                    {SUBTITLE_SPEED_OPTIONS.map((speed) => (
                      <option key={speed} value={speed}>
                        {speedLabels[speed]}
                      </option>
                    ))}
                  </select>
                </label>{' '}
                <label className="subview-row" htmlFor="panel-subtitle-secondary-language" hidden>
                  <span className="subview-row-left">
                    <strong>{'Additional subtitle language'}</strong>
                  </span>
                  <select id="panel-subtitle-secondary-language" className="subview-select">
                    {SELECTABLE_LANGUAGES.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>
            <section
              id="subview-highlights"
              className="settings-subview"
              aria-labelledby="highlight-title"
              hidden={true}
            >
              <header className="subview-header">
                <button type="button" className="back-btn" data-back-settings="" aria-label="Back to settings">
                  <span data-lucide="chevronLeft" aria-hidden="true"></span>
                </button>
                <h2 id="highlight-title">{'Word highlights'}</h2>
              </header>
              <p className="subview-desc">
                {'Automatically spot unfamiliar words and customize how saved words appear on webpages.'}
              </p>
              <div className="subview-card">
                <label className="subview-row" htmlFor="new-words-enabled">
                  <span className="subview-row-left">
                    <span className="menu-icon icon-purple" aria-hidden="true">
                      <span data-lucide="highlighter"></span>
                    </span>{' '}
                    <span className="highlight-settings-copy">
                      <strong>{'Suggest new words'}</strong>
                      <small>Suggestions currently use English words of eight letters or more.</small>
                    </span>
                  </span>
                  <input id="new-words-enabled" type="checkbox" role="switch" />
                </label>{' '}
                <label className="subview-row" id="highlight-color-row" htmlFor="highlight-color">
                  <span className="subview-row-left">
                    <span className="menu-icon icon-amber" aria-hidden="true">
                      <span data-lucide="palette"></span>
                    </span>{' '}
                    <strong>{'Highlight color'}</strong>
                  </span>
                  <input id="highlight-color" type="color" defaultValue="#e7853d" />
                </label>
              </div>
              <div className="preview-card preview" id="highlight-preview" aria-live="polite">
                <span className="eyebrow">{'LIVE PREVIEW'}</span>
                <p>
                  {' A '}
                  <mark id="style-preview" data-style="text-color">
                    {'subtle'}
                  </mark>
                  {' change in meaning. '}
                </p>
                <small id="highlight-preview-note" hidden={true}>
                  {'Preview text adjusted for contrast. Your chosen color stays the same.'}
                </small>
              </div>
              <fieldset className="style-options">
                <legend className="subview-section-title">{'Appearance style'}</legend>
                <div className="chip-grid">
                  <label className="chip-option radio-option">
                    <input type="radio" name="highlight-style" defaultValue="annotation" />
                    <span>{'Marker'}</span>
                  </label>{' '}
                  <label className="chip-option radio-option">
                    <input type="radio" name="highlight-style" defaultValue="color" />
                    <span>{'Color'}</span>
                  </label>{' '}
                  <label className="chip-option radio-option">
                    <input type="radio" name="highlight-style" defaultValue="text-color" defaultChecked={true} />
                    <span>{'Text color'}</span>
                  </label>{' '}
                  <label className="chip-option radio-option">
                    <input type="radio" name="highlight-style" defaultValue="opacity" />
                    <span>{'Soft'}</span>
                  </label>{' '}
                  <label className="chip-option radio-option">
                    <input type="radio" name="highlight-style" defaultValue="underline" />
                    <span>{'Underline'}</span>
                  </label>{' '}
                  <label className="chip-option radio-option">
                    <input type="radio" name="highlight-style" defaultValue="bold" />
                    <span>{'Bold'}</span>
                  </label>
                </div>
              </fieldset>
            </section>
            <section
              id="subview-access"
              className="settings-subview"
              aria-labelledby="website-access-title"
              hidden={true}
            >
              <header className="subview-header">
                <button type="button" className="back-btn" data-back-settings="" aria-label="Back to settings">
                  <span data-lucide="chevronLeft" aria-hidden="true"></span>
                </button>
                <h2 id="website-access-title">{'Website access'}</h2>
              </header>
              <p className="subview-desc">
                {
                  'Choose where VocaMori can highlight words and translate selections. Blocked sites also disable word cards.'
                }
              </p>
              <fieldset className="rule-mode">
                <legend className="subview-section-title">{'Reading tools'}</legend>
                <div className="subview-card">
                  <label className="vocamori-radio-row">
                    <span className="vocamori-radio-text">
                      <strong id="blacklist-label">{'Blacklist (0)'}</strong>{' '}
                      <small>{'Works on all sites except blocked domains'}</small>
                    </span>
                    <input type="radio" name="site-mode" defaultValue="blacklist" defaultChecked={true} />
                  </label>{' '}
                  <label className="vocamori-radio-row">
                    <span className="vocamori-radio-text">
                      <strong id="whitelist-label">{'Whitelist (0)'}</strong>{' '}
                      <small>{'Works only on domains listed below'}</small>
                    </span>
                    <input type="radio" name="site-mode" defaultValue="whitelist" />
                  </label>
                </div>
              </fieldset>
              <form id="domain-form" className="domain-form">
                <label htmlFor="domain-input" className="visually-hidden">
                  {'Website domain'}
                </label>
                <div className="inline-form">
                  <input id="domain-input" placeholder="Enter domain (e.g. example.com)" required={true} />
                  <button type="submit" className="btn-primary">
                    {'Add'}
                  </button>
                </div>
              </form>
              <div className="domain-box">
                <ul id="domain-list" className="domain-list" aria-label="Configured websites"></ul>
                <div id="domain-empty" className="domain-empty">
                  <span className="domain-empty-icon" aria-hidden="true">
                    <span data-lucide="link"></span>
                  </span>
                  <p>{'No websites configured yet'}</p>
                </div>
              </div>
            </section>
          </section>
        </div>
      </main>
      <aside className="side-rail top-nav" aria-label="Sidebar navigation">
        <button type="button" className="rail-close" aria-label="Close vocabulary panel" title="Close panel">
          <span data-lucide="x" aria-hidden="true"></span>
        </button>
        <div className="rail-nav" role="tablist" aria-label="Sidebar navigation" aria-orientation="vertical">
          <button
            className="rail-button active"
            type="button"
            role="tab"
            id="tab-btn-vocab"
            data-tab="vocabulary"
            aria-controls="vocabulary-tab"
            aria-selected="true"
            tabIndex={0}
            title="Vocabulary &amp; Page"
          >
            <span data-lucide="bookOpen" aria-hidden="true"></span>
            <span className="rail-label">{'Word shelf'}</span>
          </button>{' '}
          <button
            className="rail-button"
            type="button"
            role="tab"
            id="tab-btn-practice"
            data-tab="practice"
            aria-controls="practice-tab"
            aria-selected="false"
            tabIndex={-1}
            title="Flashcards &amp; Active Recall"
          >
            <span data-lucide="graduationCap" aria-hidden="true"></span>
            <span className="rail-label">{'Practice'}</span>
          </button>{' '}
          <button
            className="rail-button"
            type="button"
            role="tab"
            id="tab-btn-settings"
            data-tab="settings"
            aria-controls="settings-tab"
            aria-selected="false"
            tabIndex={-1}
            title="Settings"
          >
            <span data-lucide="settings" aria-hidden="true"></span>
            <span className="rail-label">{'Settings'}</span>
          </button>
        </div>
        <div className="rail-shortcuts" aria-label="Quick shortcuts">
          <button
            type="button"
            className="rail-shortcut-btn"
            id="rail-open-highlights"
            title="Word highlight styles"
            aria-label="Word highlight styles"
          >
            <span data-lucide="highlighter" aria-hidden="true"></span>
          </button>{' '}
          <button
            type="button"
            className="rail-shortcut-btn"
            id="rail-open-access"
            title="Website access rules"
            aria-label="Website access rules"
          >
            <span data-lucide="globe" aria-hidden="true"></span>
          </button>
        </div>
      </aside>
    </div>
  );
}
