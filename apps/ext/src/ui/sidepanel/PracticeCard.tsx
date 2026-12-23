import { useEffect, useRef, useState } from 'react';
import { ReviewGradeControls } from '@vocamori/learning-ui/practice';
import {
  deckOf,
  maskWordInContext,
  REVIEW_GRADES,
  REVIEW_GRADE_LABELS,
  reviewInterval,
  t,
  translateFixedUi,
  wordKey,
  type ReviewGrade,
  type SavedWord,
  type UiLanguage,
} from '@vocamori/shared';
import type { WordLookup } from '../../features/dictionary/client';
import { lucideIcon } from '../icons';

export type PracticeMode = 'flashcard' | 'cloze' | 'reverse' | 'dictation';
export interface PracticeLookup {
  lookupCache: Map<string, WordLookup>;
  lookupKey(word: SavedWord): string;
  lookup(word: SavedWord): Promise<WordLookup>;
  speak(word: string, result: WordLookup | undefined, sourceLanguage?: string): void;
}

export type Drafts = Partial<Record<PracticeMode, Answer>>;
interface CardProps {
  drafts?: Drafts;
  onDraft?: (answers: Drafts) => void;
  entry: SavedWord;
  mode: PracticeMode;
  index: number;
  total: number;
  language: UiLanguage;
  services: PracticeLookup;
  isCurrent(): boolean;
  grade(value: ReviewGrade): void;
  grading: boolean;
  pending: boolean;
  failure: boolean;
}

type Answer = { text: string; checked?: boolean; revealed?: boolean };

