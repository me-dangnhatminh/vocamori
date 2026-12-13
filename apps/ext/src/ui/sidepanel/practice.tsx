import { ReviewGradeControls } from '@lingora/learning-ui/practice';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { WordLookup } from '../../features/dictionary/client';
import {
  deckOf,
  REVIEW_GRADE_LABELS,
  reviewInterval,
  errorMessage,
  maskWordInContext,
  t,
  translateFixedUi,
  wordKey as key,
  type SavedWord,
  type ReviewGrade,
  type SrsRecord,
  type UiLanguage,
} from '@lingora/shared';
import { selectSidePanelPracticeQueue } from '../../features/practice/queue';
import { lucideIcon } from '../icons';

interface PracticeDependencies {
  getWords(): SavedWord[];
  getWordLoadState(): 'loading' | 'ready' | 'error';
  getDeck(): string;
  getKnownWords(): string[];
  getLanguage(): UiLanguage;
  lookupCache: Map<string, WordLookup>;
  lookupKey(word: SavedWord): string;
  lookup(word: SavedWord): Promise<WordLookup>;
  review(word: SavedWord, grade: ReviewGrade): Promise<{ ok?: boolean; srs?: SrsRecord; error?: string }>;
  speak(word: string, result: WordLookup | undefined, sourceLanguage?: string): void;
  renderWords(): void;
  setStatus(message: string): void;
}

