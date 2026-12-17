import { ArrowRight, Layers3, MessageSquareText, Play } from 'lucide-react';
import Link from 'next/link';
import type { UiLanguage } from '@vocamori/shared/i18n';

export function PracticePaths({ language, compact = false }: { language: UiLanguage; compact?: boolean }) {
  const copy = (en: string, vi: string) => (language === 'vi' ? vi : en);
  const Heading = compact ? 'h3' : 'h2';
  const paths = [
    {
      href: '/learning/vocab',
      icon: Layers3,
      title: compact ? copy('Words and decks', 'Từ vựng và bộ từ') : copy('Vocabulary review', 'Ôn từ vựng'),
      description: copy(
        'Practice with flashcards, fill in missing words or take a quiz.',
        'Luyện thẻ ghi nhớ, điền từ còn thiếu hoặc làm trắc nghiệm.',
      ),
      action: copy('Open vocabulary', 'Mở thư viện từ vựng'),
    },
    {
      href: '/learning/youtube',
      icon: Play,
      title: compact ? copy('Learn with a video', 'Học qua video') : copy('Video lessons', 'Bài học qua video'),
      description: copy(
        'Replay a caption, repeat it aloud and save new words.',
        'Nghe lại từng câu, nói theo phụ đề và lưu từ mới.',
      ),
      action: copy('Choose a video', 'Chọn video'),
    },
    {
      href: '/learning/vocab?tab=sentences',
      icon: MessageSquareText,
      title: copy('Saved sentences', 'Câu đã lưu'),
      description: copy(
        'Listen to a saved sentence, type it and check your answer.',
        'Nghe câu đã lưu, gõ lại rồi kiểm tra đáp án.',
      ),
      action: copy('Open sentences', 'Mở danh sách câu'),
    },
  ];
  return (
    <div className={compact ? 'lc-index-cards' : 'lc-index-cards lc-index-paths'}>
      {paths.map(({ href, icon: Icon, title, description, action }) => (
        <Link className="lc-index-card" key={href} href={href}>
          <span className="lc-path-icon">
            <Icon aria-hidden="true" size={23} />
          </span>
          <div>
            <Heading>{title}</Heading>
            <p>{description}</p>
          </div>
          <span className="lc-practice-action">
            {!compact && action}
            <ArrowRight aria-hidden="true" size={18} />
          </span>
        </Link>
      ))}
    </div>
  );
}
