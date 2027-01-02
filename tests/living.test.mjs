import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, alone, closeBrowser } from './helpers.mjs';

const site = await serve(), home = site.url + '/';
after(async () => { await closeBrowser(); await site.close(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const go = (page, selector) => page.evaluate((s) => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector(s).scrollIntoView({ block: 'center' }); }, selector);
const shown = (page, selector) => page.$$eval(selector, (all) => all.filter((e) => e.getBoundingClientRect().height).map((e) => e.innerText));
const pressed = (page, selector) => page.$$eval(selector, (all) => all.map((e) => e.getAttribute('aria-pressed')).join());
const count = (page) => page.$eval('.count', (e) => e.textContent);

describe('the living sections', () => {
  test('choosing a rule shows its words', alone(home, {}, async ({ page, errors }) => {
    await go(page, '#rules'); assert.equal((await shown(page, '[data-rule]')).length, 1);
    await page.click('.rules [data-pick="2"]');
    const [words, ...more] = await shown(page, '[data-rule]');
    assert.match(words, /Moves left[^]*Out of moves costs 1 life/); assert.equal(more.length, 0);
    assert.equal(await pressed(page, '.rules button'), 'false,false,true'); assert.deepEqual(errors, []);
  }));

  test('choosing a part of the city shows it', alone(home, {}, async ({ page }) => {
    await go(page, '.tabs'); await page.click('.tabs [data-pick="3"]');
    const [words, ...more] = await shown(page, '[data-part]');
    assert.match(words, /Levels 61 to 80[^]*Harbour/); assert.equal(more.length, 0);
    assert.equal(await pressed(page, '.tabs button'), 'false,false,false,true,false');
    await page.click('[data-step="1"]'); assert.match((await shown(page, '[data-part]'))[0], /Festival ground/);
  }));

  test('Pause stops the city and Play starts it again', alone(home, {}, async ({ page }) => {
    await go(page, '.tabs'); await page.click('.tabs [data-pick="1"]');
    await page.waitForFunction(() => /^2[3-9] of 100 levels lit$/.test(document.querySelector('.count').textContent), { timeout: 12000 });
    await page.click('.ctl .hold'); await wait(150);
    const held = await count(page); await wait(1000); assert.equal(await count(page), held);
    assert.equal(await page.$eval('.ctl .hold', (b) => b.getAttribute('aria-label')), 'Play the city');
    await page.click('.ctl .hold');
    await page.waitForFunction((was) => document.querySelector('.count').textContent !== was, { timeout: 12000 }, held);
  }));

  test('each boss dot shows its own picture and words', alone(home, {}, async ({ page }) => {
    await go(page, '.slides');
    for (const [i, name] of ['Boss 97, solved as you watch', 'Boss 93 on a tablet', 'Level 59 on a tablet', 'Boss 40 beaten'].entries()) {
      await page.click(`.dots [data-pick="${i}"]`);
      assert.equal(await page.$$eval('.slides > *', (all) => all.findIndex((e) => e.classList.contains('on'))), i);
      const words = await shown(page, '.caps p'); assert.equal(words.length, 1); assert.ok(words[0].startsWith(name), words[0]);
    }
  }));

  test('on a phone the boss screens and lists can be chosen', alone(home, { width: 390, height: 844 }, async ({ page }) => {
    for (const [dots, row] of [['.pdots', '.phones'], ['.tabsrow', '.every']]) {
      await go(page, dots); await page.click(`${dots} [data-pick="2"]`);
      await page.waitForFunction((r) => { const e = document.querySelector(r); return Math.abs(e.scrollLeft - 2 * e.clientWidth) < 2; }, { timeout: 12000 }, row);
      assert.ok((await pressed(page, `${dots} [data-pick]`)).startsWith('false,false,true'));
    }
  }));

  test('each level won lights more of the skyline', alone(home, {}, async ({ page }) => {
    for (const number of [1, 2, 3]) {
      await page.evaluate((n) => document.dispatchEvent(new CustomEvent('level:won', { detail: { number: n, moves: 5, stars: 3 } })), number);
      assert.ok(await page.$eval('.sky', (s, c) => s.classList.contains(c), 's' + number));
    }
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('level:won', { detail: { number: 1, moves: 5, stars: 3 } })));
    assert.ok(await page.$eval('.sky', (s) => s.classList.contains('s3')), 'lights stay on when a level is played again');
  }));

  test('the title is still one sentence for screen readers', alone(home, {}, async ({ page }) => {
    assert.ok(await page.$('h1 .lt'));
    const names = [], walk = (n) => { if (n.role === 'heading') names.push(n.name); (n.children || []).forEach(walk); };
    walk(await page.accessibility.snapshot()); assert.equal(names[0], 'Turn the wires. Light every bulb.');
  }));

  test('without the drawing script the plain page stays', alone(home, { block: ['spark.js'] }, async ({ page, errors }) => {
    assert.equal((await shown(page, '[data-rule]')).length, 3); assert.equal((await shown(page, '[data-part]')).length, 5);
    assert.deepEqual(errors, [`failed: ${home}spark.js`]);
  }));
});
