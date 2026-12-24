'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getLanguageOptions,
  isSelectableLanguageCode,
  TRANSLATION_ENGINE_CATALOG,
  t,
  translateFixedUi,
  type UiLanguage,
} from '@vocamori/shared';
import { Button, Input, Select, useTheme } from '@vocamori/ui';
import '@vocamori/ui/styles.css';
import './settings.css';
import { VoiceSettings, type VoicePreferences } from '@vocamori/learning-ui/voice-settings';
import { SessionLoading } from '../learning-center/SessionLoading';
import { LearningCenterNav } from '../learning-center/LearningCenterNav';
import { useLearningCenter } from '../learning-center/LearningCenterContext';

export default function SettingsPage() {
  const router = useRouter();
  const { ready, user, preferences, updatePreferences, uiLanguage, setUiLanguage } = useLearningCenter();
  const { theme, setTheme } = useTheme();
  const copy = (en: string, vi: string) => (uiLanguage === 'vi' ? vi : en);
  const [draft, setDraft] = useState(preferences);
  const [voiceChanges, setVoiceChanges] = useState<Partial<VoicePreferences>>({});
  const [language, setLanguage] = useState<UiLanguage>(uiLanguage);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<'saved' | 'error' | ''>('');
  const dirty = useRef(false);
  const languageSyncPending = useRef(false);
  const owner = useRef(user?.id);

  useEffect(() => {
    if (ready && !user) router.replace('/');
  }, [ready, user, router]);
  useEffect(() => {
    if (owner.current !== user?.id) {
      owner.current = user?.id;
      setVoiceChanges({});
      dirty.current = false;
      languageSyncPending.current = false;
      setStatus('');
    }
    if (!dirty.current) {
      setDraft(preferences);
      setLanguage(uiLanguage);
    }
  }, [preferences, uiLanguage, user?.id]);
  if (!ready) return <SessionLoading language={uiLanguage} />;
  if (!user) return null;

  const change = (patch: Partial<typeof draft>) => {
    dirty.current = true;
    setStatus('');
    setDraft((previous) => ({ ...previous, ...patch }));
  };
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const savingOwner = owner.current;
    setSaving(true);
    setStatus('');
    try {
      await updatePreferences({
        sourceLanguage: draft.sourceLanguage,
        targetLanguage: draft.targetLanguage,
        translationEngine: draft.translationEngine,
        captionEngine: draft.captionEngine,
        siliconflowModel: draft.siliconflowModel,
        ...voiceChanges,
      });
      if (owner.current !== savingOwner) return;
      if (language !== uiLanguage || languageSyncPending.current) {
        languageSyncPending.current = true;
        await setUiLanguage(language);
        if (owner.current !== savingOwner) return;
        languageSyncPending.current = false;
      }
      dirty.current = false;
      setVoiceChanges({});
      setStatus('saved');
    } catch {
      if (owner.current === savingOwner) setStatus('error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="lc-shell lc-settings-page">
      <LearningCenterNav skipTo="settings-content" />
      <div className="lc-settings-content">
        <header id="settings-content" tabIndex={-1}>
          <h1>{t(uiLanguage, 'settingsTitle')}</h1>
          <p>{t(uiLanguage, 'settingsIntro')}</p>
        </header>
        <div className="lc-settings-layout">
          <form onSubmit={(event) => void save(event)} aria-busy={saving} className="lc-settings-form">
            <fieldset disabled={saving}>
              <legend>{copy('Languages', 'Ngôn ngữ')}</legend>
              <div className="lc-settings-fields lc-settings-trio">
                <label>
                  {t(uiLanguage, 'language')}
                  <Select
                    disabled={saving}
                    aria-label={t(uiLanguage, 'language')}
                    aria-describedby="settings-language-hint"
                    value={language}
                    onChange={(event) => {
                      dirty.current = true;
                      setLanguage(event.target.value as UiLanguage);
                      setStatus('');
                    }}
                  >
                    <option value="en">English</option>
                    <option value="vi">Tiếng Việt</option>
                  </Select>
                  <small id="settings-language-hint">{copy('Menus and buttons', 'Trình đơn và nút bấm')}</small>
                </label>
                <label>
                  {t(uiLanguage, 'learningLanguage')}
                  <Select
                    disabled={saving}
                    value={draft.sourceLanguage}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (isSelectableLanguageCode(next)) change({ sourceLanguage: next });
                    }}
                  >
                    {getLanguageOptions(draft.sourceLanguage).map((item) => {
                      const legacy = !isSelectableLanguageCode(item.code);
                      return (
                        <option key={item.code} value={item.code} disabled={legacy} hidden={legacy}>
                          {legacy ? translateFixedUi(item.label, uiLanguage) : item.nativeLabel}
                        </option>
                      );
                    })}
                  </Select>
                </label>
                <label>
                  {t(uiLanguage, 'translationLanguage')}
                  <Select
                    disabled={saving}
                    value={draft.targetLanguage}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (isSelectableLanguageCode(next)) change({ targetLanguage: next });
                    }}
                  >
                    {getLanguageOptions(draft.targetLanguage).map((item) => {
                      const legacy = !isSelectableLanguageCode(item.code);
                      return (
                        <option key={item.code} value={item.code} disabled={legacy} hidden={legacy}>
                          {legacy ? translateFixedUi(item.label, uiLanguage) : item.nativeLabel}
                        </option>
                      );
                    })}
                  </Select>
                </label>
              </div>
            </fieldset>
            <fieldset disabled={saving}>
              <legend>{copy('Translation engines', 'Công cụ dịch')}</legend>
              <div className="lc-settings-fields">
                <label>
                  {t(uiLanguage, 'textEngine')}
                  <Select
                    disabled={saving}
                    value={draft.translationEngine}
                    onChange={(event) => change({ translationEngine: event.target.value })}
                  >
                    {TRANSLATION_ENGINE_CATALOG.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  {t(uiLanguage, 'captionEngine')}
                  <Select
                    disabled={saving}
                    value={draft.captionEngine}
                    onChange={(event) => change({ captionEngine: event.target.value })}
                  >
                    {TRANSLATION_ENGINE_CATALOG.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="lc-settings-model">
                  {t(uiLanguage, 'modelLabel')}
                  <Input
                    disabled={saving}
                    value={draft.siliconflowModel}
                    maxLength={100}
                    spellCheck={false}
                    aria-describedby="model-hint"
                    onChange={(event) => change({ siliconflowModel: event.target.value })}
                  />
                  <small id="model-hint">
                    {t(uiLanguage, 'modelHint')}{' '}
                    {copy('Applies when you choose SiliconFlow.', 'Áp dụng khi bạn chọn SiliconFlow.')}
                  </small>
                </label>
              </div>
            </fieldset>
            <VoiceSettings
              key={user.id}
              draft={{ ...preferences, sourceLanguage: draft.sourceLanguage, ...voiceChanges }}
              uiLanguage={uiLanguage}
              disabled={saving}
              onChange={(patch) => {
                dirty.current = true;
                setStatus('');
                setVoiceChanges((previous) => ({ ...previous, ...patch }));
              }}
            />
            <div className="lc-settings-save">
              <Button type="submit" loading={saving}>
                {saving ? t(uiLanguage, 'saving') : t(uiLanguage, 'saveSettings')}
              </Button>
              {status ? (
                <p role={status === 'error' ? 'alert' : 'status'}>
                  {t(uiLanguage, status === 'error' ? 'settingsError' : 'settingsSaved')}
                </p>
              ) : (
                <p>
                  {dirty.current
                    ? copy('You have unsaved changes.', 'Bạn có thay đổi chưa lưu.')
                    : copy('These preferences sync with your account.', 'Các tùy chọn này được đồng bộ với tài khoản.')}
                </p>
              )}
            </div>
          </form>
          <div className="lc-settings-personal">
            <section className="lc-settings-appearance" aria-labelledby="appearance-title">
              <h2 id="appearance-title">{t(uiLanguage, 'appearance')}</h2>
              <label className="lc-settings-visually-hidden" htmlFor="settings-theme">
                {t(uiLanguage, 'appearance')}
              </label>
              <Select
                id="settings-theme"
                value={theme === 'dark' ? 'dark' : 'light'}
                onChange={(event) => setTheme(event.target.value === 'dark' ? 'dark' : 'light')}
              >
                <option value="light">{t(uiLanguage, 'lightTheme')}</option>
                <option value="dark">{t(uiLanguage, 'darkTheme')}</option>
              </Select>
              <p>{t(uiLanguage, 'studyThemeNote')}</p>
            </section>
            <section aria-labelledby="settings-account">
              <h2 id="settings-account">{t(uiLanguage, 'account')}</h2>
              <p>{user.email}</p>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
