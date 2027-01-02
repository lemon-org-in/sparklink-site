import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, alone, closeBrowser } from './helpers.mjs';

const site = await serve(), home = site.url + '/';
after(async () => { await closeBrowser(); await site.close(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const go = (page, selector) => page.evaluate((s) => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector(s).scrollIntoView({ block: 'center' }); }, selector);
// A fingerprint of every drawn canvas, or 'empty' for one with nothing on it.
// The first reading makes Chrome store a canvas in another way, which changes a few edge pixels, so only the second counts.
const drawings = async (page) => { await fingerprints(page); return fingerprints(page); };
const fingerprints = (page) => page.$$eval('canvas', (all) => all.filter((c) => c.getBoundingClientRect().width && !c.closest('[hidden]')).map((c) => {
  const d = c.width && c.height ? c.getContext('2d').getImageData(0, 0, c.width, c.height).data : [];
  let sum = 0, ink = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3]) ink++; sum = (sum * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3] * 11) >>> 0; }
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
    const first = await drawings(page); assert.ok(first.length >= 10, first.join()); assert.deepEqual(first.filter((d) => d.endsWith('empty')), []);
    await wait(1000); assert.deepEqual(await drawings(page), first); assert.deepEqual(errors, []);
  }));
});
