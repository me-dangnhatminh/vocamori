'use client';

import {
  computeSm2Review,
  createUuidV4,
  evaluateDictationAttempt,
  isWordDue,
  resolveSpeechLocale,
  type DictationEvaluationResult,
  type ReviewGrade,
  type SavedSentence,
  type WordReviewStats,
} from '@lingora/shared';
import { ChevronLeft, ChevronRight, ExternalLink, Headphones, Play, Search, Trash2, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLearningCenter } from './LearningCenterContext';
import { t, translateFixedUi } from '@lingora/shared/i18n';
import { extractYouTubeVideoId } from './youtube';

const GRADES: readonly ReviewGrade[] = ['again', 'hard', 'good', 'easy'];
const GRADE_LABELS: Record<ReviewGrade, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' };

function isNewSentence(sentence: SavedSentence): boolean {
  return !sentence.srs || sentence.srs.stage === 'new';
}

function sentenceStageKey(
  sentence: SavedSentence,
): 'sentenceStageNew' | 'sentenceStageLearning' | 'sentenceStageReview' | 'sentenceStageMastered' {
  const stage = sentence.srs?.stage;
  if (stage === 'learning') return 'sentenceStageLearning';
  if (stage === 'review') return 'sentenceStageReview';
  if (stage === 'mastered') return 'sentenceStageMastered';
  return 'sentenceStageNew';
}

function gradeIntervalPreview(sentence: SavedSentence, grade: ReviewGrade): string {
  const now = Date.now();
  const next = computeSm2Review(sentence.srs, grade, now);
  return next.intervalDays > 0 ? `${next.intervalDays}d` : `${Math.round((next.dueAt! - now) / 60000)}m`;
}

function sourceLink(sentence: SavedSentence): string | null {
  if (!sentence.sourceUrl) return null;
  try {
    const url = new URL(sentence.sourceUrl);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const videoId = extractYouTubeVideoId(sentence.sourceUrl);
    if (videoId) {
      const seconds = Math.floor((sentence.timestampMs || 0) / 1000);
      return `/learning/youtube/${videoId}${seconds ? `?t=${seconds}` : ''}`;
    }
    return url.href;
  } catch {
    return null;
  }
}

