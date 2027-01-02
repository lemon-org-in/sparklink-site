import test from 'node:test';
import assert from 'node:assert/strict';
import { read, SITE } from './helpers.mjs';

test('robots points to the sitemap', () => {
  assert.match(read('robots.txt'), /^User-agent: \*\nAllow: \/\n\nSitemap: https:\/\/sparklink\.lemon\.org\.in\/sitemap\.xml\n$/);
});

test('sitemap lists the three pages', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(urls, ['', 'privacy-policy.html', 'delete-account.html'].map((p) => SITE + p));
});

test('working files are not published', () => {
  for (const f of ['docs', 'tests', 'package.json', 'package-lock.json', 'node_modules']) assert.match(read('_config.yml'), new RegExp(`^  - ${f}$`, 'm'));
});