export function mountPractice({
  getWords,
  getWordLoadState,
  getDeck,
  getKnownWords,
  getLanguage,
  lookupCache,
  lookupKey,
  lookup,
  review,
  speak,
  renderWords,
  setStatus,
}: PracticeDependencies) {
  let practiceMode = 'flashcard';
  let practiceIndex = 0;
  let practiceQueue: SavedWord[] = [];
  let practiceRevealed = false;
  let practiceStarted = false;
  let grading = false;
  let disposed = false;
  let gradeRoot: Root | null = null;
  let renderGrades: (() => void) | undefined;
  const listeners = new AbortController();
  const ui = (text: string) => translateFixedUi(text, getLanguage());
  const isVisible = () => document.getElementById('practice-tab')?.hidden === false;

  document.querySelectorAll<HTMLElement>('[data-practice-mode]').forEach((btn) => {
    const onMode = () => {
      if (grading || btn.dataset.practiceMode === practiceMode) return;
      practiceMode = btn.dataset.practiceMode || 'flashcard';
      practiceRevealed = false;
      document.querySelectorAll<HTMLElement>('[data-practice-mode]').forEach((chip) => {
        const active = chip.dataset.practiceMode === practiceMode;
        chip.classList.toggle('active', active);
        chip.setAttribute('aria-pressed', String(active));
      });
      renderPracticeStage();
    };
    btn.addEventListener('click', onMode, { signal: listeners.signal });
  });

  function startPractice() {
    practiceStarted = true;
    practiceQueue = selectSidePanelPracticeQueue(getWords(), getDeck(), getKnownWords());
    practiceIndex = 0;
    practiceRevealed = false;
  }

  function renderPracticeStage(focus = false) {
    const stage = document.getElementById('practice-stage');
    if (!stage) return;
    gradeRoot?.unmount();
    gradeRoot = null;
    renderGrades = undefined;
    stage.replaceChildren();
    const activePool = practiceQueue;
    const words = getWords();
    const wordLoadState = getWordLoadState();
    if (!activePool.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const title = document.createElement('p');
      title.className = 'empty-title';
      title.tabIndex = -1;
      title.textContent = ui(
        wordLoadState === 'loading'
          ? 'Loading saved words…'
          : wordLoadState === 'error' && !words.length
            ? 'Saved words could not load.'
            : words.length
              ? 'No words ready to review here'
              : 'Save words to start practicing',
      );
      const hint = document.createElement('p');
      hint.className = 'empty-hint';
      hint.textContent =
        wordLoadState === 'ready'
          ? ui(
              words.length
                ? 'Choose another deck or come back when a review is due.'
                : 'Select a word on a webpage, then choose Save.',
            )
          : '';
      empty.append(title, hint);
      stage.append(empty);
      if (focus) title.focus();
      return;
    }
    if (practiceIndex >= activePool.length) {
      const complete = document.createElement('div');
      complete.className = 'empty-state';
      const title = document.createElement('p');
      title.className = 'empty-title';
      title.tabIndex = -1;
      title.textContent = ui('Practice complete!');
      const restart = document.createElement('button');
      restart.type = 'button';
      restart.className = 'text-button';
      restart.textContent = ui('Start another session');
      restart.addEventListener('click', () => {
        startPractice();
        renderPracticeStage(true);
      });
      complete.append(title, restart);
      stage.append(complete);
      if (focus) title.focus();
      return;
    }
    const current = activePool[practiceIndex]!;
    const cacheKey = lookupKey(current);
    const cached = lookupCache.get(cacheKey);

    const card = document.createElement('div');
    card.className = 'srs-card';

    const meta = document.createElement('div');
    meta.className = 'srs-meta';
    meta.tabIndex = -1;
    if (focus)
      requestAnimationFrame(() => {
        if (meta.isConnected) meta.focus();
      });
    const stepText = document.createElement('span');
    stepText.textContent = t(getLanguage(), 'cardPosition', { current: practiceIndex + 1, total: activePool.length });
    const deckBadge = document.createElement('span');
    deckBadge.className = 'plan-pill';
    deckBadge.textContent = deckOf(current);
    meta.append(stepText, deckBadge);
    card.append(meta);

    if (practiceMode === 'flashcard') {
      const wordTitle = document.createElement('h2');
      wordTitle.className = 'srs-word';
      wordTitle.textContent = current.word;
      const audioBtn = document.createElement('button');
      audioBtn.type = 'button';
      audioBtn.className = 'text-button';
      audioBtn.innerHTML = `${lucideIcon('volume2')} ${ui('Listen pronunciation')}`;
      audioBtn.addEventListener('click', () => speak(current.word, cached, current.sourceLanguage));
      card.append(wordTitle, audioBtn);

      if (current.context) {
        const ctx = document.createElement('p');
        ctx.className = 'srs-context';
        ctx.textContent = `“${current.context}”`;
        card.append(ctx);
      }

      if (!practiceRevealed) {
        const revealBtn = document.createElement('button');
        revealBtn.type = 'button';
        revealBtn.className = 'srs-reveal-btn';
        revealBtn.textContent = ui('Show meaning');
        revealBtn.addEventListener('click', async () => {
          revealBtn.disabled = true;
          if (!current.translation && !lookupCache.has(cacheKey)) {
            revealBtn.textContent = ui('Loading meaning…');
            try {
              const res = await lookup(current);
              if (disposed || !revealBtn.isConnected) return;
              if (cacheKey !== lookupKey(current)) {
                revealBtn.disabled = false;
                revealBtn.textContent = ui('Show meaning');
                return;
              }
              lookupCache.set(cacheKey, res);
            } catch {}
          }
          if (disposed || !revealBtn.isConnected) return;
          practiceRevealed = true;
          renderPracticeStage();
          stage.querySelector<HTMLElement>('.srs-answer')?.focus();
        });
        card.append(revealBtn);
      } else {
        const answerBox = document.createElement('div');
        answerBox.className = 'srs-answer';
        answerBox.tabIndex = -1;
        const trans = document.createElement('strong');
        trans.textContent = current.translation || cached?.translation || ui('Meaning unavailable');
        answerBox.append(trans);
        if (cached?.definitions?.[0]?.definition) {
          const def = document.createElement('p');
          def.textContent = cached.definitions[0].definition;
          answerBox.append(def);
        }
        card.append(answerBox, buildGradeBar(current));
      }
    } else if (practiceMode === 'cloze') {
      const masked = maskWordInContext(current.word, current.context || '', '_______');
      const prompt = document.createElement('p');
      prompt.className = 'srs-context';
      prompt.textContent = masked
        ? t(getLanguage(), 'fillContext', { context: masked })
        : current.translation
          ? t(getLanguage(), 'reverseContext', { meaning: current.translation })
          : ui('No matching context is available for this word. Reveal it to continue.');
      if (!masked && !current.translation) {
        const reveal = document.createElement('button');
        reveal.type = 'button';
        reveal.textContent = ui('Reveal word');
        reveal.addEventListener('click', () => {
          prompt.textContent = current.word;
          reveal.remove();
          card.append(buildGradeBar(current));
        });
        card.append(prompt, reveal);
        stage.append(card);
        return;
      }
      const form = document.createElement('form');
      form.className = 'inline-form';
      const input = document.createElement('input');
      input.placeholder = ui('Type the missing word…');
      input.setAttribute('aria-label', input.placeholder);
      input.required = true;
      input.autocomplete = 'off';
      const checkBtn = document.createElement('button');
      checkBtn.type = 'submit';
      checkBtn.textContent = ui('Check');
      const feedback = document.createElement('p');
      feedback.className = 'srs-feedback';
      feedback.setAttribute('role', 'status');
      form.append(input, checkBtn);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(getLanguage(), ok ? 'answerCorrect' : 'answerExpected', { word: current.word });
        practiceRevealed = true;
        input.readOnly = true;
        checkBtn.disabled = true;
        card.append(buildGradeBar(current));
      });
      card.append(prompt, form, feedback);
    } else if (practiceMode === 'reverse') {
      const hintMeaning = cached?.translation || current.translation;
      const prompt = document.createElement('p');
      prompt.className = 'srs-context';
      prompt.textContent = hintMeaning
        ? t(getLanguage(), 'reversePrompt', { meaning: hintMeaning })
        : ui('Load the meaning before starting reverse recall.');
      if (!hintMeaning) {
        const loadButton = document.createElement('button');
        loadButton.type = 'button';
        loadButton.className = 'srs-reveal-btn';
        loadButton.textContent = ui('Load meaning');
        loadButton.addEventListener('click', async () => {
          loadButton.disabled = true;
          try {
            const res = await lookup(current);
            if (disposed || !loadButton.isConnected) return;
            if (cacheKey !== lookupKey(current)) {
              loadButton.disabled = false;
              return;
            }
            if (!res?.translation) throw new Error('Meaning unavailable');
            lookupCache.set(cacheKey, res);
            if (loadButton.isConnected) {
              renderPracticeStage();
              stage.querySelector<HTMLInputElement>('.inline-form input')?.focus();
            }
          } catch {
            prompt.textContent = ui('Meaning unavailable. Try again later.');
            loadButton.disabled = false;
          }
        });
        card.append(prompt, loadButton);
        stage.append(card);
        return;
      }
      const form = document.createElement('form');
      form.className = 'inline-form';
      const input = document.createElement('input');
      input.placeholder = ui('Type the target word…');
      input.setAttribute('aria-label', input.placeholder);
      input.required = true;
      input.autocomplete = 'off';
      const checkBtn = document.createElement('button');
      checkBtn.type = 'submit';
      checkBtn.textContent = ui('Recall');
      const feedback = document.createElement('p');
      feedback.className = 'srs-feedback';
      feedback.setAttribute('role', 'status');
      form.append(input, checkBtn);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(getLanguage(), ok ? 'answerCorrect' : 'answerExpected', { word: current.word });
        practiceRevealed = true;
        input.readOnly = true;
        checkBtn.disabled = true;
        card.append(buildGradeBar(current));
      });
      card.append(prompt, form, feedback);
    } else {
      // dictation
      const playPrompt = document.createElement('button');
      playPrompt.type = 'button';
      playPrompt.className = 'srs-reveal-btn';
      playPrompt.innerHTML = `${lucideIcon('volume2')} ${ui('Play Audio & Type Word')}`;
      playPrompt.addEventListener('click', () => speak(current.word, cached, current.sourceLanguage));
      const form = document.createElement('form');
      form.className = 'inline-form';
      const input = document.createElement('input');
      input.placeholder = ui('Type what you hear…');
      input.setAttribute('aria-label', input.placeholder);
      input.required = true;
      input.autocomplete = 'off';
      const checkBtn = document.createElement('button');
      checkBtn.type = 'submit';
      checkBtn.textContent = ui('Verify');
      const feedback = document.createElement('p');
      feedback.className = 'srs-feedback';
      feedback.setAttribute('role', 'status');
      form.append(input, checkBtn);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(getLanguage(), ok ? 'answerCorrect' : 'answerExpected', { word: current.word });
        practiceRevealed = true;
        input.readOnly = true;
        checkBtn.disabled = true;
        card.append(buildGradeBar(current));
      });
      card.append(playPrompt, form, feedback);
    }

    stage.append(card);
  }

  // Update UI-only nodes in place so a language switch does not erase a typed answer.
  function localizePracticeStage() {
    const stage = document.getElementById('practice-stage');
    if (!stage) return;
    const language = getLanguage();
    const emptyTitle = stage.querySelector('.empty-title');
    const emptyHint = stage.querySelector('.empty-hint');
    if (emptyTitle?.textContent) emptyTitle.textContent = ui(emptyTitle.textContent);
    if (emptyHint?.textContent) emptyHint.textContent = ui(emptyHint.textContent);
    const current = practiceQueue[practiceIndex];
    if (!current) {
      const complete = stage.querySelector('.empty-state');
      if (complete?.firstChild?.nodeType === Node.TEXT_NODE)
        complete.firstChild.textContent = ui(complete.firstChild.textContent || '');
      const restart = complete?.querySelector('button');
      if (restart) restart.textContent = ui('Start another session');
      return;
    }
    const position = stage.querySelector('.srs-meta span');
    if (position)
      position.textContent = t(language, 'cardPosition', { current: practiceIndex + 1, total: practiceQueue.length });
    const audio = stage.querySelector('.srs-card > .text-button');
    if (audio) audio.innerHTML = `${lucideIcon('volume2')} ${ui('Listen pronunciation')}`;
    const reveal = stage.querySelector('.srs-reveal-btn');
    if (reveal) {
      if (practiceMode === 'flashcard')
        reveal.textContent = ui((reveal as HTMLButtonElement).disabled ? 'Loading meaning…' : 'Show meaning');
      else if (practiceMode === 'reverse') reveal.textContent = ui('Load meaning');
      else reveal.innerHTML = `${lucideIcon('volume2')} ${ui('Play Audio & Type Word')}`;
    }
    const prompt = stage.querySelector('.srs-context');
    if (prompt && practiceMode === 'cloze') {
      const masked = maskWordInContext(current.word, current.context || '', '_______');
      if (masked) prompt.textContent = t(language, 'fillContext', { context: masked });
      else if (current.translation)
        prompt.textContent = t(language, 'reverseContext', { meaning: current.translation });
      else if (!stage.querySelector('.srs-grade-bar'))
        prompt.textContent = ui('No matching context is available for this word. Reveal it to continue.');
    } else if (prompt && practiceMode === 'reverse') {
      const meaning = lookupCache.get(lookupKey(current))?.translation || current.translation;
      prompt.textContent = meaning
        ? t(language, 'reversePrompt', { meaning })
        : ui('Load the meaning before starting reverse recall.');
    }
    const input = stage.querySelector('.inline-form input') as HTMLInputElement | null;
    if (input) {
      input.placeholder = ui(
        practiceMode === 'cloze'
          ? 'Type the missing word…'
          : practiceMode === 'reverse'
            ? 'Type the target word…'
            : 'Type what you hear…',
      );
      input.setAttribute('aria-label', input.placeholder);
    }
    const check = stage.querySelector('.inline-form button');
    if (check)
      check.textContent = ui(practiceMode === 'cloze' ? 'Check' : practiceMode === 'reverse' ? 'Recall' : 'Verify');
    const feedback = stage.querySelector('.srs-feedback');
    if (feedback?.textContent && input)
      feedback.textContent = t(
        language,
        key(input.value.trim()) === key(current.word) ? 'answerCorrect' : 'answerExpected',
        { word: current.word },
      );
    renderGrades?.();
  }

  function buildGradeBar(entry: SavedWord) {
    const region = document.createElement('div');
    const root = createRoot(region);
    gradeRoot = root;
    const queue = practiceQueue;
    const index = practiceIndex;
    let submitted = false;

    const stillCurrent = () => !disposed && queue === practiceQueue && index === practiceIndex && gradeRoot === root;
    const submit = async (grade: ReviewGrade, button: HTMLButtonElement) => {
      if (submitted || grading || !stillCurrent()) return;
      submitted = true;
      grading = true;
      renderGrades?.();
      try {
        const response = await review(entry, grade);
        if (!stillCurrent()) return;
        if (!response.ok) throw new Error(response.error || 'Review unavailable');
        if (response.srs) entry.srs = response.srs;
      } catch (error) {
        if (!stillCurrent()) return;
        submitted = false;
        renderGrades?.();
        setStatus(error instanceof Error ? errorMessage(error) : 'Review unavailable');
        if (isVisible() && document.activeElement === document.body) button.focus();
        return;
      } finally {
        grading = false;
      }
      practiceRevealed = false;
      practiceIndex++;
      renderWords();
      renderPracticeStage(
        isVisible() && (document.activeElement === document.body || region.contains(document.activeElement)),
      );
    };

    renderGrades = () =>
      flushSync(() => {
        root.render(
          <ReviewGradeControls
            ariaLabel={ui('Rate your recall')}
            className="srs-grade-bar"
            buttonClassName={(grade) => `srs-grade-btn grade-${grade}`}
            labelClassName="grade-name"
            intervalClassName="grade-interval"
            getLabel={(grade) => ui(REVIEW_GRADE_LABELS[grade])}
            getInterval={(grade) => {
              const interval = reviewInterval(entry, grade);
              return new Intl.NumberFormat(getLanguage(), {
                style: 'unit',
                unit: interval.unit,
                unitDisplay: 'short',
              }).format(interval.value);
            }}
            isDisabled={() => submitted}
            onGrade={(grade, button) => {
              void submit(grade, button);
            }}
          />,
        );
      });
    renderGrades();
    return region;
  }

  return {
    activate() {
      if (practiceStarted) return;
      startPractice();
      renderPracticeStage();
    },
    refreshEmptySession() {
      if (!isVisible() || practiceQueue.length) return;
      if (getWordLoadState() === 'ready') startPractice();
      renderPracticeStage();
    },
    invalidate() {
      practiceStarted = false;
    },
    localize: localizePracticeStage,
    reset() {
      practiceQueue = [];
      practiceStarted = false;
      practiceIndex = 0;
      practiceRevealed = false;
      renderPracticeStage();
    },
    dispose() {
      disposed = true;
      listeners.abort();
      const root = gradeRoot;
      gradeRoot = null;
      renderGrades = undefined;
      if (root) queueMicrotask(() => root.unmount());
    },
  };
}
