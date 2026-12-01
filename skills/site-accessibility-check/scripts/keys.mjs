// Keyboard test at 390px wide: opens each menu/filter/drawer/dialog opener and checks Tab/Shift+Tab stay inside, Escape closes and returns focus.
// node keys.mjs --base URL --pages "/,/x" --out DIR [--label before] [--open "css selector" ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { parseArgs, pageList, contextOptions, visit, scrollAll, sleep } from './lib.mjs';

const a = parseArgs();
if (!a.base || !a.out) { console.error('usage: keys.mjs --base URL --pages "/,/x" --out DIR [--label before] [--open "css"]'); process.exit(1); }
const label = a.label || 'before';
const extra = [].concat(a.open || []).filter((s) => s !== true);
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Runs in the page. Tags visible openers with data-a11y-opener and returns their names. */
const tagOpeners = (extraSelectors) => {
  const vis = (el) => el.checkVisibility() && el.getBoundingClientRect().width > 0;
  const found = [...document.querySelectorAll('button[aria-expanded],button[aria-controls],button[aria-haspopup],[role=button][aria-expanded],[role=button][aria-haspopup]')];
  for (const s of extraSelectors) found.push(...document.querySelectorAll(s));
  return [...new Set(found)].filter(vis).map((el, i) => {
    el.setAttribute('data-a11y-opener', i);
    return (el.getAttribute('aria-label') || el.textContent || el.id || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 50);
  });
};

const browser = await chromium.launch();
const ctx = await browser.newContext(contextOptions(390));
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
    const opener = page.locator(`[data-a11y-opener="${i}"]`);
    const rec = { path, opener: names[i], panelFound: false, trapped: false, escapedAt: null, closesOnEscape: false, focusReturns: false, steps: [] };
    await opener.click({ timeout: 5000 }).catch(() => {});
    await sleep(500);
    // Panel = what the opener controls, else an open dialog, else the next sibling. Marked so later steps can find it.
    const info = await page.evaluate(([sel, idx]) => {
      const vis = (el) => el && el.checkVisibility() && el.getBoundingClientRect().width > 0;
      const op = document.querySelector(`[data-a11y-opener="${idx}"]`);
      const byId = document.getElementById(op.getAttribute('aria-controls') || '');
      const panel = [byId, ...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open]'), op.nextElementSibling].find(vis);
      if (!panel) return null;
      panel.setAttribute('data-a11y-panel', '');
      return { items: [...panel.querySelectorAll(sel)].filter((e) => e.checkVisibility()).length };
    }, [FOCUSABLE, i]);
    if (!info) { rec.steps.push('no panel found after click'); results.push(rec); console.log(`SKIP ${path} "${names[i]}" (no panel found)`); continue; }
    rec.panelFound = true;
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
      return { closed: !p || !p.checkVisibility(), back: document.activeElement === op };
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
