import { t, type UiLanguage } from '@vocamori/shared';

type StorageQuotaArea = { readonly QUOTA_BYTES?: number; getBytesInUse?(keys: null): Promise<number> };

/** Monitor only the documented local storage quota; an unavailable reading is not a warning. */
export function createStorageQuotaWarning(
  element: HTMLElement | null,
  area: StorageQuotaArea,
  language: () => UiLanguage,
) {
  let high = false;
  let version = 0;
  function render() {
    if (!element) return;
    element.hidden = !high;
    element.textContent = high ? t(language(), 'localStorageNearFull') : '';
  }
  async function refresh() {
    const requestVersion = ++version;
    try {
      const limit = area.QUOTA_BYTES;
      if (!area.getBytesInUse || typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0)
        throw new Error('Unavailable');
      const used = await area.getBytesInUse(null);
      if (requestVersion !== version) return;
      high = Number.isFinite(used) && used >= 0 && used >= limit * 0.8;
    } catch {
      if (requestVersion !== version) return;
      high = false;
    }
    render();
  }
  return { refresh, render };
}
