import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { read, textOf, serve, open, closeBrowser, spills, ROOT, SITE } from './helpers.mjs';

const PAGES = ['privacy-policy.html', 'delete-account.html', '404.html'];
const WIDTHS = [320, 360, 390, 640, 768, 840, 1024, 1280, 1440, 1920, 2560, 3440];
const count = (html, what) => (html.match(what) || []).length;
const site = await serve();
after(async () => { await closeBrowser(); await site.close(); });

// Each test has its own browser window, so a few can run side by side.
describe('pages', { concurrency: 4 }, () => {
for (const file of PAGES) {
  test(`${file} fits every width, day and night`, async () => {
    for (const dark of [false, true]) {
      const { page, errors, close } = await open(`${site.url}/${file}`, { dark });
      for (const width of WIDTHS) { await page.setViewport({ width, height: 800 }); assert.deepEqual(await spills(page), [], `${width}px`); }
      assert.deepEqual(errors, []);
      await close();
    }
  });

  test(`${file} fits a small phone with text at 200%`, async () => {
    const { page, close } = await open(`${site.url}/${file}`, { width: 320 });
    await page.addStyleTag({ content: 'html{font-size:200%!important}' });
    assert.deepEqual(await spills(page), []);
    await close();
  });

  test(`${file} has one h1, a title and a mark for search engines`, () => {
    const html = read(file);
    assert.equal(count(html, /<h1[\s>]/g), 1);
    assert.match(html, /<title>[^<]{10,65}<\/title>/);
    assert.ok(!html.includes('\uFFFD'));
    if (file === '404.html') { assert.match(html, /<meta name="robots" content="noindex">/); return; }
    assert.match(html, /<meta name="description" content="[^"]{50,160}">/);
    assert.ok(html.includes(`<link rel="canonical" href="${SITE}${file}">`));
  });
}

test('the old policy and deletion wording is all still there', () => {
  for (const file of ['privacy-policy.html', 'delete-account.html']) {
    const old = execFileSync('git', ['show', `5d7611e:${file}`], { encoding: 'utf8', cwd: ROOT }).match(/<main>(.*?)<\/main>/s)[1], now = textOf(read(file));
    const blocks = [...old.matchAll(/<(p|li|h1|h2)\b[^>]*>(.*?)<\/\1>/gs)].map((m) => textOf(m[2]));
    assert.ok(blocks.length > 15);
    for (const block of blocks) assert.ok(now.includes(block), `${file}: ${block}`);
  }
});

test('a missing address at any depth shows the styled 404 page', async () => {
  for (const m of read('404.html').matchAll(/(?:href|src)="([^"]+)"/g)) assert.match(m[1], /^(\/|#)/);
  const { page, errors, close } = await open(`${site.url}/some/old/page`);
  assert.match(await page.$eval('h1', (e) => e.textContent), /isn't here/);
  assert.deepEqual(errors, []);
  await close();
});

test('the phone menu opens, closes with Escape and gives focus back', async () => {
  const { page, close } = await open(`${site.url}/privacy-policy.html`, { width: 390 });
  await page.click('.top .menu');
  assert.equal(await page.$eval('#menu', (d) => d.open), true);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Close');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('#menu', (d) => d.open), false);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Menu');
  await close();
});

test('the page list is reachable on a phone without scripts', async () => {
  const { page, close } = await open(`${site.url}/privacy-policy.html`, { width: 390, js: false });
  const links = await page.$$eval('.top nav a', (a) => a.filter((e) => e.offsetWidth).length);
  assert.ok(links >= 3);
  await close();
});

test('the section list is right again after the text moves without a scroll', async () => {
  const { page, close } = await open(`${site.url}/privacy-policy.html`, { width: 1440 });
  await page.evaluate(async () => { await document.fonts.ready; document.documentElement.style.cssText = 'scroll-behavior:auto;overflow-anchor:none'; document.getElementById('security').scrollIntoView(); });
  await page.waitForFunction(() => document.querySelector('.toc [aria-current]')?.textContent === 'Security', { timeout: 3000 });
  await page.evaluate(() => { document.getElementById('security').style.marginTop = '700px'; });
  await page.waitForFunction(() => document.querySelector('.toc [aria-current]')?.textContent === 'Children', { timeout: 3000 });
  await close();
});

test('the section list follows the reader', async () => {
  const { page, close } = await open(`${site.url}/privacy-policy.html`, { width: 1440 });
  await page.evaluate(async () => { await document.fonts.ready; document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('children').scrollIntoView(); });
  await page.waitForFunction(() => document.querySelector('.toc [aria-current]')?.textContent === 'Children', { timeout: 3000 });
  const top = await page.$eval('.toc', (e) => e.getBoundingClientRect().top);
  assert.ok(top >= 0 && top < 100, `list is at ${top}`);
  await close();
});
});
