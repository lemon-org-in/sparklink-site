import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, alone, closeBrowser } from './helpers.mjs';

const site = await serve();
after(async () => { await closeBrowser(); await site.close(); });
const LEVELS = [2, 8, 15];
const ready = (page) => page.waitForSelector('#level button[aria-label="Turn tile 1"]', { timeout: 12000 });

// Plays the level on show the way a visitor would: one tap, two taps to turn back, or two turns with a pause.
const solve = (page, n) => page.evaluate(async (number) => {
  const game = new Spark.Game(Spark.level(number)), tiles = [...document.querySelectorAll('#level .grid button')], wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const left = tiles.map((_, k) => game.pz.base[k] ? game.steps(k) : 0);
  left.forEach((s, k) => { if (s) tiles[k].click(); if (s === 3) tiles[k].click(); });
  await wait(500);
  left.forEach((s, k) => { if (s === 2) tiles[k].click(); });
  await wait(300);
}, n);

describe('the level on the home page', () => {
  test('winning all three levels ends with the lit street', alone(site.url + '/', {}, async ({ page, errors }) => {
    await ready(page);
    await page.evaluate(() => { window.won = []; document.addEventListener('level:won', (e) => won.push(e.detail)); });
    for (const [i, n] of LEVELS.entries()) {
      assert.match(await page.$eval('#level', (e) => e.innerText), new RegExp(`Level ${i + 1} of 3`));
      await solve(page, n);
      if (i === 0) assert.match(await page.$eval('#level', (e) => e.innerText), /First lights on in \d+ moves?/);
      if (i < 2) { assert.equal(await page.$eval('#level .next', (b) => b.textContent), 'Next level'); await page.click('#level .next'); }
    }
    await page.waitForFunction(() => document.getElementById('level').innerText.includes('You lit the whole street!'), { timeout: 12000 });
    const won = await page.evaluate(() => won);
    assert.deepEqual(won.map((w) => w.number), [1, 2, 3]);
    for (const w of won) { assert.equal(w.stars, 3); assert.ok(w.moves > 0); }
    await page.click('#level .next');
    assert.match(await page.$eval('#level', (e) => e.innerText), /Level 1 of 3/);
    assert.deepEqual(errors, []);
  }));

  test('a mouse click turns a tile and a double click turns it back', alone(site.url + '/', {}, async ({ page }) => {
    await ready(page);
    const tile = '#level button[aria-label="Turn tile 2"]', moves = () => page.$eval('#level .cnt', (e) => e.innerText.trim());
    await page.click(tile); await page.waitForFunction(() => /1 move\b/.test(document.querySelector('#level .cnt').innerText));
    await new Promise((r) => setTimeout(r, 450));
    await page.click(tile, { count: 2 }); await new Promise((r) => setTimeout(r, 400));
    assert.match(await moves(), /^2 moves/);
    await page.click('#level [aria-label="Start this level again"]');
    assert.match(await moves(), /^0 moves/);
  }));

  test('the keyboard turns a tile', alone(site.url + '/', {}, async ({ page }) => {
    await ready(page); await page.focus('#level button[aria-label="Turn tile 2"]'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => /1 move\b/.test(document.querySelector('#level .cnt').innerText), { timeout: 12000 });
  }));

  test('the board changes with the device to night colours', alone(site.url + '/', { still: true }, async ({ page }) => {
    await ready(page); await page.evaluate(() => document.fonts.ready);
    const ink = () => page.$eval('#level canvas', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 80 && d[i + 2] < 80) dark++; return dark; });
    const day = await ink(); assert.ok(day > 100, `${day} dark pixels by day`);
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(await ink() < day / 5);
  }));

  for (const [width, height, side, tile] of [[390, 844, 240, 44], [844, 390, 260, 44], [320, 568, 200, 44], [3440, 1440, 400, 44]]) test(`the board has room at ${width}x${height}`, alone(site.url + '/', { width, height }, async ({ page }) => {
    await ready(page);
    const b = await page.$eval('#level .grid', (e) => { const p = e.parentElement.getBoundingClientRect(), t = e.querySelector('button').getBoundingClientRect(); return { side: Math.min(p.width, p.height), tile: Math.min(t.width, t.height), bottom: document.querySelector('#level .msg').getBoundingClientRect().bottom }; });
    assert.ok(b.side >= side, `board ${b.side}px`); assert.ok(b.tile >= tile, `tile ${b.tile}px`);
    if (width < 900) assert.ok(b.bottom <= height, `level ends at ${b.bottom}px`);
  }));

  test('the plain board stays if the game script does not load', alone(site.url + '/', { block: ['spark.js'] }, async ({ page }) => {
    assert.ok(await page.$eval('#level svg', (s) => s.getBoundingClientRect().width > 200));
  }));
});
