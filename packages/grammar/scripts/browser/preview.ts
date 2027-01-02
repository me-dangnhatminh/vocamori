import assert from 'node:assert/strict';
import type { Card } from './card.ts';

export async function checkPreview(card: Card) {
  const { click, evaluate, checkLayout, highlighted, press, source, checkTabs } = card;
  async function submit(text: string) {
    await click('#custom');
    assert.equal(await evaluate('document.activeElement.id'), 'input');
    await evaluate(`document.getElementById('input').value=${JSON.stringify(text)}`);
    await checkLayout();
    await click('[type=submit]');
    // The closed dialog can leave the pointer over a different note's hover preview.
    await card.movePointer(1, 1);
  }

  const text = await source();
  assert.equal(await evaluate('document.querySelectorAll("#grammar .study").length'), 3);
  assert.deepEqual(await highlighted(), ['to', 'catch', 'the', 'first', 'light']);
  await click('#grammar button:nth-child(2)');
  assert.deepEqual(await highlighted(), ['As', 'the', 'sun', 'rose']);
  await press('Tab', 9);
  await press(' ', 32);
  assert.deepEqual(await highlighted(), ['turned', 'gold']);

  await checkTabs(text, ['turned', 'gold']);

  const repeated = '🍁 Cafe\u0301.\nHas she eaten yet? I’ve gone. I’ve gone.';
  await submit(repeated);
  assert.equal(await source(), repeated.normalize('NFC'));
  assert.deepEqual(await highlighted(), ['Has', 'eaten']);
  await click('#grammar button:last-child');
  assert.deepEqual(await highlighted(), ['’ve gone']);
  assert.equal(
    await evaluate('Number(document.querySelector("#source .highlight").dataset.offset)'),
    repeated.normalize('NFC').lastIndexOf('’'),
  );
  await submit('<img src=x> ' + 'x'.repeat(300));
  assert.equal(await evaluate('document.querySelectorAll("#source img,#grammar .study,#source .highlight").length'), 0);
  await checkLayout();
  await click('#custom');
  await press('Escape', 27);
  assert.equal(
    await evaluate('document.querySelector("#editor").open || document.querySelector("#card").hidden'),
    false,
  );
}
