'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BookOpenCheck, House, Layers3, LogOut, Moon, Settings, Sun, Video } from 'lucide-react';
import { useTheme } from '@vocamori/ui';
import { useLearningCenter } from './LearningCenterContext';
import { LanguagePicker } from './LanguagePicker';
import { t, translateFixedUi } from '@vocamori/shared/i18n';
import './learning-center-nav.css';

export const learningCenterDestinations = [
  { href: '/home', label: 'Home', icon: House, matches: (path: string) => path === '/home' },
  { href: '/learning', label: 'Learning', icon: BookOpenCheck, matches: (path: string) => path === '/learning' },
  {
    href: '/learning/youtube',
    label: 'YouTube',
    icon: Video,
    matches: (path: string) => path === '/learning/youtube' || path.startsWith('/learning/youtube/'),
  },
  { href: '/learning/vocab', label: 'Review', icon: Layers3, matches: (path: string) => path === '/learning/vocab' },
  { href: '/settings', label: 'Settings', icon: Settings, matches: (path: string) => path === '/settings' },
];

export function LearningCenterNav({ skipTo }: { skipTo?: string } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut, signingOut, uiLanguage } = useLearningCenter();
  const { theme, setTheme } = useTheme();
  const isLight = theme !== 'dark';
  const themeLabel = t(uiLanguage, isLight ? 'switchToDarkTheme' : 'switchToLightTheme');
  return (
    <nav className="lc-nav lc-primary-nav" aria-label={translateFixedUi('Learning Center navigation', uiLanguage)}>
      {skipTo && (
        <a className="lc-skip-link" href={`#${skipTo}`}>
          {uiLanguage === 'vi' ? 'Đến nội dung chính' : 'Skip to content'}
        </a>
      )}
      <Link
        className="lc-nav-brand"
        href="/home"
        aria-label={translateFixedUi('VocaMori Learning Center home', uiLanguage)}
      >
        <img src="/assets/vocamori-logo-horizontal.svg" alt="VocaMori" />
      </Link>
      <div className="lc-nav-links">
        {learningCenterDestinations.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={item.matches(pathname) ? 'lc-nav-link active' : 'lc-nav-link'}
            aria-current={item.matches(pathname) ? 'page' : undefined}
          >
            <item.icon aria-hidden="true" size={16} strokeWidth={1.8} />
            {item.label === 'Home'
              ? t(uiLanguage, 'home')
              : item.label === 'Learning'
                ? t(uiLanguage, 'learning')
                : item.label === 'Review'
                  ? t(uiLanguage, 'review')
                  : item.label === 'Settings'
                    ? t(uiLanguage, 'settingsTitle')
                    : item.label}
          </Link>
        ))}
      </div>
      <div className="lc-primary-nav-actions">
        <LanguagePicker />
        <button
          type="button"
          className="lc-nav-theme"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={() => setTheme(isLight ? 'dark' : 'light')}
        >
          {isLight ? (
            <Moon aria-hidden="true" size={16} strokeWidth={1.8} />
          ) : (
            <Sun aria-hidden="true" size={16} strokeWidth={1.8} />
          )}
        </button>
        <button
          type="button"
          className="lc-nav-signout"
          disabled={signingOut}
          aria-busy={signingOut}
          aria-label={t(uiLanguage, signingOut ? 'signingOut' : 'signOut')}
          onClick={() => void signOut().then(() => router.replace('/'))}
        >
          <LogOut size={17} aria-hidden="true" />
          <span>{t(uiLanguage, signingOut ? 'signingOut' : 'signOut')}</span>
        </button>
      </div>
    </nav>
  );
}
