import { REVIEW_GRADES, REVIEW_GRADE_LABELS, type ReviewGrade } from '@vocamori/shared';
import { t, translateFixedUi, type UiLanguage } from '@vocamori/shared/i18n';
import { Check } from 'lucide-react';

export type StudyResult = { word: string; meaning: string; grade: ReviewGrade; dueAt: string };

export function StudySummary({
  results,
  name,
  language,
}: {
  results: StudyResult[];
  name: string;
  language: UiLanguage;
}) {
  const vi = language === 'vi';
  const ui = (text: string) => translateFixedUi(text, language);
  const practice = results.filter(({ grade }) => grade === 'again' || grade === 'hard');
  const date = new Intl.DateTimeFormat(vi ? 'vi-VN' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      <div className="rd-complete-icon">
        <Check aria-hidden="true" size={32} />
      </div>
      <h1 tabIndex={-1}>{t(language, 'sessionComplete')}</h1>
      <p>
        {vi
          ? `Đã lưu ${results.length} lượt ôn`
          : `${results.length} ${results.length === 1 ? 'review' : 'reviews'} saved`}{' '}
        · <strong>{name}</strong>
      </p>
      <dl className="rd-done-stats">
        {REVIEW_GRADES.map((grade) => (
          <div key={grade} className={`rd-grade-${grade}`}>
            <dt>{ui(REVIEW_GRADE_LABELS[grade])}</dt>
            <dd>{results.filter((result) => result.grade === grade).length}</dd>
          </div>
        ))}
      </dl>
      {practice.length > 0 && (
        <details className="rd-follow-up">
          <summary>
            {vi ? 'Từ cần luyện thêm' : 'Words to revisit'} ({practice.length})
          </summary>
          <ul>
            {practice.map(({ word, meaning, dueAt }, index) => (
              <li key={index}>
                <span>
                  <strong>{word}</strong>
                  {meaning && ` · ${meaning}`}
                </span>
                <time dateTime={dueAt}>
                  {vi ? 'Lần ôn tiếp theo' : 'Next review'} · {date.format(new Date(dueAt))}
                </time>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
