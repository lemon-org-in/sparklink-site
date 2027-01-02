import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, SITE, read } from './helpers.mjs';

const PAGES = ['index.html', 'privacy-policy.html', 'delete-account.html', '404.html'];
const WORKING = /^(docs|tests)\/|^(package(-lock)?\.json|\.gitignore|_config\.yml|README\.md)$/;
const ALONE = ['CNAME', 'app-ads.txt', 'robots.txt', 'sitemap.xml', ...PAGES]; // asked for by address, not by a link
const shipped = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(join(ROOT, f)) && !WORKING.test(f));
const ids = (page) => [...read(page).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const live = (page) => read(page).replace(/<!--.*?-->/gs, '');
const fileOf = (path) => path === '' ? 'index.html' : path;

test('every link and picture on every page leads somewhere', () => {
  const broken = [];
  for (const page of PAGES) for (const [, link] of live(page).matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    if (/^(mailto:|https:\/\/(?!sparklink\.lemon\.org\.in))/.test(link)) continue;
    const [path, id] = link.replace(SITE, '/').split('#');
    if (path && !path.startsWith('/')) { broken.push(`${page}: ${link} depends on the page's address`); continue; }
    const file = path ? fileOf(path.slice(1)) : page;
    if (!shipped.includes(file)) broken.push(`${page}: ${link} has no file`);
    else if (id && !ids(file).includes(id)) broken.push(`${page}: ${link} has no such place`);
  }
  assert.deepEqual(broken, []);
});

test('no page names the same place twice', () => {
  for (const page of PAGES) assert.deepEqual(ids(page).filter((id, i, all) => all.indexOf(id) !== i), [], page);
});

test('every file on the site is used', () => {
  const code = [...PAGES, ...shipped.filter((f) => /\.(css|js)$/.test(f))].map((f) => [f, read(f)]);
  const unused = shipped.filter((f) => !ALONE.includes(f) && !code.some(([name, text]) => name !== f && new RegExp(`(^|[/"'(])${f.replace(/\./g, '\\.')}["')]`).test(text)));
  assert.deepEqual(unused, []);
});
