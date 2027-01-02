import { pathToFileURL } from 'node:url';
import { buildPreview } from './build-preview.ts';
import { passageCard } from './browser/card.ts';
import { withChromium } from './browser/devtools.ts';
import { checkPreview } from './browser/preview.ts';
import { checkReplay } from './browser/replay.ts';

const replay = process.argv[2];
const url = replay ? pathToFileURL(replay).href : buildPreview();

await withChromium(async (page) => {
  const card = passageCard(page);
  for (const width of [320, 1280]) {
    await page.navigate(url, width, replay ? '#examples option' : '#grammar .study');
    await card.checkLayout();
    if (replay) {
      const method = await checkReplay(card);
      console.log(`Passage Card ${method} passed at ${width}px`);
    } else {
      await checkPreview(card);
      console.log(`Passage Card passed at ${width}px`);
    }
  }
});
