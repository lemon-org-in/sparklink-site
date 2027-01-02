import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { read, textOf, serve, open, closeBrowser, SITE } from './helpers.mjs';

const html = read('index.html'), text = textOf(html);
const site = await serve();
after(async () => { await closeBrowser(); await site.close(); });

describe('home', { concurrency: 4 }, () => {
  test('search engines get the title, address and description', () => {
    assert.match(html, /<title>Sparklink: a wiring puzzle game for Android<\/title>/);
    assert.match(html, /<meta name="description" content="[^"]{50,160}">/);
    assert.ok(html.includes(`<link rel="canonical" href="${SITE}">`));
    assert.equal(html.match(/<h1[\s>]/g).length, 1);
  });

  test('every word is in the page itself', () => {
    for (const t of ['Turn the wires. Light every bulb.', 'A wiring puzzle game for your Android phone and tablet.', 'Tap to turn', 'Light every bulb', 'Moves left', 'Warning bulbs', 'The timer', 'Two power sources',
      'Old bazaar', 'Tea hills', 'Railway station', 'Harbour', 'Festival ground', '25 bosses', 'Coming soon on Google Play', 'For Android 8 or newer', 'Why did I lose a life?']) assert.ok(text.includes(t), t);
    assert.doesNotMatch(html, /\{\{|sc-for|sc-if|dc-import|_blob|\.dc\.html/);
  });

  test('the launch-day store link waits in a comment', () => {
    assert.match(html, /<!--[^>]*Launch day.*?play\.google\.com\/store\/apps\/details\?id=in\.org\.lemon\.sparklink.*?-->/s);
  });

  test('the game details are honest and readable by search engines', () => {
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
    const game = data.find((x) => x['@type'] === 'VideoGame');
    assert.equal(game.name, 'Sparklink'); assert.equal(game.operatingSystem, 'Android 8.0 or newer'); assert.equal(game.author.name, 'lemon games');
    for (const k of ['aggregateRating', 'review', 'offers']) assert.ok(!(k in game));
    assert.equal(data.find((x) => x['@type'] === 'WebSite').name, 'Sparklink');
  });

  test('without scripts every rule, city part and answer can be read', async () => {
    const { page, errors, close } = await open(site.url + '/', { width: 390, js: false });
    const small = await page.$$eval('[data-rule],[data-part],.tease,summary,#level svg,.slides img', (all) => [all.length, all.filter((e) => { const r = e.getBoundingClientRect(); return r.width < 40 || r.height < 20; }).map((e) => e.outerHTML.slice(0, 80))]);
    assert.ok(small[0] >= 3 + 5 + 3 + 7 + 1 + 3); assert.deepEqual(small[1], []);
    const dead = await page.$$eval('button', (all) => all.filter((e) => e.getBoundingClientRect().width).map((e) => e.outerHTML.slice(0, 80)));
    assert.deepEqual(dead, [], 'buttons that do nothing'); assert.deepEqual(errors, []);
    await close();
  });

  test('pictures have words and sizes, and wait until needed', async () => {
    const { page, close } = await open(site.url + '/');
    const bad = await page.$$eval('main img', (all) => all.filter((i) => !i.alt || !i.getAttribute('width') || !i.getAttribute('height') || i.loading !== 'lazy').map((i) => i.src));
    assert.deepEqual(bad, []); await close();
  });

  test('headings never skip a level', async () => {
    const { page, close } = await open(site.url + '/');
    const levels = await page.$$eval('h1,h2,h3,h4', (all) => all.map((h) => +h.tagName[1]));
    levels.forEach((l, i) => assert.ok(i === 0 ? l === 1 : l <= levels[i - 1] + 1, levels.join())); await close();
  });
});
