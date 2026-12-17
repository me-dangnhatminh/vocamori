import { getLanguageOptions, isSelectableLanguageCode } from '@vocamori/shared';

/** Keep the stored value readable without offering it as a new choice. */
export function selectSavedLanguage(select: HTMLSelectElement, value: string, label: (text: string) => string) {
  let saved = select.querySelector<HTMLOptionElement>('[data-saved-language]');
  if (isSelectableLanguageCode(value)) {
    saved?.remove();
  } else {
    const language = getLanguageOptions(value).find((option) => option.code === value);
    if (language) {
      if (!saved) {
        saved = new Option();
        saved.dataset.savedLanguage = '';
        saved.disabled = true;
        saved.hidden = true;
        select.prepend(saved);
      }
      saved.value = language.code;
      saved.text = label(language.label);
    } else {
      saved?.remove();
    }
  }
  select.value = value;
}
