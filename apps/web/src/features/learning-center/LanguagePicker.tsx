"use client";

import { t, type UiLanguage } from "@lingora/shared/i18n";
import { useLearningCenter } from "./LearningCenterContext";
import { useState } from "react";

export function LanguagePicker() {
  const { uiLanguage, setUiLanguage } = useLearningCenter();
  const [error, setError] = useState("");
  return <label className="lc-language-picker">
    <select className="lc-language-select" aria-label={t(uiLanguage, "language")} value={uiLanguage} onChange={event => {
      setError("");
      void setUiLanguage(event.target.value as UiLanguage).catch(() => setError(uiLanguage === "vi" ? "Không thể đồng bộ ngôn ngữ." : "Unable to sync language."));
    }}>
      <option value="en">English</option><option value="vi">Tiếng Việt</option>
    </select>
    {error && <span role="status">{error}</span>}
  </label>;
}
