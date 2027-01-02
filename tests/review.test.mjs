// Problems found in the final review: each one has a check here so that it cannot come back.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, alone, closeBrowser, read, textOf } from './helpers.mjs';

const site = await serve(), home = site.url + '/';
after(async () => { await closeBrowser(); await site.close(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const go = (page, selector) => page.evaluate((s) => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector(s).scrollIntoView({ block: 'center' }); }, selector);

describe('what the final review found', () => {
  for (const width of [320, 390]) test(`the city's words and counter never overlap at ${width}px`, alone(home, { width, height: 844, still: true }, async ({ page }) => {
    await go(page, '.tabs'); await page.waitForFunction(() => document.querySelector('.count').textContent, { timeout: 12000 });
    for (const size of ['100%', '130%', '200%']) {
      await page.evaluate((s) => document.documentElement.style.setProperty('font-size', s, 'important'), size);
      for (let part = 0; part < 5; part++) {
        await page.evaluate((i) => document.querySelector(`.tabs [data-pick="${i}"]`).click(), part);
        const hits = await page.evaluate(() => {
          const rects = (e) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()]; };
          const controls = [...rects(document.querySelector('.count')), document.querySelector('.ctl .hold').getBoundingClientRect()];
          return [...document.querySelectorAll('[data-part].on > *')].filter((e) => rects(e).some((a) => controls.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom))).map((e) => e.textContent.slice(0, 30));
        });
        assert.deepEqual(hits, [], `text at ${size}, part ${part + 1}`);
      }
    }
  }));

  test('if drawing is impossible, every word and the still board stay', alone('about:blank', {}, async ({ page }) => {
    await page.evaluateOnNewDocument(() => { HTMLCanvasElement.prototype.getContext = () => null; });
    await page.goto(home, { waitUntil: 'load' });
    for (const s of ['#play', '#city', '#bosses']) { await go(page, s); await wait(200); }
    const shown = (s) => page.$$eval(s, (all) => all.filter((e) => e.getBoundingClientRect().height).length);
    assert.equal(await shown('[data-rule]'), 3); assert.equal(await shown('[data-part]'), 5); assert.equal(await shown('.tabs button'), 0);
    assert.ok(await page.$eval('#level', (e) => e.querySelector('svg').getBoundingClientRect().width > 200));
  }));

  test('with less movement, no sparks are left on the board', alone(home, { still: true }, async ({ page }) => {
    await page.waitForSelector('#level .grid button', { timeout: 12000 });
    const sparks = await page.evaluate(async () => {
      // Sparks are random, so without them two pictures of the same won board are the same.
      const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px'; document.body.append(c);
      const picture = async () => {
        const b = Spark.levelBoard(c, 2, { look: () => Spark.DAY, change() {} }), g = new Spark.Game(Spark.level(2)), pause = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let k = 0; k < g.pz.base.length; k++) for (let n = g.pz.base[k] ? g.steps(k) : 0; n > 0; n--) { b.tap(k); await pause(450); }
        const won = b.state().won, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; b.stop(); return [won, d];
      };
      const [w1, a] = await picture(), [w2, b] = await picture(); let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++;
      return [w1, w2, n];
    });
    assert.deepEqual(sparks, [true, true, 0]);
  }));

  test('a boss picture a visitor picks stays', alone(home, {}, async ({ page }) => {
    await go(page, '.slides'); await wait(300); await page.click('.dots [data-pick="1"]'); await wait(6500);
    assert.equal(await page.$$eval('.slides > *', (all) => all.findIndex((e) => e.classList.contains('on'))), 1);
  }));

  test('golden bulbs are described as the game gives them', () => {
    const words = textOf(read('index.html'));
    assert.ok(!words.includes('strong win')); assert.ok(words.includes('The prize for beating a boss with warning bulbs.'));
  });

  for (const file of ['privacy-policy.html', 'delete-account.html']) test(`${file} keeps the contact line at its foot`, () => {
    assert.match(textOf(read(file).split('<footer')[1]), /Contact: lemon\.org\.in@gmail\.com/);
  });
});
