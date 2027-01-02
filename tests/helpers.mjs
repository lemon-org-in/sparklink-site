// Shared tools for the site's checks: reading files, serving the site and opening it in Chrome.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://sparklink.lemon.org.in/';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };

export const read = (path) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', middot: '·', copy: '©', ndash: '–', rsquo: '’' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e) => e[0] !== '#' ? NAMED[e] ?? all : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)));

export const textOf = (html) => decode(html.replace(/<!--.*?-->/gs, ' ').replace(/<(script|style|svg)\b.*?<\/\1>/gs, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/ ([.,;:!?)])/g, '$1').trim();

export function serve() {
  const server = createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
    const file = join(ROOT, name), found = existsSync(file) && statSync(file).isFile();
    res.writeHead(found ? 200 : 404, { 'content-type': found ? TYPES[extname(file)] || 'application/octet-stream' : TYPES['.html'] });
    res.end(readFileSync(found ? file : join(ROOT, '404.html')));
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((end) => { server.closeAllConnections(); server.close(end); }),
  })));
}

let browser;
const launch = () => puppeteer.launch({ executablePath: CHROME, headless: true });
// Call once after a file's tests, so that a failed test never leaves Chrome running.
export const closeBrowser = async () => { if (browser) await (await browser).close(); browser = undefined; };

// block: parts of addresses that fail to load, as on a bad connection.
export async function open(url, { width = 1280, height = 800, dark = false, still = false, js = true, block = [] } = {}) {
  const context = await (await (browser ??= launch())).createBrowserContext(), page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push('page error: ' + e.message));
  page.on('requestfailed', (r) => errors.push('failed: ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400 && r.request().resourceType() !== 'document') errors.push(r.status() + ': ' + r.url()); });
  await page.setViewport({ width, height });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: still ? 'reduce' : 'no-preference' }]);
  await page.setJavaScriptEnabled(js);
  if (block.length) {
    await page.setRequestInterception(true);
    page.on('request', (r) => block.some((b) => r.url().includes(b)) ? r.abort() : r.continue());
  }
  await page.goto(url, { waitUntil: 'load' });
  return { page, errors, close: () => context.close() };
}

// Text, links and pictures that stick out past the sides of the screen, leaving out rows made to be swiped.
export const spills = (page) => page.evaluate(() => {
  const wide = document.documentElement.clientWidth, out = [];
  if (document.documentElement.scrollWidth > wide) out.push('the page scrolls sideways: ' + document.documentElement.scrollWidth);
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg,canvas,dialog:not([open]),[data-swipe],.hide')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    if (!own && !el.matches('img,button,a')) continue;
    const range = document.createRange(); range.selectNodeContents(el);
    for (const r of [el.getBoundingClientRect(), range.getBoundingClientRect()]) if (r.width && r.height && (r.right > wide + 1 || r.left < -1)) { out.push(el.tagName + '.' + el.className + ' ' + Math.round(r.left) + '-' + Math.round(r.right) + ' ' + el.textContent.trim().slice(0, 30)); break; }
  }
  return out;
});

// For checks of movement: one window at a time, closed even when the check fails. Windows behind another one stop drawing.
export const alone = (url, options, check) => async () => { const w = await open(url, options); try { await check(w); } finally { await w.close(); } };
