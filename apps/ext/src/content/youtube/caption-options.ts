import type { YoutubePreferences } from '@vocamori/shared';

// One selection across the player and lesson. A saved "full" overlay remains static.
export const flows = ['karaoke', 'progressive', 'word', 'line', 'full', 'listen'] as const;
type Flow = (typeof flows)[number];
export function currentFlow({ youtubeDisplay, youtubeGuide }: YoutubePreferences): Flow {
  if (youtubeDisplay !== 'karaoke') return youtubeDisplay;
  return youtubeGuide === 'progress' ? 'karaoke' : youtubeGuide === 'off' ? 'full' : youtubeGuide;
}
export function flowPatch(value: Flow): Partial<YoutubePreferences> {
  if (value === 'listen' || value === 'progressive') return { youtubeDisplay: value };
  if (value === 'full') return { youtubeDisplay: 'full', youtubeGuide: 'off' };
  return { youtubeDisplay: 'karaoke', youtubeGuide: value === 'karaoke' ? 'progress' : value };
}
export function flowNames(vi: boolean) {
  return {
    karaoke: vi ? 'Karaoke · màu chạy' : 'Karaoke',
    progressive: vi ? 'Hiện dần' : 'Gradual',
    word: vi ? 'Từng từ' : 'Current word',
    line: vi ? 'Cả câu' : 'Whole line',
    full: vi ? 'Tĩnh' : 'Static',
    listen: vi ? 'Ẩn đến khi nhấn' : 'Tap to reveal',
  };
}
export function inkNames(vi: boolean) {
  return {
    mint: vi ? 'Bạc hà' : 'Mint',
    sky: vi ? 'Xanh trời' : 'Sky',
    rose: vi ? 'Hồng' : 'Rose',
  };
}
