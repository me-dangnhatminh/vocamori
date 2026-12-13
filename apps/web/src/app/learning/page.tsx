'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ArrowRight, Layers3, Play } from 'lucide-react';
import { useLearningCenter } from '../../features/learning-center/LearningCenterContext';
import { LearningCenterNav } from '../../features/learning-center/LearningCenterNav';
import { SessionLoading } from '../../features/learning-center/SessionLoading';
import '../learning-index.css';

export default function LearningPage() {
  const router = useRouter();
  const { ready, user, uiLanguage } = useLearningCenter();
  const copy = (en: string, vi: string) => (uiLanguage === 'vi' ? vi : en);
  useEffect(() => {
    if (ready && !user) router.replace('/');
  }, [ready, router, user]);
  if (!ready) return <SessionLoading language={uiLanguage} />;
  if (!user) return null;

  return (
    <main className="lc-shell lc-learning-page lc-learner-index">
      <LearningCenterNav skipTo="learning-content" />
      <header className="lc-index-intro" id="learning-content" tabIndex={-1}>
        <div>
          <h1>{copy('Choose how to practice', 'Chọn cách luyện tập')}</h1>
          <p>
            {copy(
              'Listen with captions or see how many saved words you can remember.',
              'Nghe với phụ đề hoặc thử xem bạn nhớ được bao nhiêu từ đã lưu.',
            )}
          </p>
        </div>
      </header>
      <div className="lc-index-cards lc-index-paths">
        <Link href="/learning/youtube" className="lc-index-card">
          <Play aria-hidden="true" size={24} />
          <div>
            <h2>{copy('Video lessons', 'Bài học qua video')}</h2>
            <p>
              {copy(
                'Follow bilingual captions, replay a line, and try shadowing or dictation.',
                'Đọc phụ đề song ngữ, nghe lại từng câu rồi thử nói nhại hoặc nghe chép.',
              )}
            </p>
            <p className="lc-path-tip">
              {copy(
                'New here? Choose a lesson that already includes captions.',
                'Mới bắt đầu? Hãy chọn một bài học có sẵn phụ đề.',
              )}
            </p>
            <span>
              {copy('Choose a video', 'Chọn video')}
              <ArrowRight aria-hidden="true" size={18} />
            </span>
          </div>
        </Link>
        <Link href="/learning/vocab" className="lc-index-card">
          <Layers3 aria-hidden="true" size={24} />
          <div>
            <h2>{copy('Vocabulary review', 'Ôn từ vựng')}</h2>
            <p>
              {copy(
                'Pick a deck and try flashcards, recall, dictation, or quizzes.',
                'Chọn một bộ từ và thử thẻ ghi nhớ, gợi nhớ, nghe chép hoặc trắc nghiệm.',
              )}
            </p>
            <p className="lc-path-tip">
              {copy(
                'Each rating helps decide when you see a word again.',
                'Mỗi lần đánh giá giúp xác định thời điểm bạn nên gặp lại từ đó.',
              )}
            </p>
            <span>
              {copy('Open vocabulary', 'Mở thư viện từ vựng')}
              <ArrowRight aria-hidden="true" size={18} />
            </span>
          </div>
        </Link>
      </div>
    </main>
  );
}
