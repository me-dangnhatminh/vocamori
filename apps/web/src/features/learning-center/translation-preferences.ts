/** Send a saved model only to SiliconFlow; an empty preference uses the server default. */
export function translationModel(preferences: { translationEngine: string; siliconflowModel?: string }): { model?: string } {
  const model = preferences.siliconflowModel?.trim();
  return preferences.translationEngine === "siliconflow" && model ? { model } : {};
}
