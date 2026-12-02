// Shared helpers for scan.mjs, keys.mjs and report.mjs.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

export const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
export const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
export const VIEWPORTS = { 1440: 900, 390: 844, 320: 640 };
export const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"]),[contenteditable=true]';

// One visibility rule, injected into pages with ctx.addInitScript(SHOWN). A drawer slid off-screen, inert or aria-hidden is not shown.
// atTop=true skips the vertical viewport test, so items lower on the page still count (horizontal off-screen still excludes).
export const SHOWN = `window.__shown = (el, atTop) => {
  if (!el || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0 || r.right <= 0 || r.left >= innerWidth) return false;
  if (!atTop && (r.bottom <= 0 || r.top >= innerHeight)) return false;
  return !el.closest('[inert],[aria-hidden="true"]');
};`;

/** Page address under the base, keeping the base's folder: new URL('/x', 'https://h/a/b') would drop /a/b. */
export const pageUrl = (base, path) => /^https?:\/\//.test(path) ? path : `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;

/** --key value pairs; a repeated key becomes an array. */
export function parseArgs(argv = process.argv.slice(2)) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2);
    const v = argv[i + 1]?.startsWith('--') || argv[i + 1] === undefined ? true : argv[++i];
    a[k] = k in a ? [].concat(a[k], v) : v;
  }
  return a;
}

export function pageList(a) {
  if (a['pages-file']) return JSON.parse(readFileSync(a['pages-file'], 'utf8'));
  return String(a.pages || '/').split(',').map((s) => s.trim()).filter(Boolean);
}

export const slug = (path) => path.replace(/\W+/g, '_').replace(/^_|_$/g, '') || 'home';

/** Basic-auth credentials come only from the environment. Never printed. */
export function contextOptions(width, extra = {}) {
  const o = { viewport: { width, height: VIEWPORTS[width] || 844 }, reducedMotion: 'reduce', ...extra };
  if (process.env.A11Y_USER) o.httpCredentials = { username: process.env.A11Y_USER, password: process.env.A11Y_PASS || '' };
  return o;
}

/** Opens a page. Stops the whole run on 403/429 (bot protection) instead of working around it. */
export async function visit(page, url) {
  const res = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  if (res && (res.status() === 403 || res.status() === 429)) {
    console.error(`STOP: ${url} returned ${res.status()} (bot protection or rate limit). Not trying to get around it.`);
    process.exit(2);
  }
  if (res && res.status() >= 400) console.error(`warning: ${url} returned ${res.status()}`);
}

/** Scrolls to the bottom in 600px steps so lazy content renders, then back to the top. */
export async function scrollAll(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    scrollTo(0, 0);
  });
  await page.waitForTimeout(500);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