export function SavedSentencesLibrary({
  sentences,
  busy,
  onDelete,
  onReviewed,
}: {
  sentences: SavedSentence[];
  busy: boolean;
  onDelete: (sentence: SavedSentence) => Promise<void>;
  onReviewed?: (updated: SavedSentence) => void;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [now, setNow] = useState(Date.now);
  const [speechError, setSpeechError] = useState(false);
  const [practice, setPractice] = useState<{ id: string; owner: string | undefined; queue?: string[] } | null>(null);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<DictationEvaluationResult | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [grading, setGrading] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewStatus, setReviewStatus] = useState('');
  const pendingMutation = useRef<{ sentenceId: string; grade: ReviewGrade; id: string } | null>(null);
  const practiceButtons = useRef(new Map<string, HTMLButtonElement>());
  const returnFocus = useRef<string | null>(null);
  const answerInput = useRef<HTMLTextAreaElement>(null);
  const libraryHeading = useRef<HTMLHeadingElement>(null);
  const speechGeneration = useRef(0);
  const { preferences, uiLanguage, user, getAccessToken } = useLearningCenter();

  const readySentences = useMemo(
    () => sentences.filter((sentence) => isNewSentence(sentence) || isWordDue(sentence, now)),
    [sentences, now],
  );
  const containsNewSentence = readySentences.some(isNewSentence);
  useEffect(() => {
    const nextReviewAt = sentences.reduce((earliest, sentence) => {
      const dueAt = sentence.srs?.dueAt;
      return dueAt && dueAt > now && !isNewSentence(sentence) ? Math.min(earliest, dueAt) : earliest;
    }, Infinity);
    const refreshClock = () => setNow(Date.now());
    const timeout = Number.isFinite(nextReviewAt)
      ? window.setTimeout(refreshClock, Math.min(2_147_483_647, Math.max(1, nextReviewAt - Date.now())))
      : undefined;
    window.addEventListener('focus', refreshClock);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('focus', refreshClock);
    };
  }, [now, sentences]);
  const visible = sentences.filter((item) =>
    `${item.sourceText} ${item.translatedText}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const totalPages = Math.max(1, Math.ceil(visible.length / 8));
  const currentPage = Math.min(page, totalPages);
  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);
  useEffect(() => {
    setPractice(null);
    setAnswer('');
    setResult(null);
    setRevealed(false);
    setSpeechError(false);
    setReviewError('');
    setReviewStatus('');
    pendingMutation.current = null;
    return () => {
      speechGeneration.current++;
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [user?.id]);

  function speak(sentence: SavedSentence) {
    const generation = ++speechGeneration.current;
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      setSpeechError(true);
      return;
    }
    setSpeechError(false);
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(sentence.sourceText);
      utterance.lang = resolveSpeechLocale(sentence.sourceLanguage, preferences.pronunciationAccent);
      utterance.onerror = () => {
        if (speechGeneration.current === generation) setSpeechError(true);
      };
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeechError(true);
    }
  }

  const activeSentence =
    practice && practice.owner === user?.id ? sentences.find((item) => item.id === practice.id) : undefined;
  useEffect(() => {
    if (!activeSentence && returnFocus.current) {
      (practiceButtons.current.get(returnFocus.current) ?? libraryHeading.current)?.focus();
      returnFocus.current = null;
    }
  }, [activeSentence]);

  useEffect(() => {
    if (activeSentence) answerInput.current?.focus();
  }, [activeSentence?.id]);

  function startPractice(sentence: SavedSentence, queue?: string[]) {
    setPractice({ id: sentence.id, owner: user?.id, queue });
    setAnswer('');
    setResult(null);
    setRevealed(false);
    setReviewError('');
    setReviewStatus('');
    pendingMutation.current = null;
    speak(sentence);
  }

  function startReviewSession() {
    const first = readySentences[0];
    if (first)
      startPractice(
        first,
        readySentences.map((item) => item.id),
      );
  }

  function finishPractice() {
    speechGeneration.current++;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    returnFocus.current = practice?.id || null;
    setPractice(null);
    setAnswer('');
    setResult(null);
    setRevealed(false);
    setSpeechError(false);
    setReviewError('');
    pendingMutation.current = null;
  }

  async function submitGrade(sentence: SavedSentence, grade: ReviewGrade) {
    if (grading) return;
    setGrading(true);
    setReviewError('');
    const mutation =
      pendingMutation.current &&
      pendingMutation.current.sentenceId === sentence.id &&
      pendingMutation.current.grade === grade
        ? pendingMutation.current
        : { sentenceId: sentence.id, grade, id: createUuidV4() };
    pendingMutation.current = mutation;
    try {
      const token = await getAccessToken();
      if (!token) throw new Error(t(uiLanguage, 'sentenceReviewError'));
      const response = await fetch(`/api/sentences/${encodeURIComponent(sentence.id)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'review', grade, clientMutationId: mutation.id }),
      });
      const payload = (await response.json()) as { srs?: WordReviewStats; error?: string };
      if (!response.ok || !payload.srs) throw new Error(payload.error || t(uiLanguage, 'sentenceReviewError'));
      pendingMutation.current = null;
      onReviewed?.({ ...sentence, srs: payload.srs });
      const remaining = (practice?.queue || []).filter((id) => id !== sentence.id);
      const nextSentence = remaining.length ? sentences.find((item) => item.id === remaining[0]) : undefined;
      if (nextSentence) {
        startPractice(nextSentence, remaining);
        setReviewStatus(t(uiLanguage, 'sentenceReviewSaved'));
      } else {
        setReviewStatus(
          practice?.queue
            ? uiLanguage === 'vi'
              ? 'Đã hoàn thành phiên luyện câu.'
              : 'Sentence practice complete.'
            : t(uiLanguage, 'sentenceReviewSaved'),
        );
        finishPractice();
      }
    } catch (failure) {
      setReviewError(failure instanceof Error ? failure.message : t(uiLanguage, 'sentenceReviewError'));
    } finally {
      setGrading(false);
    }
  }

  if (activeSentence)
    return (
      <section
        className="rd-panel rd-study-center rd-sentence-practice"
        aria-label={t(uiLanguage, 'sentenceDictation')}
      >
        <h1>{t(uiLanguage, 'sentenceDictation')}</h1>
        <p>{t(uiLanguage, 'sentenceDictationHint')}</p>
        <button type="button" className="rd-button" onClick={() => speak(activeSentence)}>
          <Volume2 size={17} /> {t(uiLanguage, 'listen')}
        </button>
        {speechError && <p role="alert">{t(uiLanguage, 'speechUnavailable')}</p>}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setResult(evaluateDictationAttempt(activeSentence.sourceText, answer));
          }}
        >
          <label className="rd-sentence-dictation-answer">
            {t(uiLanguage, 'sentenceDictationAnswer')}
            <textarea
              ref={answerInput}
              className="rd-input"
              lang={activeSentence.sourceLanguage}
              value={answer}
              maxLength={2000}
              readOnly={Boolean(result)}
              onChange={(event) => setAnswer(event.target.value)}
            />
          </label>
          {!result && (
            <button type="submit" className="rd-button primary" disabled={!answer.trim()}>
              {t(uiLanguage, 'checkAnswer')}
            </button>
          )}
        </form>
        {reviewStatus && <p role="status">{reviewStatus}</p>}
        {result && (
          <p role="status">
            {t(uiLanguage, 'dictationScore', {
              score: result.accuracyScore,
              correct: result.correctCount,
              total: result.totalCount,
            })}
          </p>
        )}
        {(result || revealed) && (
          <>
            <p lang={activeSentence.sourceLanguage}>{activeSentence.sourceText}</p>
            {activeSentence.translatedText && (
              <p lang={activeSentence.targetLanguage}>{activeSentence.translatedText}</p>
            )}
            <div className="rd-grades" role="group" aria-label={t(uiLanguage, 'sentenceRateReview')}>
              {GRADES.map((grade) => (
                <button
                  key={grade}
                  type="button"
                  className="rd-button small"
                  disabled={grading}
                  onClick={() => void submitGrade(activeSentence, grade)}
                >
                  <strong>{translateFixedUi(GRADE_LABELS[grade], uiLanguage)}</strong>{' '}
                  <small>{gradeIntervalPreview(activeSentence, grade)}</small>
                </button>
              ))}
            </div>
          </>
        )}
        {reviewError && <p role="alert">{reviewError}</p>}
        {!result && !revealed && (
          <button type="button" className="rd-button" onClick={() => setRevealed(true)}>
            {t(uiLanguage, 'sentenceDictationReveal')}
          </button>
        )}
        {(result || revealed) && (
          <button
            type="button"
            className="rd-button"
            disabled={grading}
            onClick={() => {
              setAnswer('');
              setResult(null);
              setRevealed(false);
              setReviewError('');
              answerInput.current?.focus();
              speak(activeSentence);
            }}
          >
            {t(uiLanguage, 'sentenceDictationRetry')}
          </button>
        )}
        <button type="button" className="rd-button" disabled={grading} onClick={finishPractice}>
          {t(uiLanguage, 'back')}
        </button>
      </section>
    );

  return (
    <>
      <div className="rd-title-row">
        <div>
          <h1 ref={libraryHeading} tabIndex={-1}>
            {t(uiLanguage, 'savedSentencesTitle')}
          </h1>
          <p>{t(uiLanguage, 'savedSentencesIntro')}</p>
        </div>
        {readySentences.length > 0 && (
          <button type="button" className="rd-button primary" disabled={busy} onClick={startReviewSession}>
            <Play size={16} />{' '}
            {containsNewSentence
              ? uiLanguage === 'vi'
                ? `Luyện câu (${readySentences.length})`
                : `Practice sentences (${readySentences.length})`
              : t(uiLanguage, 'sentenceReviewDue', { count: readySentences.length })}
          </button>
        )}
      </div>
      {reviewStatus && (
        <p role="status" className="rd-notice">
          {reviewStatus}
        </p>
      )}
      <section className="rd-panel" aria-label={t(uiLanguage, 'savedSentencesRegion')}>
        <div className="rd-panel-head">
          <div>
            <h2>{t(uiLanguage, 'allSentences')}</h2>
            <small>{t(uiLanguage, 'savedSentencesCount', { count: sentences.length })}</small>
          </div>
          {sentences.length > 0 && (
            <label className="rd-search">
              <Search size={16} />
              <input
                aria-label={t(uiLanguage, 'searchSentences')}
                placeholder={t(uiLanguage, 'searchSentencesPlaceholder')}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
              />
            </label>
          )}
        </div>
        {speechError && <p role="alert">{t(uiLanguage, 'speechUnavailable')}</p>}
        {visible.length ? (
          visible.slice((currentPage - 1) * 8, currentPage * 8).map((sentence) => {
            const href = sourceLink(sentence);
            const due = isWordDue(sentence, now);
            return (
              <article className="rd-sentence-row" key={sentence.id}>
                <div>
                  <strong lang={sentence.sourceLanguage}>{sentence.sourceText}</strong>
                  {sentence.translatedText && <p lang={sentence.targetLanguage}>{sentence.translatedText}</p>}
                  <small>
                    {t(uiLanguage, sentenceStageKey(sentence))}
                    {due ? ` · ${t(uiLanguage, 'sentenceDueBadge')}` : ''} ·{' '}
                    {new Intl.DateTimeFormat(uiLanguage === 'vi' ? 'vi-VN' : 'en-US', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                    }).format(sentence.savedAt)}
                    {sentence.timestampMs !== null
                      ? ` · ${Math.floor(sentence.timestampMs / 60000)}:${String(Math.floor(sentence.timestampMs / 1000) % 60).padStart(2, '0')}`
                      : ''}
                  </small>
                </div>
                <div className="rd-sentence-actions">
                  <button
                    type="button"
                    ref={(element) => {
                      if (element) practiceButtons.current.set(sentence.id, element);
                      else practiceButtons.current.delete(sentence.id);
                    }}
                    aria-label={`${t(uiLanguage, 'sentenceDictation')}: ${sentence.sourceText}`}
                    disabled={busy}
                    onClick={() => startPractice(sentence)}
                  >
                    <Headphones size={17} aria-hidden="true" />{' '}
                    <span>{uiLanguage === 'vi' ? 'Luyện' : 'Practice'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`${t(uiLanguage, 'listen')} ${sentence.sourceText}`}
                    onClick={() => speak(sentence)}
                  >
                    <Volume2 size={17} />
                  </button>
                  {href && (
                    <a
                      href={href}
                      target={href.startsWith('/') ? undefined : '_blank'}
                      rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}
                      aria-label={t(uiLanguage, 'openSentenceSource')}
                    >
                      <ExternalLink size={17} />
                    </a>
                  )}
                  <button
                    type="button"
                    aria-label={t(uiLanguage, 'deleteSentence', { sentence: sentence.sourceText })}
                    disabled={busy}
                    onClick={() => void onDelete(sentence)}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </article>
            );
          })
        ) : (
          <div className="rd-empty rd-sentence-empty">
            <p>{t(uiLanguage, sentences.length ? 'noMatchingSentences' : 'noSavedSentences')}</p>
            {sentences.length > 0 ? (
              <button
                className="rd-button"
                type="button"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
              >
                {uiLanguage === 'vi' ? 'Xóa tìm kiếm' : 'Clear search'}
              </button>
            ) : (
              <Link className="rd-button" href="/learning/youtube">
                {uiLanguage === 'vi' ? 'Chọn video để học' : 'Choose a video lesson'}
              </Link>
            )}
          </div>
        )}
        {visible.length > 0 && (
          <div className="rd-pager">
            <span>{t(uiLanguage, 'savedSentencesCount', { count: visible.length })}</span>
            <div>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
                aria-label={t(uiLanguage, 'previousPage')}
              >
                <ChevronLeft size={17} />
              </button>
              <span>
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage(currentPage + 1)}
                aria-label={t(uiLanguage, 'nextPage')}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
