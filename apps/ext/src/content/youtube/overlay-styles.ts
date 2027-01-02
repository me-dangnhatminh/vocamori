import cardStyles from '@vocamori/learning-ui/card.css?inline';
import tokens from '@vocamori/ui/tokens.css?inline';
import { lucideIcon } from '../../ui/icons';
import controls from './learning-controls.css?inline';
import styles from './overlay.css?inline';
import lessonStyles from './lesson.css?inline';
import deckStyles from './study.css?inline';
import practiceStyles from './practice.css?inline';

const glyphs = {
  panel: 'panelRight',
  focus: 'focus',
  follow: 'locateFixed',
  more: 'ellipsis',
  search: 'search',
  close: 'x',
  check: 'squareCheck',
  play: 'play',
  volume: 'volume2',
  mic: 'mic',
  stop: 'square',
  back: 'chevronLeft',
  prev: 'chevronLeft',
  replay: 'rotateCcw',
  next: 'chevronRight',
  pause: 'pause',
  loop: 'repeat',
  shadow: 'audioLines',
  dictate: 'keyboard',
  translate: 'languages',
  eye: 'eye',
  hint: 'lightbulb',
  sliders: 'slidersHorizontal',
  delete: 'trash2',
  history: 'bookOpen',
  tools: 'settings',
  save: 'bookmark',
  studio: 'externalLink',
};

// Only bundled icon paths are embedded in the stylesheet. Caption text stays in text nodes.
const icons = Object.entries(glyphs)
  .map(
    ([control, name]) =>
      `:is([data-control="${control}"],[data-icon="${control}"])::before{content:"";mask:url("data:image/svg+xml,${encodeURIComponent(lucideIcon(name).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}") center/contain no-repeat}`,
  )
  .join('');
export const YOUTUBE_OVERLAY_STYLES =
  tokens + styles + lessonStyles + practiceStyles + deckStyles + controls + icons + cardStyles;