export function PracticeCard({
  drafts,
  onDraft,
  entry,
  mode,
  index,
  total,
  language,
  services,
  isCurrent,
  grade,
  grading,
  pending,
  failure,
}: CardProps) {
  const ui = (text: string) => translateFixedUi(text, language);
  const copy = (en: string, vi: string) => (language === 'vi' ? vi : en);
  const [answers, setAnswers] = useState<Drafts>(drafts ?? {});
  const [lookupState, setLookupState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const answer = answers[mode] ?? { text: '' };
  const key = services.lookupKey(entry);
  const [temporary, setTemporary] = useState<{ key: string; result: WordLookup }>();
  const cached = services.lookupCache.get(key) ?? (temporary?.key === key ? temporary.result : undefined);
  const meaning = entry.translation || cached?.translation;
  const masked = mode === 'cloze' && maskWordInContext(entry.word, entry.context || '', '_______');
  const flash = mode === 'flashcard';
  const dictation = mode === 'dictation';
  const canType = !flash && (dictation || !!masked || !!meaning);
  const ready = answer.checked || answer.revealed;
  const correct = answer.checked && wordKey(answer.text.trim()) === wordKey(entry.word);
  const placeholder = ui(
    dictation ? 'Type what you hear…' : mode === 'cloze' ? 'Type the missing word…' : 'Type the target word…',
  );
  const feedback = useRef<HTMLDivElement>(null);
  const formInput = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLElement>(null);
  const loading = lookupState === 'loading';

  function update(patch: Partial<Answer>) {
    const next = { ...answers, [mode]: { ...answer, ...patch } };
    setAnswers(next);
    onDraft?.(next);
  }

  async function loadMeaning() {
    if (loading) return;
    setLookupState('loading');
    try {
      const result = await services.lookup(entry);
      if (!isCurrent()) return;
      if (services.lookupKey(entry) !== key || !result.translation) throw new Error('Meaning unavailable');
      if (result.partial || result.fallback) setTemporary({ key, result });
      else services.lookupCache.set(key, result);
      setLookupState('idle');
    } catch {
      if (isCurrent()) setLookupState('failed');
    }
  }

  function reveal() {
    if (ready || grading) return;
    update({ revealed: true });
    if (flash && !meaning) void loadMeaning();
  }

  useEffect(() => {
    if (!card.current?.offsetParent) return;
    if (failure && document.activeElement === document.body) feedback.current?.focus();
    if (mode === 'reverse' && meaning && document.activeElement === document.body) formInput.current?.focus();
  }, [failure, mode, meaning]);

  useEffect(() => {
    if (!ready || !card.current?.offsetParent) return;
    feedback.current?.focus({ preventScroll: true });
    const controls = card.current.querySelector('.srs-grade-bar');
    controls?.scrollIntoView({ block: 'nearest' });
  }, [ready, mode]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        !isCurrent() ||
        !card.current?.offsetParent ||
        grading ||
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.isComposing
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.closest('input,textarea,select,summary,a,[contenteditable]') || !target.closest('#practice-stage'))
      )
        return;
      if (event.code === 'Space' && flash && !ready && !(target instanceof HTMLButtonElement)) {
        event.preventDefault();
        reveal();
      } else if (ready && /^[1-4]$/.test(event.key)) {
        event.preventDefault();
        grade(REVIEW_GRADES[Number(event.key) - 1]!);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const listen = (
    <button
      type="button"
      className={dictation ? 'srs-reveal-btn' : 'text-button'}
      onClick={() => {
        services.speak(entry.word, cached, entry.sourceLanguage);
        if (dictation && !ready) formInput.current?.focus();
      }}
    >
      <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: lucideIcon('volume2') }} />
      {dictation ? ui('Play Audio & Type Word') : t(language, 'listen')}
    </button>
  );
  const requestMeaning = (
    <div className="srs-lookup">
      <p role="status">
        {loading
          ? ui('Loading meaning…')
          : lookupState === 'failed'
            ? ui('Meaning unavailable. Try again later.')
            : ui('Load the meaning before starting reverse recall.')}
      </p>
      {!loading && (
        <button type="button" className="text-button" onClick={() => void loadMeaning()}>
          {lookupState === 'failed' ? t(language, 'tryAgain') : ui('Load meaning')}
        </button>
      )}
    </div>
  );

  return (
    <section ref={card} className="srs-card">
      <div className="srs-meta" tabIndex={-1}>
        <span>{t(language, 'cardPosition', { current: index + 1, total })}</span>
        <span className="plan-pill">{deckOf(entry)}</span>
      </div>
      <progress max={total} value={index} aria-label={ui('Session progress')} />
      {pending && <small role="status">{ui('Saved locally; sync pending.')}</small>}
      {flash ? (
        <>
          <h2 className="srs-word" lang={entry.sourceLanguage}>
            {entry.word}
          </h2>
          <div className="srs-sound">
            {entry.phonetic && <span>{entry.phonetic}</span>}
            {listen}
          </div>
          {entry.context && (
            <p className="srs-context" lang={entry.sourceLanguage}>
              “{entry.context}”
            </p>
          )}
        </>
      ) : dictation ? (
        listen
      ) : masked ? (
        <p className="srs-context">{t(language, 'fillContext', { context: masked })}</p>
      ) : meaning ? (
        <p className="srs-context">
          {t(language, mode === 'reverse' ? 'reversePrompt' : 'reverseContext', { meaning })}
        </p>
      ) : mode === 'reverse' ? (
        requestMeaning
      ) : (
        <p className="srs-context">{ui('No matching context is available for this word. Reveal it to continue.')}</p>
      )}
      {canType && !ready && (
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (answer.text.trim()) update({ checked: true });
          }}
        >
          <input
            ref={formInput}
            value={answer.text}
            onChange={(e) => update({ text: e.currentTarget.value })}
            aria-label={placeholder}
            placeholder={placeholder}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="off"
            required
          />
          <button type="submit" disabled={!answer.text.trim()}>
            {ui('Check')}
          </button>
          <button type="button" className="quiet-button" onClick={reveal}>
            {ui('Show answer')}
          </button>
        </form>
      )}
      {!ready && !canType && (
        <button type="button" className="srs-reveal-btn" onClick={reveal}>
          {flash ? ui('Show meaning') : ui('Reveal word')}
        </button>
      )}
      {ready && (
        <>
          <div ref={feedback} className="srs-answer" tabIndex={-1} role="status">
            {!flash && (
              <>
                {answer.checked && !correct && (
                  <p>
                    {copy('Your answer', 'Bạn đã nhập')} · {answer.text}
                  </p>
                )}
                <strong className="srs-feedback" lang={answer.checked ? language : entry.sourceLanguage}>
                  {answer.checked
                    ? t(language, correct ? 'answerCorrect' : 'answerExpected', { word: entry.word })
                    : entry.word}
                </strong>
              </>
            )}
            {meaning && (flash || dictation || masked) && <strong lang={entry.targetLanguage}>{meaning}</strong>}
            {!meaning && flash && requestMeaning}
            {flash && cached?.definitions?.[0]?.definition && <p>{cached.definitions[0].definition}</p>}
            {!flash && !dictation && listen}
          </div>
          <p className="srs-instruction">{copy('How well did you remember?', 'Bạn nhớ từ này ở mức nào?')}</p>
          <small className="review-notice">{ui('Ratings update your review schedule.')}</small>
          {failure && (
            <p role="alert">
              {ui('Review unavailable.')} {t(language, 'tryAgain')}
            </p>
          )}
          <ReviewGradeControls
            ariaLabel={ui('Rate your recall')}
            className="srs-grade-bar"
            buttonClassName={(value) => `srs-grade-btn grade-${value}`}
            labelClassName="grade-name"
            intervalClassName="grade-interval"
            getLabel={(value) => ui(REVIEW_GRADE_LABELS[value])}
            getInterval={(value) => {
              const interval = reviewInterval(entry, value);
              return new Intl.NumberFormat(language, {
                style: 'unit',
                unit: interval.unit,
                unitDisplay: 'short',
              }).format(interval.value);
            }}
            isDisabled={() => grading}
            onGrade={grade}
          />
        </>
      )}
      {(flash || ready) && (
        <small className="srs-help" role="status">
          {grading
            ? ui('Saving…')
            : ready
              ? copy('1–4 to rate', 'Nhấn 1–4 để đánh giá')
              : copy('Space to reveal', 'Nhấn phím cách để lật thẻ')}
        </small>
      )}
    </section>
  );
}
