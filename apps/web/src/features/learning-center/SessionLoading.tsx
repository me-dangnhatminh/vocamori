import type { UiLanguage } from '@vocamori/shared/i18n';

export function SessionLoading({ language }: { language: UiLanguage }) {
  return (
    <main className="lc-shell lc-home-page">
      <p role="status">{language === 'vi' ? 'Đang mở trang học của bạn…' : 'Opening your learning space…'}</p>
    </main>
  );
}
