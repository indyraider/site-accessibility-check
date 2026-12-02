// Reflow at 320px (WCAG 1.4.10) and text spacing at 1440 and 390 (WCAG 1.4.12).
// node layout.mjs --base URL --pages "/,/x" --out DIR [--label before] [--delay ms]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { parseArgs, pageList, slug, contextOptions, visit, scrollAll, sleep, pageUrl } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: layout.mjs --base URL --pages "/,/x" --out DIR [--label before]'); process.exit(1); }
const label = a.label || 'before';
const SPACING = '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}';
mkdirSync(`${a.out}/${label}`, { recursive: true });

// Runs at 320 wide. Lists the top-most elements that pass the right edge.
const reflow = () => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const de = document.documentElement;
  if (de.scrollWidth <= de.clientWidth + 1) return { over: false };
  // Fixed-position, inert and aria-hidden boxes (closed drawers) never make the page scroll sideways.
  const fixed = (e) => { for (; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true; return false; };
  const past = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > 320.5 && e.checkVisibility() && !fixed(e) && !e.closest('[inert],[aria-hidden="true"]'); };
  const out = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (!past(e) || (e.parentElement !== document.body && past(e.parentElement))) continue;
    let allowed = false;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX) && p.getBoundingClientRect().right <= 320.5) allowed = true;
    }
    out.push({ text: `${e.tagName.toLowerCase()} ${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)}`, box: box(e), allowed });
    if (out.length >= 10) break;
  }
  return { over: true, items: out };
};

// Text elements that clip their own text. Indexed so the same element can be compared before and after spacing.
const clipped = () => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const found = {};
  [...document.body.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,a,button,label,td,span')].forEach((e, i) => {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.checkVisibility()) return;
    const cs = getComputedStyle(e), hide = /hidden|clip/.test(cs.overflowX + cs.overflowY);
    const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== 'none';
    if (((hide || clamp) && e.scrollHeight > e.clientHeight + 1) || (hide && e.scrollWidth > e.clientWidth + 1)) found[i] = { text: `${e.tagName.toLowerCase()} ${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 50)}`, box: box(e) };
  });
  return found;
};

const browser = await chromium.launch();
const results = [];
const done = (path, width, findings, screenshot, extra = {}) => {
  results.push({ path, width, count: findings.length, checks: 0, screenshot, findings, ...extra });
  console.log(`layout ${width} ${path} ${findings.length} fault${findings.length === 1 ? '' : 's'}${extra.allowed?.length ? ` (${extra.allowed.length} allowed: scroll or clip inside their own box)` : ''}`);
};
for (const width of [320, 1440, 390]) {
  const ctx = await browser.newContext(contextOptions(width));
  const page = await ctx.newPage();
  for (const path of pageList(a)) {
    await visit(page, pageUrl(a.base, path));
    await scrollAll(page);
    if (width === 320) {
      const r = await page.evaluate(reflow);
      let findings = [], allowed = [];
      if (r.over) {
        findings = r.items.filter((i) => !i.allowed).map((i) => ({ id: 'reflow', level: 'fail', ...i }));
        allowed = r.items.filter((i) => i.allowed).map((i) => i.text);
        if (!findings.length) findings = [{ id: 'reflow', level: 'fail', text: 'the page scrolls sideways; the element causing it was not located' }];
      }
      const shot = `320-${slug(path)}.png`;
      await page.screenshot({ path: `${a.out}/${label}/${shot}`, fullPage: true });
      done(path, width, findings, shot, { allowed });
    } else {
      const before = await page.evaluate(clipped);
      await page.addStyleTag({ content: SPACING });
      await page.waitForTimeout(300);
      const after = await page.evaluate(clipped);
      const findings = Object.entries(after).filter(([i]) => !(i in before)).map(([, f]) => ({ id: 'text-spacing', level: 'fail', ...f }));
      const shot = `spaced-${width}-${slug(path)}.png`;
      await page.screenshot({ path: `${a.out}/${label}/${shot}`, fullPage: true });
      done(path, width, findings, shot);
    }
    if (a.delay) await sleep(Number(a.delay));
  }
  await ctx.close();
}
await browser.close();
mkdirSync(`${a.out}/${label}`, { recursive: true });
writeFileSync(`${a.out}/${label}/layout.json`, JSON.stringify({ label, base: a.base, date: new Date().toISOString(), widths: [320, 1440, 390], results }, null, 1));
