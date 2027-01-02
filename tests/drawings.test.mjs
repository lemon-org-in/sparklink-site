import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, alone, closeBrowser } from './helpers.mjs';

const site = await serve(), home = site.url + '/';
after(async () => { await closeBrowser(); await site.close(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const go = (page, selector) => page.evaluate((s) => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector(s).scrollIntoView({ block: 'center' }); }, selector);
// Every drawn canvas as a small picture, with 'empty' for one that has nothing on it. Reading the small copy is quick and leaves the page's own canvas alone.
const drawings = (page) => page.$$eval('canvas', (all) => all.filter((c) => c.getBoundingClientRect().width && !c.closest('[hidden]')).map((c) => {
  const copy = document.createElement('canvas'); copy.width = copy.height = 160;
  const x = copy.getContext('2d', { willReadFrequently: true }); if (c.width && c.height) x.drawImage(c, 0, 0, 160, 160);
  const d = x.getImageData(0, 0, 160, 160).data; let sum = 0, ink = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3]) ink++; sum = (sum * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3] * 11) >>> 0; }
  return (c.dataset.calm || c.dataset.screen || c.className || c.parentElement.dataset.scene || c.parentElement.className) + ':' + (ink > 20 ? sum : 'empty');
}));

describe('the drawings', () => {
  test('the lesson boards change with the device to night colours', alone(home, { still: true }, async ({ page }) => {
    await go(page, '#rules'); await wait(300);
    const pick = (all) => all.filter((d) => /^(tap|bulbs|moves|show)/.test(d)), day = pick(await drawings(page));
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }]); await wait(300);
    const night = pick(await drawings(page)); assert.equal(day.length, 4); day.forEach((d, i) => assert.notEqual(night[i], d));
  }));

  for (const [width, height] of [[1280, 800], [390, 844]]) test(`with less movement every drawing is finished and still at ${width}px`, alone(home, { width, height, still: true }, async ({ page, errors }) => {
    for (const s of ['.rules', '.teases', '#city', '#bosses', '#all']) { await go(page, s); await wait(200); }
    // A busy computer may need longer to draw them all.
    let first = await drawings(page); for (let i = 0; i < 40 && first.some((d) => d.endsWith('empty')); i++) { await wait(300); first = await drawings(page); }
    assert.ok(first.length >= 10, first.join()); assert.deepEqual(first.filter((d) => d.endsWith('empty')), []);
    await wait(1000); assert.deepEqual(await drawings(page), first); assert.deepEqual(errors, []);
  }));
});
