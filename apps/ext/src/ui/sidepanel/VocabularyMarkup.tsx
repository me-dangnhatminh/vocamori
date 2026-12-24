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
  voiceSettings?: ReactNode;
  stage?: ReactNode;
  filters?: VocabularyFilters;
  searchRef?: Ref<HTMLInputElement>;
  onSearch?: (search: string) => void;
  onScope?: (scope: VocabularyScope) => void;
}

export function VocabularyMarkup({
  stage,
  voiceSettings,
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
        <dialog id="change-session" className="confirm-deck-dialog" aria-labelledby="switch-title">
          <h2 id="switch-title">Change session?</h2>
          <p>Keep this session paused or end it. Your ratings are saved.</p>
          <form method="dialog">
            <button value="cancel">Cancel</button>
            <button id="pause-session" value="pause">
              Pause and switch
            </button>
            <button value="end">End and switch</button>
          </form>
        </dialog>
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
          <details id="shelf-tools">
            <summary>
              <img src="vocamori-logo-horizontal.svg" alt="VocaMori" className="brand" />
              <span>{'Notes & tools'}</span>
            </summary>
            <div className="deck-manage-strip">
              <div className="deck-actions">
                {' '}
                <button type="button" id="export-words-btn" className="text-button" title="Export vocabulary as CSV">
                  <span data-lucide="download" aria-hidden="true"></span>
                  <span>{'Export CSV'}</span>
                </button>{' '}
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
            <div className="library-links">
              <details id="reading-history">
                <summary>Reading notes & history</summary>
              </details>
              <button type="button" className="text-button" id="open-sentences">
                Saved sentences on Web
              </button>
              <button type="button" id="open-lookup" className="text-button">
                Quick Lookup
              </button>
            </div>
          </details>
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
            <div className="shelf-search">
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
            </div>
            <button type="button" className="text-button" id="practice-filtered" hidden>
              Practice results
            </button>
            <button type="button" className="text-button" id="clear-search" hidden>
              Clear search
            </button>
            <div id="batch-action-bar" className="batch-action-bar" hidden={true}>
              <span id="batch-selection-count" role="status"></span>
              <button id="practice-selected" type="button" className="text-button">
                Practice selected
              </button>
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
            <button type="button" id="more-words" aria-controls="all-words" className="text-button" hidden={true}>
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
          <div className="practice-tools">
            <details className="session-options" id="session-options">
              <summary>
                <span>{'Deck & session'}</span>
                <small id="practice-deck">{'All decks'}</small>
              </summary>
              <form id="session-form">
                <label>
                  Practice Deck
                  <select id="practice-picker" />
                </label>
                <label>
                  Practice scope
                  <select id="practice-scope">
                    <option value="auto">Due and new first</option>
                    <option value="due">Due Only</option>
                    <option value="extra">Extra practice</option>
                  </select>
                </label>
                <label>
                  Session size
                  <select id="session-size">
                    <option value="">All eligible cards</option>
                    <option value="5">5</option>
                    <option value="10">10</option>
                    <option value="20">20</option>
                    <option value="custom">Custom size</option>
                  </select>
                </label>
                <input
                  hidden
                  disabled
                  id="session-limit"
                  type="number"
                  aria-label="Session size"
                  min="1"
                  max="500"
                  required
                  defaultValue={10}
                />
                <p id="session-preview" role="status" />
                <button className="btn-primary" id="session-start" type="submit">
                  Start session
                </button>
              </form>
            </details>
            <div className="practice-meta">
              <span id="practice-due-pill">{'0 due'}</span>
              <div id="practice-actions" className="practice-actions" />
            </div>
          </div>
          <button type="button" className="text-button" id="resume-session" hidden>
            Resume paused session
          </button>
          <p id="practice-notice" className="muted" role="status" />
          <div className="practice-mode-bar" role="group" aria-label="Practice modes">
            <button type="button" className="mode-chip active" data-practice-mode="flashcard" aria-pressed="true">
              {'Flashcard'}
            </button>{' '}
            <button
              type="button"
              className="mode-chip"
              data-practice-mode="cloze"
              title="Fill in the word"
              aria-pressed="false"
            >
              {'Fill in'}
            </button>{' '}
            <button
              type="button"
              className="mode-chip"
              data-practice-mode="dictation"
              title="Audio Dictation"
              aria-pressed="false"
            >
              {'Dictation'}
            </button>{' '}
            <button
              type="button"
              className="mode-chip"
              data-practice-mode="reverse"
              title="Reverse Recall"
              aria-pressed="false"
            >
              {'Reverse'}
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
            <p id="settings-feedback" role="status" hidden></p>
            <div id="settings-home-view">
              <header className="masthead settings-masthead">
                <h1 id="settings-title">{'Settings'}</h1>
              </header>
              <div className="menu-group">
                <button type="button" className="menu-row menu-row-btn" data-open-subview="account">
                  <span className="menu-icon icon-teal" aria-hidden="true">
                    <span data-lucide="user"></span>
                  </span>
                  <span className="menu-label">Account & sync</span>
                  <span className="menu-value">
                    <span id="sync-status-label">Local only</span>
                    <span data-lucide="chevronRight" aria-hidden="true"></span>
                  </span>
                </button>
                <button type="button" className="menu-row menu-row-btn" data-open-subview="languages">
                  <span className="menu-icon icon-teal" aria-hidden="true">
                    <span data-lucide="languages"></span>
                  </span>
                  <span className="menu-label">Language & translation</span>
                  <span className="menu-value">
                    <span data-lucide="chevronRight" aria-hidden="true"></span>
                  </span>
                </button>
                <button type="button" className="menu-row menu-row-btn" data-open-subview="voice">
                  <span className="menu-icon icon-teal" aria-hidden="true">
                    <span data-lucide="volume2"></span>
                  </span>
                  <span className="menu-label">Voice &amp; pronunciation</span>
                  <span className="menu-value">
                    <span id="menu-voice-summary"></span>
                    <span data-lucide="chevronRight" aria-hidden="true"></span>
                  </span>
                </button>
                <button type="button" className="menu-row menu-row-btn" data-open-subview="reading">
                  <span className="menu-icon icon-teal" aria-hidden="true">
                    <span data-lucide="bookOpen"></span>
                  </span>
                  <span className="menu-label">Reading & selection</span>
                  <span className="menu-value">
                    <span data-lucide="chevronRight" aria-hidden="true"></span>
                  </span>
                </button>
                <button type="button" className="menu-row menu-row-btn" data-open-subview="engines">
                  <span className="menu-icon icon-teal" aria-hidden="true">
                    <span data-lucide="bot"></span>
                  </span>{' '}
                  <span className="menu-label">{'YouTube settings'}</span>{' '}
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
            <section className="settings-subview" id="subview-account" hidden aria-labelledby="account-title">
              <header className="subview-header">
                <button type="button" className="back-btn" data-back-settings="" aria-label="Back to settings">
                  <span data-lucide="chevronLeft" aria-hidden="true" />
                </button>
                <h2 id="account-title">Account & sync</h2>
              </header>
              <div className="subview-card">
                <div className="details-body">
                  <div id="signed-out">
                    <p>{'Sign in to keep your words and preferences synced across devices.'}</p>
                    <form id="auth-form">
                      <label className="auth-field">
                        {'Email'}
                        <input aria-label="Email" id="email" type="email" autoComplete="email" required={true} />
                      </label>
                      <label className="auth-field">
                        <span>
                          {'Password'} <span id="password-hint">{'(min. 6 chars)'}</span>
                        </span>
                        <input
                          aria-label="Password"
                          aria-describedby="password-hint"
                          id="password"
                          type="password"
                          autoComplete="current-password"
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
                <button type="button" className="text-button" id="account-errors" hidden>
                  Sync errors
                </button>
              </div>
            </section>
            <section className="settings-subview" id="subview-languages" hidden aria-labelledby="languages-title">
              <header className="subview-header">
                <button type="button" className="back-btn" data-back-settings="" aria-label="Back to settings">
                  <span data-lucide="chevronLeft" aria-hidden="true" />
                </button>
                <h2 id="languages-title">Language & translation</h2>
              </header>
              <div className="subview-card">
                <label className="subview-row">
                  <strong>Interface language</strong>
                  <select id="uiLanguage" className="subview-select" data-setting="uiLanguage">
                    <option value="en">English</option>
                    <option value="vi">Vietnamese</option>
                  </select>
                </label>
                <label className="subview-row">
                  <strong>Learning</strong>
                  <select id="sourceLanguage" className="subview-select" data-setting="sourceLanguage">
                    <option value="en">English</option>
                    <option value="vi">Vietnamese</option>
                  </select>
                </label>
                <label className="subview-row">
                  <strong>Translate to</strong>
                  <select id="targetLanguage" className="subview-select" data-setting="targetLanguage">
                    <option value="en">English</option>
                    <option value="vi">Vietnamese</option>
                  </select>
                </label>
                <label className="subview-row" htmlFor="panel-translation-engine">
                  <span className="subview-row-left">
                    <strong>{'Web & Lookup Engine'}</strong>
                  </span>
                  <select id="panel-translation-engine" className="subview-select">
                    {engineOptions}
                  </select>
                </label>{' '}
                <label className="subview-row">
                  <strong>Default save Deck</strong>
                  <select className="subview-select" id="save-destination" />
                </label>
              </div>
            </section>
            <section className="settings-subview" id="subview-voice" hidden aria-labelledby="voice-title">
              <header className="subview-header">
                <button type="button" className="back-btn" data-back-settings="" aria-label="Back to settings">
                  <span data-lucide="chevronLeft" aria-hidden="true" />
                </button>
                <h2 id="voice-title">Voice &amp; pronunciation</h2>
              </header>
              <div data-vocabulary-react>{voiceSettings}</div>
            </section>
            <section className="settings-subview" id="subview-reading" hidden aria-labelledby="reading-title">
              <header className="subview-header">
                <button type="button" className="back-btn" data-back-settings="" aria-label="Back to settings">
                  <span data-lucide="chevronLeft" aria-hidden="true" />
                </button>
                <h2 id="reading-title">Reading & selection</h2>
              </header>
              <div className="subview-card">
                <label className="subview-row">
                  <strong>Translate selections</strong>
                  <select id="selection-mode" className="subview-select" data-setting="selection-mode">
                    <option value="manual">Manual</option>
                    <option value="smart">Auto · phrases</option>
                    <option value="instant">Auto · all text</option>
                  </select>
                </label>
                <small>Press Alt + Shift + T</small>
                <label className="subview-row">
                  <strong>Hover translations</strong>
                  <input
                    type="checkbox"
                    role="switch"
                    id="savedWordHoverTranslation"
                    data-setting="savedWordHoverTranslation"
                  />
                </label>
                <label className="subview-row">
                  <strong>Detect reading language</strong>
                  <input type="checkbox" role="switch" id="detectReadingSource" data-setting="detectReadingSource" />
                </label>
                <label className="subview-row">
                  <strong>Explanation level</strong>
                  <select id="readingLevel" className="subview-select" data-setting="readingLevel">
                    {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="text-button" type="button" id="open-reading">
                  Reading notes & history
                </button>
              </div>
            </section>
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
                <h2 id="engines-subview-title">{'YouTube settings'}</h2>
              </header>
              <p className="subview-desc">{'Defaults for future videos. You can also adjust these in the player.'}</p>
              <div className="subview-card">
                <label className="subview-row">
                  <strong>Enable VocaMori on YouTube</strong>
                  <input type="checkbox" role="switch" id="enabled" data-setting="enabled" />
                </label>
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
                <label className="subview-row">
                  <strong>Pause after each line</strong>
                  <input type="checkbox" role="switch" id="autoPauseSubtitle" data-setting="autoPauseSubtitle" />
                </label>
                <label className="subview-row">
                  <strong>Lesson theme</strong>
                  <select id="youtubeTheme" className="subview-select" data-setting="youtubeTheme">
                    <option value="auto">Automatic</option>
                    <option value="light">Light theme</option>
                    <option value="dark">Dark theme</option>
                  </select>
                </label>
                <label className="subview-row">
                  <strong>Caption size</strong>
                  <select id="subtitleFontSize" className="subview-select" data-setting="subtitleFontSize">
                    <option value="sm">Small</option>
                    <option value="md">Medium</option>
                    <option value="lg">Large</option>
                  </select>
                </label>
                <label className="subview-row">
                  <strong>Quick lookup</strong>
                  <select id="youtubeHover" className="subview-select" data-setting="youtubeHover">
                    <option value="off">Click only</option>
                    <option value="saved">Saved words</option>
                    <option value="all">All words</option>
                  </select>
                </label>
                <label className="subview-row">
                  <strong>Pause on hover</strong>
                  <input type="checkbox" role="switch" id="youtubePause" data-setting="youtubePause" />
                </label>
                <label className="subview-row">
                  <strong>Mark saved words</strong>
                  <input type="checkbox" role="switch" id="youtubeHighlights" data-setting="youtubeHighlights" />
                </label>
                <label className="subview-row">
                  <strong>Include word forms</strong>
                  <input type="checkbox" role="switch" id="youtubeForms" data-setting="youtubeForms" />
                </label>
                <label className="subview-row">
                  <strong>Include phrases</strong>
                  <input type="checkbox" role="switch" id="youtubePhrases" data-setting="youtubePhrases" />
                </label>
                <label className="subview-row">
                  <strong>Translate ahead</strong>
                  <input type="checkbox" role="switch" id="youtubeBuffer" data-setting="youtubeBuffer" />
                </label>
                <label className="subview-row">
                  <strong>Dictation word boxes</strong>
                  <input
                    type="checkbox"
                    role="switch"
                    id="youtubeDictationBoxes"
                    data-setting="youtubeDictationBoxes"
                  />
                </label>
                <label className="subview-row">
                  <strong>Strict dictation</strong>
                  <input
                    type="checkbox"
                    role="switch"
                    id="youtubeDictationStrict"
                    data-setting="youtubeDictationStrict"
                  />
                </label>
                <label className="subview-row">
                  <strong>Dictation sounds</strong>
                  <input
                    type="checkbox"
                    role="switch"
                    id="youtubeDictationSound"
                    data-setting="youtubeDictationSound"
                  />
                </label>
                <label className="subview-row">
                  <strong>Show dictation translation</strong>
                  <input
                    type="checkbox"
                    role="switch"
                    id="youtubeDictationTranslation"
                    data-setting="youtubeDictationTranslation"
                  />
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
      </aside>
    </div>
  );
}
