"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SUPPORTED_LANGUAGES, TRANSLATION_ENGINE_CATALOG, t, type UiLanguage } from "@lingora/shared";
import { Button, Input, Select, useTheme } from "@lingora/ui";
import "@lingora/ui/styles.css";
import "./settings.css";
import { LearningCenterNav } from "../../features/learning-center/LearningCenterNav";
import { useLearningCenter } from "../../features/learning-center/LearningCenterContext";

export default function SettingsPage() {
  const router = useRouter();
  const { ready, user, preferences, updatePreferences, uiLanguage, setUiLanguage } = useLearningCenter();
  const { theme, setTheme } = useTheme();
  const [draft, setDraft] = useState(preferences);
  const [language, setLanguage] = useState<UiLanguage>(uiLanguage);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"saved" | "error" | "">("");
  const dirty = useRef(false);
  const owner = useRef(user?.id);

  useEffect(() => { if (ready && !user) router.replace("/"); }, [ready, user, router]);
  useEffect(() => {
    if (owner.current !== user?.id) { owner.current = user?.id; dirty.current = false; }
    if (!dirty.current) { setDraft(preferences); setLanguage(uiLanguage); }
  }, [preferences, uiLanguage, user?.id]);
  if (!ready || !user) return null;

  const change = (patch: Partial<typeof draft>) => {
    dirty.current = true; setStatus(""); setDraft(previous => ({ ...previous, ...patch }));
  };
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setStatus("");
    try {
      await updatePreferences({ sourceLanguage: draft.sourceLanguage, targetLanguage: draft.targetLanguage,
        translationEngine: draft.translationEngine, captionEngine: draft.captionEngine,
        siliconflowModel: draft.siliconflowModel });
      if (language !== uiLanguage) await setUiLanguage(language);
      dirty.current = false; setStatus("saved");
    } catch { setStatus("error"); }
    finally { setSaving(false); }
  }

  return <main className="lc-shell lc-settings-page">
    <LearningCenterNav />
    <section className="lc-settings-content">
      <h1>{t(uiLanguage, "settingsTitle")}</h1>
      <p>{t(uiLanguage, "settingsIntro")}</p>
      <form onSubmit={event => void save(event)} className="lc-settings-form">
        <label>{t(uiLanguage, "language")}<Select disabled={saving} value={language} onChange={event => { dirty.current = true; setLanguage(event.target.value as UiLanguage); setStatus(""); }}>
          <option value="en">English</option><option value="vi">Tiếng Việt</option>
        </Select></label>
        <label>{t(uiLanguage, "learningLanguage")}<Select disabled={saving} value={draft.sourceLanguage} onChange={event => change({ sourceLanguage: event.target.value })}>
          {SUPPORTED_LANGUAGES.map(item => <option key={item.code} value={item.code}>{item.nativeLabel}</option>)}
        </Select></label>
        <label>{t(uiLanguage, "translationLanguage")}<Select disabled={saving} value={draft.targetLanguage} onChange={event => change({ targetLanguage: event.target.value })}>
          {SUPPORTED_LANGUAGES.map(item => <option key={item.code} value={item.code}>{item.nativeLabel}</option>)}
        </Select></label>
        <label>{t(uiLanguage, "textEngine")}<Select disabled={saving} value={draft.translationEngine} onChange={event => change({ translationEngine: event.target.value })}>
          {TRANSLATION_ENGINE_CATALOG.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select></label>
        <label>{t(uiLanguage, "captionEngine")}<Select disabled={saving} value={draft.captionEngine} onChange={event => change({ captionEngine: event.target.value })}>
          {TRANSLATION_ENGINE_CATALOG.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select></label>
        <label>{t(uiLanguage, "modelLabel")}<Input disabled={saving} value={draft.siliconflowModel} maxLength={100} aria-describedby="model-hint" onChange={event => change({ siliconflowModel: event.target.value })} />
          <small id="model-hint">{t(uiLanguage, "modelHint")}</small></label>
        <Button type="submit" loading={saving}>{saving ? t(uiLanguage, "saving") : t(uiLanguage, "saveSettings")}</Button>
        {status && <p role={status === "error" ? "alert" : "status"}>{t(uiLanguage, status === "error" ? "settingsError" : "settingsSaved")}</p>}
      </form>
      <section className="lc-settings-appearance" aria-labelledby="appearance-title">
        <h2 id="appearance-title">{t(uiLanguage, "appearance")}</h2>
        <label>{t(uiLanguage, "appearance")}<Select value={theme === "dark" ? "dark" : "light"} onChange={event => setTheme(event.target.value === "dark" ? "dark" : "light")}>
          <option value="light">{t(uiLanguage, "lightTheme")}</option><option value="dark">{t(uiLanguage, "darkTheme")}</option>
        </Select></label>
        <p>{t(uiLanguage, "studyThemeNote")}</p>
      </section>
      <section><h2>{t(uiLanguage, "account")}</h2><p>{user.email}</p></section>
    </section>
  </main>;
}
