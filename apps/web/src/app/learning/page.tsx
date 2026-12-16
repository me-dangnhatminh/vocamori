'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { PracticePaths } from '../../features/learning-center/PracticePaths';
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
      <PracticePaths language={uiLanguage} />
    </main>
  );
}
