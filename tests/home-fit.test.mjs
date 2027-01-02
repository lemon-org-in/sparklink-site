import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, open, closeBrowser, spills } from './helpers.mjs';

const site = await serve();
after(async () => { await closeBrowser(); await site.close(); });
const WIDTHS = [320, 360, 390, 640, 768, 840, 1024, 1280, 1440, 1920, 2560, 3440];

describe('home on every screen', { concurrency: 3 }, () => {
  for (const js of [true, false]) for (const dark of [false, true]) test(`home fits every width, scripts ${js ? 'on' : 'off'}, ${dark ? 'night' : 'day'}`, async () => {
    const { page, errors, close } = await open(site.url + '/', { js, dark });
    for (const width of WIDTHS) {
      await page.setViewport({ width, height: 800 }); assert.deepEqual(await spills(page), [], `${width}px`);
      const sky = await page.$eval('.sky', (s) => { const r = s.getBoundingClientRect(); return [r.width, r.height]; });
      assert.ok(sky[1] / 150 >= sky[0] / 4320, `roofs cut off at ${width}px`);
    }
    assert.deepEqual(errors, []); await close();
  });

  for (const js of [true, false]) test(`home fits a small phone with text at 200%, scripts ${js ? 'on' : 'off'}`, async () => {
    const { page, close } = await open(site.url + '/', { width: 320, js });
    await page.addStyleTag({ content: 'html{font-size:200%!important}' });
    assert.deepEqual(await spills(page), []); await close();
  });
});
