'use client';

import { ChevronDown, LogOut, Menu, Moon, Sun } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useTheme } from '@vocamori/ui';
import { useLearningCenter } from './LearningCenterContext';
import { learningCenterDestinations } from './LearningCenterNav';
import { LanguagePicker } from './LanguagePicker';
import { t, translateFixedUi } from '@vocamori/shared/i18n';

export function LearningCenterMenu() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut, signingOut, uiLanguage } = useLearningCenter();
  const { theme, setTheme } = useTheme();
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const isLight = theme === 'light';
  const themeLabel = t(uiLanguage, isLight ? 'switchToDarkTheme' : 'switchToLightTheme');

  function closeMenu() {
    if (menuRef.current) menuRef.current.open = false;
  }

  useEffect(() => {
    function dismissOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) closeMenu();
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !menuRef.current?.open) return;
      closeMenu();
      menuRef.current.querySelector('summary')?.focus();
    }
    document.addEventListener('pointerdown', dismissOnOutsideClick);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOnOutsideClick);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, []);

  return (
    <details className="lc-youtube-nav-menu" ref={menuRef}>
      <summary aria-label={ui('Learning Center menu')} title={ui('Learning Center menu')}>
        <Menu aria-hidden="true" size={17} strokeWidth={1.8} />
        <span className="lc-menu-trigger-label">{ui('Menu')}</span>
        <ChevronDown className="lc-menu-chevron" aria-hidden="true" size={14} />
      </summary>
      <div className="lc-studio-menu-panel">
        <div className="lc-studio-menu-heading">
          <span>VocaMori</span>
          <strong>Learning Center</strong>
        </div>
        <nav aria-label={ui('Learning Center pages')}>
          {learningCenterDestinations.map((item) => {
            const active = item.matches(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeMenu}
                className={`lc-studio-menu-link${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <item.icon aria-hidden="true" size={18} strokeWidth={1.8} />
                <span>
                  {item.label === 'Learning'
                    ? t(uiLanguage, 'learning')
                    : item.label === 'Settings'
                      ? t(uiLanguage, 'settingsTitle')
                      : ui(item.label)}
                </span>
                {active && <small>{ui('Current')}</small>}
              </Link>
            );
          })}
        </nav>
        <div className="lc-studio-menu-account">
          <LanguagePicker />
          <button type="button" onClick={() => setTheme(isLight ? 'dark' : 'light')}>
            {isLight ? (
              <Moon aria-hidden="true" size={17} strokeWidth={1.8} />
            ) : (
              <Sun aria-hidden="true" size={17} strokeWidth={1.8} />
            )}
            {themeLabel}
          </button>
          <span title={user?.email}>{user?.email}</span>
          <button
            type="button"
            disabled={signingOut}
            aria-busy={signingOut}
            onClick={() => void signOut().then(() => router.replace('/'))}
          >
            <LogOut aria-hidden="true" size={17} strokeWidth={1.8} />
            {t(uiLanguage, signingOut ? 'signingOut' : 'signOut')}
          </button>
        </div>
      </div>
    </details>
  );
}
