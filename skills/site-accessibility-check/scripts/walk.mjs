// Full keyboard walk at 1440 and 390: Tab from the top, record every stop, flag focus problems.
// node walk.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { parseArgs, pageList, slug, contextOptions, visit, scrollAll, sleep, SHOWN, FOCUSABLE, pageUrl } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: walk.mjs --base URL --pages "/,/x" --out DIR [--label before]'); process.exit(1); }
const label = a.label || 'before';
const MAX = 250;

// Runs in the page after each Tab. Describes the focused element and marks it as seen.
const describe = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { end: 'focus reached the page body' };
  if (el.hasAttribute('data-a11y-seen')) return { end: 'focus came back to an element already seen' };
  document.querySelectorAll('[data-a11y-cur]').forEach((e) => e.removeAttribute('data-a11y-cur'));
  el.setAttribute('data-a11y-seen', ''); el.setAttribute('data-a11y-cur', '');
  const r = el.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  const inView = r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  const top = cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight ? document.elementFromPoint(cx, cy) : null;
  const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('alt') || el.getAttribute('title') || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  return {
    name: `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} ${name}`.trim(),
    box: { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) },
    vp: { x: r.x, y: r.y, w: r.width, h: r.height }, inView, tiny: r.width < 3 || r.height < 3,
    covered: inView && !!top && !(top === el || el.contains(top) || top.contains(el)),
  };
};

// Runs once after the walk: pointer-cursor elements never reached, and positive tabindex.
const leftovers = (sel) => {
  const label = (e) => `${e.tagName.toLowerCase()} ${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)}`;
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const ptr = (e) => getComputedStyle(e).cursor === 'pointer';
  const unreachable = [...document.body.querySelectorAll('*')].filter((e) =>
    window.__shown(e, true) && ptr(e) && !e.matches(sel) && !e.closest(sel) && !e.hasAttribute('data-a11y-seen') &&
    !['LABEL', 'SELECT', 'OPTION'].includes(e.tagName) && !(e.parentElement && ptr(e.parentElement)) && !e.querySelector(sel) &&
    !e.closest('label')).slice(0, 20).map((e) => ({ text: label(e), box: box(e) }));
  const positive = [...document.querySelectorAll('[tabindex]')].filter((e) => Number(e.getAttribute('tabindex')) > 0).slice(0, 20).map((e) => ({ text: label(e), box: box(e) }));
  return { unreachable, positive };
};

const browser = await chromium.launch();
const results = [];
for (const width of [1440, 390]) {
  const ctx = await browser.newContext(contextOptions(width));
  await ctx.addInitScript(SHOWN);
  const page = await ctx.newPage();
  for (const path of pageList(a)) {
    await visit(page, pageUrl(a.base, path));
    await scrollAll(page);
    await page.evaluate(() => { document.activeElement?.blur?.(); scrollTo(0, 0); });
    const findings = []; let stops = 0, why = `stopped after ${MAX} presses`;
    for (let n = 0; n < MAX; n++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(describe);
      if (f.end) { why = f.end; break; }
      stops++;
      const at = (id, level, extra = {}) => findings.push({ id, level, text: f.name, box: f.box, ...extra });
      if (f.tiny) continue;
      if (f.inView) {
        // Same padded box while focused and after blur: identical pixels mean no visible focus indicator.
        const x = Math.max(0, Math.floor(f.vp.x - 6)), y = Math.max(0, Math.floor(f.vp.y - 6));
        const clip = { x, y, width: Math.max(1, Math.min(Math.ceil(f.vp.w + 12), 1440 - x, width - x)), height: Math.max(1, Math.min(Math.ceil(f.vp.h + 12), 900 - y)) };
        const on = await page.screenshot({ clip }).catch(() => null);
        await page.evaluate(() => document.activeElement.blur());
        const off = await page.screenshot({ clip }).catch(() => null);
        await page.evaluate(() => document.querySelector('[data-a11y-cur]')?.focus({ preventScroll: true }));
        if (on && off && on.equals(off)) at('focus-visible', 'fail');
      }
      if (!f.inView || f.covered) at('focus-hidden', 'fail', { note: f.covered ? 'covered by another element' : 'outside the viewport' });
    }
    const left = await page.evaluate(leftovers, FOCUSABLE);
    for (const u of left.unreachable) findings.push({ id: 'keyboard-unreachable', level: 'check', ...u });
    for (const u of left.positive) findings.push({ id: 'positive-tabindex', level: 'check', ...u });
    const count = findings.filter((f) => f.level === 'fail').length, checks = findings.length - count;
    results.push({ path, width, stops, stoppedBecause: why, count, checks, screenshot: `${width}-${slug(path)}.png`, findings });
    console.log(`walk ${width} ${path} ${stops} stops, ${count} fault${count === 1 ? '' : 's'}, ${checks} to check (${why})`);
    if (a.delay) await sleep(Number(a.delay));
  }
  await ctx.close();
}
await browser.close();
mkdirSync(`${a.out}/${label}`, { recursive: true });
writeFileSync(`${a.out}/${label}/walk.json`, JSON.stringify({ label, base: a.base, date: new Date().toISOString(), widths: [1440, 390], results }, null, 1));
