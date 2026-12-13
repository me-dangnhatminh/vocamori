'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Clock3, FolderOpen, Layers3, MessageSquareText, Play } from 'lucide-react';
import { useLearningCenter } from '../../features/learning-center/LearningCenterContext';
import { LearningCenterNav } from '../../features/learning-center/LearningCenterNav';
import { SessionLoading } from '../../features/learning-center/SessionLoading';
import { t, translateFixedUi } from '@lingora/shared/i18n';
import '../learning-index.css';

interface Overview {
  wordCount: number;
  sentenceCount: number;
  deckCount: number;
  dueCount: number;
  newCount: number;
  masteredCount: number;
  reviewsLast7Days: number;
  activity: Array<{ kind: 'word' | 'sentence' | 'review'; label: string; occurredAt: string }>;
}

type ProgressState =
  { owner: string; kind: 'loading' | 'failed' } | { owner: string; kind: 'loaded'; overview: Overview };

export default function LearningCenterHome() {
  const router = useRouter();
  const { user, ready, getAccessToken, uiLanguage } = useLearningCenter();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const copy = (en: string, vi: string) => (uiLanguage === 'vi' ? vi : en);
  const owner = user?.id;
  const [progressState, setProgressState] = useState<ProgressState>();
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (ready && !owner) router.replace('/');
  }, [ready, router, owner]);

  useEffect(() => {
    if (!ready || !owner) return;
    const controller = new AbortController();
    setProgressState({ owner, kind: 'loading' });
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) throw new Error('Session unavailable');
        if (controller.signal.aborted) return;
        const response = await fetch('/api/learning/overview', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const result = (await response.json()) as { overview?: Overview };
        if (!response.ok || !result.overview) throw new Error('Progress unavailable');
        if (!controller.signal.aborted) setProgressState({ owner, kind: 'loaded', overview: result.overview });
      } catch {
        if (!controller.signal.aborted) setProgressState({ owner, kind: 'failed' });
      }
    })();
    return () => controller.abort();
  }, [getAccessToken, ready, owner, reloadTick]);

  if (!ready) return <SessionLoading language={uiLanguage} />;
  if (!owner) return null;

  const current = progressState?.owner === owner ? progressState : undefined;
  const overview = current?.kind === 'loaded' ? current.overview : undefined;
  const progress = overview?.wordCount ? Math.round((overview.masteredCount / overview.wordCount) * 100) : 0;
  const dueCount = overview?.dueCount ?? 0;
  const hasSavedWords = (overview?.wordCount ?? 0) > 0;
  const nextAction = dueCount
    ? {
        href: '/learning/vocab?start=due',
        label:
          dueCount === 1 ? t(uiLanguage, 'homeReviewDueOne') : t(uiLanguage, 'homeReviewDueMany', { count: dueCount }),
      }
    : hasSavedWords
      ? { href: '/learning', label: ui('Choose a lesson') }
      : { href: '/learning/youtube', label: copy('Find a video lesson', 'Chọn bài học qua video') };

  const stats = overview
    ? [
        { icon: Clock3, label: ui('Due today'), value: dueCount },
        { icon: BookOpen, label: ui('Saved words'), value: overview.wordCount },
        { icon: Layers3, label: ui('New words'), value: overview.newCount },
        { icon: MessageSquareText, label: ui('Saved sentences'), value: overview.sentenceCount },
        { icon: FolderOpen, label: ui('Decks'), value: overview.deckCount },
      ]
    : [];

  return (
    <main className="lc-shell lc-home-page lc-learner-index">
      <LearningCenterNav skipTo="home-content" />
      <header className="lc-index-intro" id="home-content" tabIndex={-1}>
        <div>
          <h1>{copy('Your learning', 'Trang học của bạn')}</h1>
          <p>
            {overview && !hasSavedWords
              ? copy(
                  'Start with a video that includes captions. Save a word or sentence you want to remember.',
                  'Hãy bắt đầu với một video có phụ đề. Lưu từ hoặc câu bạn muốn ghi nhớ.',
                )
              : copy(
                  'Pick up with a video lesson or review words from your library.',
                  'Tiếp tục với bài học qua video hoặc ôn các từ trong thư viện.',
                )}
          </p>
        </div>
        <Link className="btn-solid lc-index-cta" href={nextAction.href}>
          {nextAction.label}
          <ArrowRight aria-hidden="true" size={18} />
        </Link>
      </header>
      {(!current || current.kind === 'loading') && (
        <p className="lc-index-notice" role="status">
          {ui('Loading your activity…')}
        </p>
      )}
      {current?.kind === 'failed' && (
        <div className="lc-index-notice lc-index-error">
          <p role="alert">
            {copy(
              'Your progress is unavailable. You can still open lessons or review saved items.',
              'Chưa tải được tiến độ. Bạn vẫn có thể mở bài học hoặc ôn nội dung đã lưu.',
            )}
          </p>
          <button
            type="button"
            className="lc-nav-signout"
            onClick={() => {
              setProgressState({ owner, kind: 'loading' });
              setReloadTick((tick) => tick + 1);
            }}
          >
            {t(uiLanguage, 'tryAgain')}
          </button>
        </div>
      )}
      {overview && (
        <dl className="lc-index-stats" aria-label={ui('Learning progress')}>
          {stats.map(({ icon: Icon, label, value }) => (
            <div key={label}>
              <dt>
                <Icon size={17} aria-hidden="true" />
                {label}
              </dt>
              <dd>{value.toLocaleString(uiLanguage)}</dd>
            </div>
          ))}
        </dl>
      )}
      <section className="lc-index-section" aria-labelledby="home-practice">
        <h2 id="home-practice">{copy('Practice and saved items', 'Luyện tập và nội dung đã lưu')}</h2>
        <div className="lc-index-cards">
          <Link className="lc-index-card" href="/learning/youtube">
            <Play aria-hidden="true" size={22} />
            <div>
              <h3>{ui('Learn with a video')}</h3>
              <p>
                {copy(
                  'Read and replay captions. Try saying or typing what you hear.',
                  'Đọc và phát lại phụ đề. Thử nói hoặc gõ lại những gì bạn nghe.',
                )}
              </p>
            </div>
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
          <Link className="lc-index-card" href="/learning/vocab">
            <Layers3 aria-hidden="true" size={23} />
            <div>
              <h3>{copy('Words and decks', 'Từ vựng và bộ từ')}</h3>
              <p>
                {copy(
                  'Find your words, organize decks, and start a review session.',
                  'Tìm từ đã lưu, sắp xếp bộ từ và bắt đầu ôn tập.',
                )}
              </p>
            </div>
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
          <Link className="lc-index-card" href="/learning/vocab?tab=sentences">
            <MessageSquareText aria-hidden="true" size={23} />
            <div>
              <h3>{ui('Saved sentences')}</h3>
              <p>
                {copy(
                  'Listen to the sentences you saved and practice writing them.',
                  'Nghe những câu đã lưu và luyện viết lại.',
                )}
              </p>
            </div>
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
        </div>
      </section>
      {overview && (
        <div className="lc-index-secondary">
          <section className="lc-progress-card" aria-labelledby="home-progress">
            <div className="lc-section-heading">
              <h2 id="home-progress">{ui('Review progress')}</h2>
              <strong>{progress}%</strong>
            </div>
            <p>
              {t(uiLanguage, 'homeMasteredProgress', {
                mastered: overview.masteredCount,
                total: overview.wordCount,
                reviews: overview.reviewsLast7Days,
              })}
            </p>
            <div
              className="lc-progress-track"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={ui('Mastered words')}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
          </section>
          <section className="lc-activity" aria-labelledby="home-activity">
            <h2 id="home-activity">{ui('Recent activity')}</h2>
            {overview.activity.length ? (
              <ul>
                {overview.activity.map((item, index) => (
                  <li key={`${item.kind}-${item.occurredAt}-${index}`}>
                    <span className="lc-activity-kind">
                      {ui(
                        item.kind === 'review'
                          ? 'Reviewed'
                          : item.kind === 'sentence'
                            ? 'Saved sentence'
                            : 'Saved word',
                      )}
                    </span>
                    <strong>{item.label}</strong>
                    <time dateTime={item.occurredAt}>
                      {new Date(item.occurredAt).toLocaleDateString(uiLanguage === 'vi' ? 'vi-VN' : 'en-US')}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{ui('Your first saved word or review will appear here.')}</p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
