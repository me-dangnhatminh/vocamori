import assert from 'node:assert/strict';
import type { Page } from './devtools.ts';

export function passageCard(page: Page) {
  const { evaluate, click, press } = page;
  const highlighted = () =>
    evaluate<string[]>(`[...document.querySelectorAll('#source .highlight')].map(n=>n.textContent)`);
  const source = () => evaluate<string>(`document.getElementById('source').textContent`);
  async function checkLayout() {
    const fits = await evaluate<boolean>(`
      document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('#card,#source,#tabs,#grammar,.bar,#editor')].every(el => el.scrollWidth <= el.clientWidth + 1)
    `);
    assert.equal(fits, true, 'Passage Card overflows its container');
  }

  async function checkTabs(original: string, selection: string[]) {
    await click('#tab-grammar');
    await press('ArrowLeft', 37);
    assert.equal(await evaluate('document.activeElement.id'), 'tab-vocabulary');
    await press('ArrowRight', 39);
    assert.equal(await source(), original);
    assert.deepEqual(await highlighted(), selection);
  }

  return { ...page, highlighted, source, checkLayout, checkTabs };
}
export type Card = ReturnType<typeof passageCard>;
