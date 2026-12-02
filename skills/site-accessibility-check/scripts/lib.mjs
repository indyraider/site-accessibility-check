// Shared helpers for scan.mjs, keys.mjs and report.mjs.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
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

/** Never-submit guard for any test that clicks, types or presses keys. Call once per browser context.
 *  Aborts every request that is not GET or HEAD, cancels every form submit, dismisses dialogs and closes pop-up windows.
 *  The returned log says how many non-GET requests were tried and how many got an answer (must be 0). */
export async function guard(ctx) {
  const log = { attempted: 0, forms: 0, completed: 0, popups: 0, dialogs: 0, blocked: [] };
  await ctx.route('**/*', (route) => {
    const m = route.request().method();
    if (m === 'GET' || m === 'HEAD') return route.continue();
    log.attempted++; if (route.request().resourceType() === 'document') log.forms++; // a page load that is not GET = a form send; background beacons are not
    if (log.blocked.length < 20) log.blocked.push(`${m} ${route.request().url().slice(0, 120)}`);
    return route.abort();
  });
  ctx.on('requestfinished', (r) => { if (!['GET', 'HEAD'].includes(r.method())) log.completed++; });
  await ctx.addInitScript(() => addEventListener('submit', (e) => e.preventDefault(), true));
  ctx.on('dialog', (d) => { log.dialogs++; d.dismiss().catch(() => {}); });
  let pages = 0; // the first page is the test's own; every later one is a pop-up
  ctx.on('page', (p) => { if (pages++) { log.popups++; p.close().catch(() => {}); } });
  return log;
}

/** Writes <out>/<label>/<name>.json in the shape report.mjs reads. `requests` (a guard log) is kept so the never-submit rule can be checked afterwards. */
export function save(a, name, widths, results, extra = {}) {
  const label = a.label || 'before';
  mkdirSync(`${a.out}/${label}`, { recursive: true });
  writeFileSync(`${a.out}/${label}/${name}.json`, JSON.stringify({ label, base: a.base, date: new Date().toISOString(), widths, ...extra, results }, null, 1));
}

/** One result row: counts are derived from the findings (level fail = fault, level check = look at these). */
export function row(path, width, findings, extra = {}) {
  const count = findings.filter((f) => f.level === 'fail').length;
  return { path, width, count, checks: findings.length - count, screenshot: `${width}-${slug(path)}.png`, findings, ...extra };
}

/** WCAG 2.x contrast helpers, injected into pages with ctx.addInitScript(COLOUR). rgba() reads any CSS colour through a canvas. */
export const COLOUR = `(() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const g = cv.getContext('2d', { willReadFrequently: true });
  window.__rgba = (css) => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = css; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  window.__lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  window.__ratio = (a, b) => { const x = __lum(a), y = __lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  window.__over = (top, under) => top[3] >= 1 ? top : [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  // Colour behind an element: opaque layers composited upward; unsure=true when an image or gradient is behind it.
  window.__bg = (el) => { const layers = []; let unsure = false;
    for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage !== 'none') unsure = true; const c = __rgba(cs.backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
    let out = [255, 255, 255, 1]; for (const c of layers.reverse()) out = __over(c, out); return { rgb: out, unsure }; };
})();`;
