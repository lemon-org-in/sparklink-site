import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, alone, closeBrowser } from './helpers.mjs';

const site = await serve();
after(async () => { await closeBrowser(); await site.close(); });

describe('reading the policy', () => {
test('the phone menu opens, closes with Escape and gives focus back', alone(`${site.url}/privacy-policy.html`, { width: 390 }, async ({ page }) => {
  await page.click('.top .menu');
  assert.equal(await page.$eval('#menu', (d) => d.open), true);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Close');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('#menu', (d) => d.open), false);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Menu');
}));

test('the page list is reachable on a phone without scripts', alone(`${site.url}/privacy-policy.html`, { width: 390, js: false }, async ({ page }) => {
  const links = await page.$$eval('.top nav a', (a) => a.filter((e) => e.offsetWidth).length);
  assert.ok(links >= 3);
}));

test('the section list is right again after the text moves without a scroll', alone(`${site.url}/privacy-policy.html`, { width: 1440 }, async ({ page }) => {
  await page.evaluate(async () => { await document.fonts.ready; document.documentElement.style.cssText = 'scroll-behavior:auto;overflow-anchor:none'; document.getElementById('security').scrollIntoView(); });
  await page.waitForFunction(() => document.querySelector('.toc [aria-current]')?.textContent === 'Security', { timeout: 12000 });
  await page.evaluate(() => { document.getElementById('security').style.marginTop = '700px'; });
  await page.waitForFunction(() => document.querySelector('.toc [aria-current]')?.textContent === 'Children', { timeout: 12000 });
}));

test('the section list follows the reader', alone(`${site.url}/privacy-policy.html`, { width: 1440 }, async ({ page }) => {
  await page.evaluate(async () => { await document.fonts.ready; document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('children').scrollIntoView(); });
  await page.waitForFunction(() => document.querySelector('.toc [aria-current]')?.textContent === 'Children', { timeout: 12000 });
  const top = await page.$eval('.toc', (e) => e.getBoundingClientRect().top);
  assert.ok(top >= 0 && top < 100, `list is at ${top}`);
}));
});
