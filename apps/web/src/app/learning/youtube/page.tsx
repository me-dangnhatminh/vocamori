'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Captions, Link2, Play } from 'lucide-react';
import { useLearningCenter } from '../../../features/learning-center/LearningCenterContext';
import { LearningCenterMenu } from '../../../features/learning-center/LearningCenterMenu';
import { YOUTUBE_RECOMMENDATIONS, youtubeThumbnail } from '../../../features/learning-center/youtube-recommendations';
import { translateFixedUi } from '@vocamori/shared/i18n';
import { extractYouTubeVideoId } from '../../../features/learning-center/youtube';

export default function YouTubeCatalogPage() {
  const router = useRouter();
  const { user, ready, uiLanguage } = useLearningCenter();
  const [videoInput, setVideoInput] = useState('');
  const [invalidVideo, setInvalidVideo] = useState(false);
  const videoField = useRef<HTMLInputElement>(null);
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const copy = (english: string, vietnamese: string) => (uiLanguage === 'vi' ? vietnamese : english);
  useEffect(() => {
    if (ready && !user) router.replace('/');
  }, [ready, router, user]);

  function openVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = extractYouTubeVideoId(String(new FormData(event.currentTarget).get('video') ?? ''));
    if (!id) {
      setInvalidVideo(true);
      videoField.current?.focus();
      return;
    }
    router.push(`/learning/youtube/${encodeURIComponent(id)}`);
  }

  if (!ready)
    return (
      <main className="lc-shell lc-youtube-page lc-studio-wait">
        <p role="status">{copy('Loading video lessons…', 'Đang tải bài học video…')}</p>
      </main>
    );
  if (!user) return null;

  return (
    <main className="lc-shell lc-youtube-page lc-youtube-catalog-page">
      <header className="lc-topbar lc-youtube-heading">
        <div className="lc-youtube-heading-main">
          <Link href="/learning" className="lc-study-back lc-catalog-back">
            <ArrowLeft aria-hidden="true" size={18} />
            {copy('Learning', 'Học tập')}
          </Link>
        </div>
        <LearningCenterMenu />
      </header>
      <div className="lc-catalog-content">
        <section className="lc-catalog-intro" aria-labelledby="video-catalog-title">
          <div>
            <h1 id="video-catalog-title">{copy('Learn with YouTube', 'Học cùng YouTube')}</h1>
            <p>
              {copy(
                'Follow captions, replay a line, and try saying or typing it yourself.',
                'Theo dõi phụ đề, nghe lại từng câu, rồi thử nói hoặc gõ lại.',
              )}
            </p>
            <a href="#ready-lessons" className="lc-catalog-jump">
              {copy('Find a ready-to-practice lesson', 'Tìm bài có sẵn phụ đề')}{' '}
              <ArrowRight aria-hidden="true" size={16} />
            </a>
          </div>
          <form className="lc-catalog-url-form" onSubmit={openVideo}>
            <h2>
              <Link2 aria-hidden="true" size={19} />
              {copy('Use your own video', 'Dùng video của bạn')}
            </h2>
            <label htmlFor="catalog-video-url">{ui('YouTube URL or video ID')}</label>
            <div className="lc-catalog-url-controls">
              <input
                ref={videoField}
                id="catalog-video-url"
                name="video"
                type="text"
                value={videoInput}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setVideoInput(event.target.value);
                  setInvalidVideo(false);
                }}
                placeholder={ui('Paste a YouTube link or video ID')}
                aria-invalid={invalidVideo}
                aria-describedby={invalidVideo ? 'catalog-video-hint catalog-video-error' : 'catalog-video-hint'}
              />
              <button type="submit" className="btn-solid compact-btn">
                {ui('Open video')}
              </button>
            </div>
            {invalidVideo && (
              <p id="catalog-video-error" role="alert">
                {ui('Enter a valid YouTube video URL or ID.')}
              </p>
            )}
            <p id="catalog-video-hint">
              {copy(
                'Add your own timed captions after you open the video.',
                'Mở video rồi thêm phụ đề có mốc thời gian của bạn.',
              )}
            </p>
          </form>
        </section>
        <section id="ready-lessons" className="lc-catalog-lessons" aria-labelledby="ready-lesson-title">
          <h2 id="ready-lesson-title">{copy('Ready to practice', 'Sẵn sàng để luyện tập')}</h2>
          <div className="lc-suggestion-grid lc-ready-grid">
            {YOUTUBE_RECOMMENDATIONS.filter((item) => item.transcriptPath).map((item) => (
              <Link key={item.id} href={`/learning/youtube/${item.id}`} className="lc-suggestion-card">
                <img src={youtubeThumbnail(item.id)} alt="" width={480} height={360} />
                <span className="lc-suggestion-copy">
                  <small>
                    {item.channel} · {copy('Space science', 'Khoa học vũ trụ')}
                  </small>
                  <strong>{item.title}</strong>
                  <span>
                    <Captions aria-hidden="true" size={15} />
                    {copy('English captions included', 'Có sẵn phụ đề tiếng Anh')}
                  </span>
                  <span className="lc-catalog-card-action">
                    {copy('Start lesson', 'Mở bài học')} <Play aria-hidden="true" size={14} />
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section className="lc-catalog-lessons" aria-labelledby="more-lesson-title">
          <h2 id="more-lesson-title">{copy('More videos to explore', 'Video khác để khám phá')}</h2>
          <p>
            {copy(
              'Add timed captions to unlock practice for these videos.',
              'Thêm phụ đề có mốc thời gian để luyện tập với các video này.',
            )}
          </p>
          <div className="lc-suggestion-grid lc-catalog-more-grid">
            {YOUTUBE_RECOMMENDATIONS.filter((item) => !item.transcriptPath).map((item) => (
              <Link key={item.id} href={`/learning/youtube/${item.id}`} className="lc-suggestion-card">
                <img src={youtubeThumbnail(item.id)} alt="" loading="lazy" width={480} height={360} />
                <span className="lc-suggestion-copy">
                  <small>{item.channel}</small>
                  <strong>{item.title}</strong>
                  <span className="lc-catalog-card-action">
                    {ui('Open video')} <ArrowRight aria-hidden="true" size={14} />
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
