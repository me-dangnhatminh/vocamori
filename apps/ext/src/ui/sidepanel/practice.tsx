import { type ReactNode } from 'react';
import {
  REVIEW_GRADES,
  REVIEW_GRADE_LABELS,
  translateFixedUi,
  type ReviewGrade,
  type SavedWord,
  type SrsRecord,
  type UiLanguage,
} from '@vocamori/shared';
import { selectSidePanelPracticeQueue } from '../../features/practice/queue';
import { PracticeCard, type PracticeMode, type PracticeLookup } from './PracticeCard';

interface PracticeDependencies extends PracticeLookup {
  getWords(): SavedWord[];
  getWordLoadState(): 'loading' | 'ready' | 'error';
  getDeck(): string;
  getKnownWords(): string[];
  getLanguage(): UiLanguage;
  getOwner(): string | null;
  review(
    word: SavedWord,
    grade: ReviewGrade,
    owner: string | null,
  ): Promise<{ ok?: boolean; srs?: SrsRecord; pending?: boolean; error?: string }>;
  renderWords(): void;
  onStage(stage: ReactNode, focus?: boolean): void;
  openLibrary(): void;
}

interface Result {
  word: string;
  grade: ReviewGrade;
  dueAt?: number;
  pending: boolean;
}

function Summary({
  results,
  language,
  restart,
  openLibrary,
}: {
  results: Result[];
  language: UiLanguage;
  restart(): void;
  openLibrary(): void;
}) {
  const ui = (label: string) => translateFixedUi(label, language);
  const vi = language === 'vi';
  const difficult = results.filter(({ grade }) => grade === 'again' || grade === 'hard');
  const pending = results.filter((result) => result.pending).length;
  const date = new Intl.DateTimeFormat(vi ? 'vi-VN' : 'en-US', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <section className="srs-card srs-summary">
      <h2 className="empty-title" tabIndex={-1}>
        {ui('Practice complete!')}
      </h2>
      <p>
        {vi ? `Đã ôn ${results.length} thẻ` : `${results.length} ${results.length === 1 ? 'card' : 'cards'} reviewed`}
      </p>
      <dl className="srs-grade-bar">
        {REVIEW_GRADES.map((grade) => (
          <div key={grade} className={`grade-${grade}`}>
            <dt>{ui(REVIEW_GRADE_LABELS[grade])}</dt>
            <dd>{results.filter((result) => result.grade === grade).length}</dd>
          </div>
        ))}
      </dl>
      {pending > 0 && (
        <p role="status">
          {vi
            ? `${pending} lượt ôn đã lưu trên máy khi chưa đồng bộ được.`
            : `${pending} saved locally while sync was unavailable.`}
        </p>
      )}
      {difficult.length > 0 && (
        <details>
          <summary>
            {vi ? 'Từ cần luyện thêm' : 'Words to revisit'} ({difficult.length})
          </summary>
          <ul>
            {difficult.map(({ word, dueAt }, index) => (
              <li key={index}>
                <strong>{word}</strong>
                {dueAt && (
                  <small>
                    {ui('Next review')} · {date.format(dueAt)}
                  </small>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <button type="button" className="srs-reveal-btn" onClick={restart}>
        {ui('Start another session')}
      </button>
      <button type="button" className="text-button" onClick={openLibrary}>
        {ui('Word shelf')}
      </button>
    </section>
  );
}

export function mountPractice(deps: PracticeDependencies) {
  let mode: PracticeMode = 'flashcard';
  let generation = 0;
  let queue: SavedWord[] = [];
  let results: Result[] = [];
  let started = false;
  let owner: string | null = null;
  let deck = '';
  let grading = false;
  let failure = false;
  const listeners = new AbortController();
  const visible = () => document.getElementById('practice-tab')?.hidden === false;
  const chips = document.querySelectorAll<HTMLButtonElement>('[data-practice-mode]');
  const stage = document.getElementById('practice-stage')!;

  function start(focus = false) {
    generation++;
    started = true;
    owner = deps.getOwner();
    deck = deps.getDeck();
    queue = selectSidePanelPracticeQueue(deps.getWords(), deck, deps.getKnownWords());
    results = [];
    grading = failure = false;
    render(focus);
  }

  chips.forEach((chip) =>
    chip.addEventListener(
      'click',
      () => {
        if (grading || !started || chip.dataset.practiceMode === mode) return;
        mode = chip.dataset.practiceMode as PracticeMode;
        render(true);
      },
      { signal: listeners.signal },
    ),
  );

  function render(focus = false) {
    const language = deps.getLanguage();
    const ui = (text: string) => translateFixedUi(text, language);
    const index = results.length;
    const entry = queue[index];
    for (const chip of chips) {
      const active = mode === chip.dataset.practiceMode;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
      chip.disabled = grading;
    }
    document.querySelector<HTMLElement>('.practice-mode-bar')!.hidden = !entry;
    if (!queue.length) {
      const state = deps.getWordLoadState();
      const hasWords = deps.getWords().length > 0;
      const title =
        state === 'loading'
          ? 'Loading saved words…'
          : state === 'error' && !hasWords
            ? 'Saved words could not load.'
            : hasWords
              ? 'No words ready to review here'
              : 'Save words to start practicing';
      deps.onStage(
        <div className="empty-state">
          <p className="empty-title" tabIndex={-1}>
            {ui(title)}
          </p>
          {state === 'ready' && (
            <p className="empty-hint">
              {ui(
                hasWords
                  ? 'Choose another deck or come back when a review is due.'
                  : 'Select a word on a webpage, then choose Save.',
              )}
            </p>
          )}
          <button type="button" className="text-button" onClick={deps.openLibrary}>
            {ui('Word shelf')}
          </button>
        </div>,
        focus,
      );
      return;
    }
    if (!entry) {
      deps.onStage(
        <Summary language={language} results={results} restart={() => start(true)} openLibrary={deps.openLibrary} />,
        focus,
      );
      return;
    }
    const version = generation;
    const current = () => version === generation && started && index === results.length && owner === deps.getOwner();
    async function grade(value: ReviewGrade) {
      if (!entry || grading || !current() || !visible()) return;
      grading = true;
      failure = false;
      render();
      try {
        const response = await deps.review(entry, value, owner);
        if (!current()) return;
        if (!response.ok) throw new Error('Review unavailable');
        if (response.srs) entry.srs = response.srs;
        results.push({ word: entry.word, grade: value, dueAt: response.srs?.dueAt, pending: !!response.pending });
      } catch {
        if (!current()) return;
        failure = true;
      }
      grading = false;
      if (!failure) deps.renderWords();
      render(
        !failure &&
          visible() &&
          (document.activeElement === document.body ||
            stage.contains(document.activeElement) ||
            document.activeElement?.id === 'practice-tab'),
      );
    }
    deps.onStage(
      <PracticeCard
        key={`${version}-${index}`}
        entry={entry}
        mode={mode}
        index={index}
        total={queue.length}
        language={language}
        services={deps}
        isCurrent={current}
        grade={grade}
        grading={grading}
        failure={failure}
        pending={results.at(-1)?.pending ?? false}
      />,
      focus,
    );
  }

  function reset() {
    generation++;
    started = grading = failure = false;
    results = [];
    queue = [];
    deps.onStage(null);
  }
  return {
    inProgress() {
      return started && results.length < queue.length && deck === deps.getDeck() && owner === deps.getOwner();
    },
    activate() {
      if (!started || !queue.length || owner !== deps.getOwner() || deck !== deps.getDeck()) start();
    },
    refreshEmptySession() {
      if (visible() && (!queue.length || owner !== deps.getOwner() || deck !== deps.getDeck())) start();
    },
    invalidate: reset,
    localize() {
      if (started) render();
    },
    reset,
    dispose() {
      generation++;
      listeners.abort();
    },
  };
}
