// Keyboard test at 390px wide. Opens each menu/filter/drawer/dialog opener. Modal panels must trap Tab/Shift+Tab, close on Escape and return focus.
// Disclosures (accordions, dropdowns) need no trap and are reported as INFO.
// node keys.mjs --base URL --pages "/,/x" --out DIR [--label before] [--open "css selector" ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { parseArgs, pageList, contextOptions, visit, scrollAll, sleep } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: keys.mjs --base URL --pages "/,/x" --out DIR [--label before] [--open "css"]'); process.exit(1); }
const label = a.label || 'before';
const extra = [].concat(a.open || []).filter((s) => s !== true);
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const DIALOGLIKE = '[role=dialog],[aria-modal=true],dialog';

// One visibility rule for every step. A drawer slid off-screen, inert or aria-hidden is not shown.
// atTop=true skips the vertical viewport test, so openers lower on the page still count (horizontal off-screen still excludes).
const SHOWN = `window.__shown = (el, atTop) => {
  if (!el || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0 || r.right <= 0 || r.left >= innerWidth) return false;
  if (!atTop && (r.bottom <= 0 || r.top >= innerHeight)) return false;
  return !el.closest('[inert],[aria-hidden="true"]');
};`;

const tagOpeners = (extraSelectors) => {
  const found = [...document.querySelectorAll('button[aria-expanded],button[aria-controls],button[aria-haspopup],[role=button][aria-expanded],[role=button][aria-haspopup]')];
  for (const s of extraSelectors) found.push(...document.querySelectorAll(s));
  return [...new Set(found)].filter((el) => window.__shown(el, true)).map((el, i) => {
    el.setAttribute('data-a11y-opener', i);
    return (el.getAttribute('aria-label') || el.textContent || el.id || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 50);
  });
};

const browser = await chromium.launch();
const ctx = await browser.newContext(contextOptions(390));
await ctx.addInitScript(SHOWN);
const page = await ctx.newPage();
const results = [];
for (const path of pageList(a)) {
  const url = new URL(path, a.base).href;
  await visit(page, url);
  await scrollAll(page);
  const names = await page.evaluate(tagOpeners, extra);
  for (let i = 0; i < names.length; i++) {
    await visit(page, url);
    await page.evaluate(tagOpeners, extra);
    const rec = { path, opener: names[i], kind: 'none', panelFound: false, trapped: false, escapedAt: null, closesOnEscape: false, focusReturns: false, steps: [] };
    // Remember what was shown before the click, so a different, already-open dialog is never mistaken for this panel.
    await page.evaluate(([sel, idx, dl]) => {
      document.querySelectorAll(dl).forEach((e) => window.__shown(e) && e.setAttribute('data-a11y-before', ''));
      const sib = document.querySelector(`[data-a11y-opener="${idx}"]`).nextElementSibling;
      if (sib && window.__shown(sib)) sib.setAttribute('data-a11y-before', '');
    }, [FOCUSABLE, i, DIALOGLIKE]);
    await page.locator(`[data-a11y-opener="${i}"]`).click({ timeout: 5000 }).catch(() => {});
    await sleep(500);
    const info = await page.evaluate(([sel, idx, dl]) => {
      const op = document.querySelector(`[data-a11y-opener="${idx}"]`);
      const shown = window.__shown;
      const byId = document.getElementById(op.getAttribute('aria-controls') || '');
      const fresh = (e) => shown(e) && !e.hasAttribute('data-a11y-before');
      const panel = (shown(byId) && byId) || [...document.querySelectorAll(dl)].find(fresh) || (fresh(op.nextElementSibling) && op.nextElementSibling) || null;
      if (!panel) return null;
      panel.setAttribute('data-a11y-panel', '');
      const r = panel.getBoundingClientRect();
      const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0), h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      const modal = panel.matches('[role=dialog],[aria-modal=true],dialog') || (w * h) / (innerWidth * innerHeight) >= 0.6;
      return { modal, items: [...panel.querySelectorAll(sel)].filter((e) => shown(e)).length };
    }, [FOCUSABLE, i, DIALOGLIKE]);
    if (!info) { rec.steps.push('no panel found after click'); results.push(rec); console.log(`SKIP ${path} "${names[i]}" (no panel found)`); continue; }
    rec.panelFound = true;
    if (!info.modal) {
      rec.kind = 'disclosure';
      rec.steps.push('No trap needed; check that Escape or the button closes it.');
      results.push(rec); console.log(`INFO ${path} "${names[i]}" disclosure (no trap needed; check that Escape or the button closes it)`);
      continue;
    }
    rec.kind = 'modal';
    const where = () => page.evaluate(() => {
      const p = document.querySelector('[data-a11y-panel]'); const ae = document.activeElement;
      return { inside: !!p && p.contains(ae), label: (ae?.getAttribute?.('aria-label') || ae?.textContent || ae?.tagName || '').trim().slice(0, 30) };
    });
    await page.keyboard.press('Shift+Tab');
    let w = await where();
    rec.steps.push(`Shift+Tab -> ${w.inside ? 'inside' : 'OUTSIDE'} (${w.label})`);
    if (!w.inside) rec.escapedAt = 'Shift+Tab';
    for (let t = 1; t <= info.items + 2 && !rec.escapedAt; t++) {
      await page.keyboard.press('Tab');
      w = await where();
      if (!w.inside) { rec.escapedAt = `Tab ${t}`; rec.steps.push(`Tab ${t} -> OUTSIDE (${w.label})`); }
    }
    rec.trapped = !rec.escapedAt;
    if (rec.trapped) rec.steps.push(`${info.items + 3} key presses, focus stayed inside`);
    await page.keyboard.press('Escape');
    await sleep(400);
    const end = await page.evaluate((idx) => {
      const p = document.querySelector('[data-a11y-panel]');
      const op = document.querySelector(`[data-a11y-opener="${idx}"]`);
      return { closed: !window.__shown(p) || op.getAttribute('aria-expanded') === 'false', back: document.activeElement === op };
    }, i);
    rec.closesOnEscape = end.closed; rec.focusReturns = end.back;
    rec.steps.push(`Escape -> panel ${end.closed ? 'closed' : 'STILL OPEN'}, focus ${end.back ? 'back on opener' : 'NOT on opener'}`);
    results.push(rec);
    console.log(`${rec.trapped && end.closed && end.back ? 'PASS' : 'FAIL'} ${path} "${names[i]}" trap=${rec.trapped ? 'ok' : 'escaped at ' + rec.escapedAt} escape=${end.closed ? 'ok' : 'no'} return=${end.back ? 'ok' : 'no'}`);
  }
  if (!names.length) console.log(`none ${path} (no openers found)`);
}
await browser.close();
mkdirSync(`${a.out}/${label}`, { recursive: true });
writeFileSync(`${a.out}/${label}/keys.json`, JSON.stringify({ label, base: a.base, date: new Date().toISOString(), results }, null, 1));
