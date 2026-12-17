'use client';

import { t, type UiLanguage } from '@vocamori/shared/i18n';
import { useLearningCenter } from './LearningCenterContext';
import { useState } from 'react';

export function LanguagePicker() {
  const { uiLanguage, setUiLanguage } = useLearningCenter();
  const [error, setError] = useState(false);
  return (
    <label className="lc-language-picker">
      <select
        className="lc-language-select"
        aria-label={t(uiLanguage, 'language')}
        value={uiLanguage}
        onChange={(event) => {
          setError(false);
          void setUiLanguage(event.target.value as UiLanguage).catch(() => setError(true));
        }}
      >
        <option value="en">English</option>
        <option value="vi">Tiếng Việt</option>
      </select>
      {error && <span role="status">{t(uiLanguage, 'languageSyncError')}</span>}
    </label>
  );
}
